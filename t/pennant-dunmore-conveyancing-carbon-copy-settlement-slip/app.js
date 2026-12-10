import { setupBooking } from './booking.js';

const money = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', maximumFractionDigits: 0
});
const format = value => money.format(value);

function readPath(object, path) {
  return path.split('.').reduce((entry, key) => entry?.[key], object);
}

function applyCopy(content) {
  document.querySelectorAll('[data-copy]').forEach(node => {
    const text = readPath(content.copy, node.dataset.copy);
    if (typeof text === 'string') node.textContent = text;
  });
  document.querySelectorAll('[data-aria-label-copy]').forEach(node => {
    const value = readPath(content.copy, node.dataset.ariaLabelCopy);
    if (typeof value === 'string') node.setAttribute('aria-label', value);
  });
  document.querySelectorAll('[data-alt-copy]').forEach(image => {
    image.alt = readPath(content.copy, image.dataset.altCopy) ?? image.alt;
  });
  document.querySelectorAll('[data-value]').forEach(node => {
    const value = content.variables[node.dataset.value];
    if (typeof value !== 'string') return;
    node.textContent = value;
    const link = node.closest('a');
    if (link && node.dataset.value === 'EMAIL') link.href = 'mailto:' + value;
    if (link && node.dataset.value === 'PHONE') {
      const digits = value.replace(/[^+0-9]/g, '');
      link.href = 'tel:' + digits.replace(/^0/, '+61');
    }
  });
  const pageTitle = content.copy.page[document.documentElement.dataset.page];
  document.title = [pageTitle, content.variables.BUSINESS_NAME].join(' · ');

  document.querySelectorAll('[data-step]').forEach(node => {
    node.textContent = readPath(content.timeline, node.dataset.step) ?? node.textContent;
  });
  document.querySelectorAll('[data-matter-text]').forEach(node => {
    const [matter, ...path] = node.dataset.matterText.split('.');
    const item = content.quote.matters.find(entry => entry.id === matter);
    node.textContent = readPath(item, path.join('.')) ?? node.textContent;
  });
  document.querySelectorAll('[data-option]').forEach(node => {
    const [group, id] = node.dataset.option.split('.');
    const item = content.quote[group].find(entry => entry.id === id);
    if (!item) return;
    node.textContent = group === 'extras' ? item.label + ' · ' + format(item.amount) : item.label;
  });
}

function setupQuotes({ matters, states, bands, extras }) {
  const requestedMatter = new URLSearchParams(location.search).get('matter');
  document.querySelectorAll('[data-quote]').forEach(form => {
    for (const [name, entries] of [['matter', matters], ['state', states], ['band', bands]]) {
      form.elements[name].replaceChildren(...entries.map(x => new Option(x.label, x.id)));
    }
    if (matters.some(item => item.id === requestedMatter)) form.elements.matter.value = requestedMatter;
    const output = form.querySelector('[data-total]');
    const lineItems = [...form.querySelectorAll('[data-amount]')];
    function update(animate = false) {
      const data = new FormData(form);
      const matter = matters.find(x => x.id === data.get('matter'));
      const state = states.find(x => x.id === data.get('state'));
      const band = bands.find(x => x.id === data.get('band'));
      const chosen = data.getAll('extra');
      const amounts = {
        professional: matter.base,
        searches: state.searches,
        government: state.government,
        band: band.amount,
        extras: extras.filter(x => chosen.includes(x.id)).reduce((total, extra) => total + extra.amount, 0)
      };
      for (const line of lineItems) line.textContent = format(amounts[line.dataset.amount]);
      output.value = format(Object.values(amounts).reduce((sum, amount) => sum + amount, 0));
      form.querySelector('[data-print-details]').textContent = [matter.label, state.label, band.label, ...extras.filter(x => chosen.includes(x.id)).map(x => x.label)].join(' / ');
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        output.classList.remove('rolling');
        void output.offsetWidth;
        output.classList.add('rolling');
      }
    }
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('change', () => update(true));
    update();
  });
}

function setupTabs() {
  document.querySelectorAll('[role="tablist"]').forEach(list => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    function activate(tab, focus = false) {
      for (const item of tabs) {
        const selected = item === tab;
        const panel = document.getElementById(item.getAttribute('aria-controls'));
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
        panel.hidden = !selected;
        panel.classList.toggle('paper-slide', selected);
      }
      if (focus) tab.focus();
    }
    list.addEventListener('click', event => {
      const tab = event.target.closest('[role="tab"]');
      if (tab) activate(tab, true);
    });
    list.addEventListener('keydown', event => {
      const index = tabs.indexOf(event.target);
      const next = { ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0, End: tabs.length - 1 }[event.key];
      if (index < 0 || next === undefined) return;
      event.preventDefault();
      activate(tabs[next], true);
    });
  });
}

function setupLedgers({ quote, copy }) {
  document.querySelectorAll('[data-ledger]').forEach(ledger => {
    const full = ledger.dataset.ledger === 'full';
    const words = copy[full ? 'fee-register' : 'state-ledger'];
    const labels = words.columns;
    const rows = (full ? quote.matters : quote.matters.slice(0, 1)).flatMap(matter =>
      quote.states.map(state => ({
        matter, state, total: matter.base + state.searches + state.government
      }))
    );
    const filter = { matter: 'all', state: 'all' };
    const buttons = [...ledger.querySelectorAll('[data-filter]')];
    const body = ledger.querySelector('tbody');
    let direction = 0;

    ledger.querySelectorAll('th').forEach((head, index) => {
      if (!head.querySelector('button')) head.textContent = labels[index];
    });
    for (const button of buttons) {
      if (button.value === 'all') continue;
      const items = button.dataset.filter === 'matter' ? quote.matters : quote.states;
      button.textContent = items.find(item => item.id === button.value)?.label ?? button.textContent;
    }
    function render(animate = false) {
      const matching = rows.filter(row => Object.keys(filter).every(key =>
        filter[key] === 'all' || filter[key] === row[key].id
      ));
      if (direction) matching.sort((a, b) => direction * (a.total - b.total));
      body.replaceChildren(...matching.map(({ matter, state, total }) => {
        const row = document.createElement('tr');
        row.setAttribute('role', 'row');
        const values = [matter.label, state.label, format(matter.base), format(state.searches), format(state.government), format(total)];
        values.forEach((value, index) => {
          const cell = row.insertCell();
          cell.setAttribute('role', 'cell');
          const label = document.createElement('span');
          label.className = 'cell-label';
          label.setAttribute('aria-hidden', 'true');
          label.textContent = labels[index];
          const text = document.createElement('span');
          text.textContent = value;
          if (animate && index === 5) text.className = 'rolling';
          cell.append(label, text);
        });
        return row;
      }));
      const count = ledger.querySelector('[data-row-count]');
      if (count) count.textContent = (matching.length === 1 ? words.singleResult : words.results).replace('{count}', matching.length);
    }

    for (const button of buttons) {
      button.addEventListener('click', () => {
        filter[button.dataset.filter] = button.value;
        for (const chip of buttons) {
          chip.setAttribute('aria-pressed', String(chip.value === filter[chip.dataset.filter]));
        }
        render(true);
      });
    }
    ledger.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click', () => {
      direction = direction === 1 ? -1 : 1;
      ledger.querySelector('[aria-sort]').setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
      ledger.querySelectorAll('[data-sort]').forEach(control => {
        control.textContent = direction === 1 ? words.sortDescending : words.sortAscending;
      });
      render(true);
    }));
    render();
  });
}

function setupProgress() {
  const sheets = [...document.querySelectorAll('.sheet')];
  const marker = document.querySelector('[data-rail]');
  const meter = document.querySelector('[data-tape-progress]');
  const steps = [...document.querySelectorAll('.tape li')];
  let scheduled = false;
  let furthest = 0;
  function update() {
    scheduled = false;
    const threshold = innerHeight * .65;
    let active = 0;
    sheets.forEach((sheet, index) => {
      if (sheet.getClientRects().length && sheet.getBoundingClientRect().top <= threshold) active = index;
    });
    marker.textContent = String(active + 1).padStart(2, '0');
    if (!meter) return;
    steps.forEach((step, index) => {
      if (step.getBoundingClientRect().top <= threshold) {
        step.classList.add('is-read');
        furthest = Math.max(furthest, index + 1);
      }
    });
    meter.value = furthest;
  }
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  update();
}

function setupPrint() {
  document.querySelectorAll('[data-print]').forEach(button => {
    button.addEventListener('click', () => {
      document.body.dataset.printMode = button.dataset.print;
      window.print();
    });
  });
  addEventListener('afterprint', () => delete document.body.dataset.printMode);
}

setupTabs();
setupProgress();
setupPrint();

try {
  const response = await fetch('../content.json');
  if (!response.ok) throw new Error('Content unavailable');
  const content = await response.json();
  applyCopy(content);
  setupQuotes(content.quote);
  setupLedgers(content);
  setupBooking(content);
} catch {
  const message = document.createElement('p');
  message.className = 'content-error';
  message.setAttribute('role', 'status');
  message.textContent = 'Desk tools could not load. Serve the template folder with its content.json and reload.';
  document.querySelector('.stage').prepend(message);
}
