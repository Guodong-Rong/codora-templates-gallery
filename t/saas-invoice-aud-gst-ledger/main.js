import content from './content.json' with { type: 'json' };

const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const storageKey = 'ledgerline-demo-v1';
let state = {};

try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) state = saved;
} catch {
  // Demos still work in private or restricted storage contexts.
}

function save(key, value) {
  state[key] = value;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

const readCopy = (key) => key.split('.').reduce((value, part) => value?.[part], content);
for (const element of all('[data-copy], [data-label], [data-placeholder]')) {
  if (element.dataset.copy) {
    const value = readCopy(element.dataset.copy);
    if (value != null) element.textContent = value;
  }
  for (const [key, attribute] of [['label', 'aria-label'], ['placeholder', 'placeholder']]) {
    if (element.dataset[key]) {
      const value = readCopy(element.dataset[key]);
      if (value != null) element.setAttribute(attribute, value);
    }
  }
}
document.title = content.pageTitles[Number(document.body.dataset.page)] ?? document.title;

const formatCents = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const formatDollars = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', minimumFractionDigits: 0
});
const money = (cents) => formatCents.format(cents / 100);
const showMoney = (id, cents) => {
  document.getElementById(id).value = money(cents);
};
const bounded = (value, maximum) => Math.max(0, Math.min(Number(value) || 0, maximum));
function scaled(value, maximum, scale = 100) {
  return Math.round(bounded(value, maximum) * scale);
}
function restore(input, value) {
  if (typeof value === 'string' || Number.isFinite(value)) input.value = value;
}

const menu = $('.mobile-menu');
const localLinks = all('.rail a[href^="#"], .mobile-index a[href^="#"]');
function markLocation() {
  const current = location.hash || localLinks[0]?.hash;
  for (const link of localLinks) {
    if (link.hash === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
for (const link of all('.mobile-panel a')) {
  link.addEventListener('click', () => {
    menu.open = false;
    if (link.getAttribute('href').startsWith('#')) {
      const target = document.getElementById(link.hash.slice(1));
      if (target) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
  });
}
menu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.open) {
    menu.open = false;
    $('summary', menu).focus();
  }
});
window.addEventListener('hashchange', markLocation);
markLocation();

function initInvoice() {
  const list = $('#invoice-lines');
  const add = $('#add-line');
  const purchase = $('#purchases');
  const settings = content.invoice;
  const stored = Array.isArray(state.invoice) ? state.invoice : settings.lines;
  const limit = Math.max(1, Math.min(24, settings.maxLines));
  const taxRate = Math.round(settings.ratePercent * 100);

  function makeLine(data) {
    const row = document.createElement('div');
    row.className = 'invoice-row';
    row.setAttribute('role', 'group');

    for (const [name, label, type, maximum, step] of [
      ['name', settings.description, 'text'],
      ['qty', settings.quantity, 'number', 999, 1],
      ['unit', settings.unit, 'number', 100000, '.01'],
      ['tax', settings.tax, 'checkbox']
    ]) {
      const wrapper = document.createElement('label');
      const text = document.createElement('span');
      text.textContent = label;
      const input = document.createElement('input');
      input.type = type;
      input.dataset.field = name;
      if (type === 'checkbox') {
        wrapper.className = 'check';
        input.checked = Boolean(data.tax);
      } else {
        restore(input, data[name]);
      }
      if (type === 'number') {
        input.min = 0;
        input.max = maximum;
        input.step = step;
      }
      if (type === 'text') input.maxLength = 70;
      wrapper.append(text, input);
      row.append(wrapper);
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.textContent = '×';
    row.append(remove);
    return row;
  }

  function recalculate(persist = false) {
    let net = 0;
    let gst = 0;
    const lines = all('.invoice-row', list).map((row, index) => {
      const lineNumber = index + 1;
      row.setAttribute('aria-label', settings.line + ' ' + lineNumber);
      $('.remove', row).setAttribute('aria-label', settings.remove + ' ' + settings.line.toLowerCase() + ' ' + lineNumber);
      const [name, qty, unit, tax] = all('input', row);
      const lineNet = scaled(qty.value, 999, 1) * scaled(unit.value, 100000);
      net += lineNet;
      if (tax.checked) gst += Math.round(lineNet * taxRate / 10000);
      return { name: name.value, qty: qty.value, unit: unit.value, tax: tax.checked };
    });

    const gross = net + gst;
    const credit = Math.round(scaled(purchase.value, 100000) * taxRate / 10000);
    showMoney('sub-total', net);
    showMoney('invoice-gst', gst);
    showMoney('invoice-total', gross);
    showMoney('bas-sales', gross);
    showMoney('bas-owing', gst);
    showMoney('bas-credit', credit);
    showMoney('bas-net', gst - credit);
    add.disabled = lines.length >= limit;

    if (persist) {
      state.purchase = purchase.value;
      save('invoice', lines);
    }
  }

  list.replaceChildren(...stored.slice(0, limit).filter((line) => line && typeof line === 'object').map(makeLine));
  restore(purchase, state.purchase ?? settings.purchase);
  recalculate();
  add.addEventListener('click', () => {
    const row = makeLine({ name: settings.newItem, qty: 1, unit: '0.00', tax: true });
    list.append(row);
    recalculate(true);
    $('input', row).focus();
  });
  list.addEventListener('click', (event) => {
    const button = event.target.closest('.remove');
    if (!button) return;
    const row = button.closest('.invoice-row');
    const neighbour = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    recalculate(true);
    (neighbour ? $('input', neighbour) : add).focus();
  });
  list.addEventListener('input', () => recalculate(true));
  purchase.addEventListener('input', () => recalculate(true));
}

function initTabs() {
  const tabs = all('[role="tab"]');
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
  function activate(index, focus = false) {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', selected);
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
      panels[i].classList.toggle('active', selected);
    });
    if (focus) tabs[index].focus();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activate(i));
    tab.addEventListener('keydown', (event) => {
      const destinations = {
        ArrowLeft: (i + tabs.length - 1) % tabs.length,
        ArrowRight: (i + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      activate(destinations[event.key], true);
    });
  });
}

function initBilling() {
  const radios = all('[name="billing"]');
  const prices = all('[data-price]');
  const terms = all('[data-price-term]');
  const notes = all('[data-annual-note]');
  const { plans, annualTotal, inclusive, perMonth } = content.pricing;

  function render(period) {
    const annual = period === 'annual';
    plans.slice(0, prices.length).forEach(([, , month, year], i) => {
      prices[i].textContent = annual ? money(Math.round(year * 100 / 12)) : formatDollars.format(month);
      terms[i].textContent = perMonth + ' · ' + inclusive;
      notes[i].textContent = formatDollars.format(year) + ' ' + annualTotal;
      notes[i].hidden = !annual;
    });
  }

  const active = radios.find((radio) => radio.value === state.billing) ?? radios[0];
  active.checked = true;
  render(active.value);
  for (const radio of radios) {
    radio.addEventListener('change', () => {
      save('billing', radio.value);
      render(radio.value);
    });
  }
}

function initLateCost() {
  const amount = $('#late-amount');
  const days = $('#late-days');
  const rate = $('#late-rate');
  const inputs = { amount, days, rate };
  function render() {
    const cost = scaled(amount.value, 1000000) * scaled(days.value, 3650, 1) * scaled(rate.value, 100);
    showMoney('late-result', Math.round(cost / (365 * 10000)));
  }
  for (const [key, input] of Object.entries(inputs)) {
    restore(input, state.late?.[key] ?? content.late[key]);
    input.addEventListener('input', () => {
      save('late', Object.fromEntries(Object.entries(inputs).map(([name, field]) => [name, field.value])));
      render();
    });
  }
  render();
}

function initGst() {
  const amount = $('#gst-amount');
  const radios = all('[name="gst-mode"]');
  restore(amount, state.gst?.amount ?? content.gst.amount);
  const active = radios.find((radio) => radio.value === state.gst?.mode) ?? radios[0];
  active.checked = true;

  function render(persist = false) {
    const mode = radios.find((radio) => radio.checked).value;
    const input = scaled(amount.value, 1000000);
    const add = mode === 'add';
    const gst = Math.round(input / (add ? 10 : 11));
    showMoney('gst-net', add ? input : input - gst);
    showMoney('gst-portion', gst);
    showMoney('gst-gross', add ? input + gst : input);
    if (persist) save('gst', { amount: amount.value, mode });
  }

  amount.addEventListener('input', () => render(true));
  radios.forEach((radio) => radio.addEventListener('change', () => render(true)));
  render();
}

function validAbn(value) {
  const digits = value.replace(/\s/g, '');
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const checksum = weights.reduce((sum, weight, i) => sum + weight * (Number(digits[i]) - Number(i === 0)), 0);
  return checksum % 89 === 0;
}

for (const form of all('[data-form]')) {
  const name = form.dataset.form;
  const messages = content[name];
  const abn = $('[inputmode="numeric"]', form);
  const status = $('[role="status"]', form);
  $('button[type="submit"]', form).disabled = false;
  if (state[name] === true) status.textContent = messages.success;
  abn?.addEventListener('input', () => {
    abn.setCustomValidity('');
    abn.removeAttribute('aria-invalid');
    status.classList.remove('error');
    status.textContent = '';
  });
  const sample = $('[data-sample]', form);
  if (sample && abn) {
    sample.disabled = false;
    sample.addEventListener('click', () => {
      $('input[type="email"]', form).value = messages.emailExample;
      abn.value = messages.abnExample;
      abn.setCustomValidity('');
      abn.removeAttribute('aria-invalid');
      status.classList.remove('error');
      status.textContent = messages.sampleLoaded;
    });
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (abn && !validAbn(abn.value)) {
      abn.setCustomValidity(messages.invalid);
      abn.setAttribute('aria-invalid', 'true');
      status.classList.add('error');
      status.textContent = messages.invalid;
      abn.reportValidity();
      return;
    }
    status.textContent = save(name, true) ? messages.success : messages.temporary;
    form.reset();
  });
}

function initBooking() {
  const output = $('#slot-output');
  const slots = all('[name="slot"]');
  const { selected, slots: labels } = content.booking;
  function show(radio) {
    output.textContent = selected + ' · ' + labels[Number(radio.value)];
  }
  const active = slots.find((radio) => radio.value === state.slot);
  if (active) {
    active.checked = true;
    show(active);
  }
  for (const slot of slots) {
    slot.addEventListener('change', () => {
      save('slot', slot.value);
      show(slot);
    });
  }
}

if ($('#invoice-lines')) {
  initInvoice();
  initTabs();
}
if ($('#pricing-plans')) {
  initBilling();
  initLateCost();
}
if ($('#gst-calculator')) initGst();
if ($('#demo-booking')) initBooking();

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
if (!reduce.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (reduce.matches) continue;
      target.classList.add('entered');
      for (const count of all('[data-count]', target)) {
        const end = Number(count.textContent);
        if (!Number.isFinite(end)) continue;
        const start = performance.now();
        function frame(now) {
          const progress = reduce.matches ? 1 : Math.max(0, Math.min(1, (now - start) / 460));
          count.textContent = Math.round(end * progress);
          if (progress < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }
    }
  }, { threshold: 0.12 });
  all('.chapter').forEach((section) => observer.observe(section));
}
