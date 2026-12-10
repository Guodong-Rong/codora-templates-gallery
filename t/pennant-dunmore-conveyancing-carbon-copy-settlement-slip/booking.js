const weekdayAndDate = new Intl.DateTimeFormat('en-AU', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'
});
const officeClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function officeNow() {
  const parts = Object.fromEntries(officeClock.formatToParts(new Date()).map(part => [part.type, part.value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}

function makeDays(times) {
  const now = officeNow();
  const cursor = new Date(now.date + 'T12:00:00Z');
  do {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  } while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6);
  const days = [];
  while (days.length < 5) {
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) {
      const date = cursor.toISOString().slice(0, 10);
      const label = weekdayAndDate.format(cursor);
      const slots = times.map((time, index) => ({
        id: date + 'T' + time, time, date,
        label: label + ' · ' + time,
        booked: (days.length + index * 2) % 5 === 2
      }));
      days.push({ label, slots });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function statusOf(slot, saved) {
  const now = officeNow();
  if (slot.date < now.date || (slot.date === now.date && slot.time <= now.time)) return 'past';
  if (slot.booked || saved?.slot === slot.id) return 'booked';
  return 'available';
}

export function setupBooking({ booking, quote }) {
  const form = document.querySelector('[data-booking]');
  if (!form) return;

  const { messages } = booking;
  const slotField = form.elements.slot;
  const status = form.querySelector('.booking-status');
  const submit = form.querySelector('[type="submit"]');
  const grid = document.querySelector('[data-slots]');
  const confirmation = document.querySelector('[data-confirmation]');
  const days = makeDays(booking.slots);
  const all = days.flatMap(day => day.slots);
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(booking.storageKey));
  } catch {
    saved = null;
  }

  form.elements.matter.replaceChildren(...quote.matters.map(item => new Option(item.label, item.id)));
  form.elements.stage.replaceChildren(
    new Option(messages.choose, ''),
    ...booking.stages.map((stage, index) => new Option(stage, String(index)))
  );
  function showConfirmation(ticket, focus = false) {
    if (!ticket?.reference || typeof ticket.label !== 'string') return;
    const matter = quote.matters.find(item => item.id === ticket.matter);
    if (!matter) return;
    confirmation.querySelector('[data-confirmation-ref]').textContent = messages.reference + ' ' + ticket.reference;
    confirmation.querySelector('[data-confirmation-slot]').textContent = ticket.label;
    confirmation.querySelector('[data-confirmation-matter]').textContent = matter.label;
    confirmation.hidden = false;
    if (focus) confirmation.focus();
  }

  function refreshSlots() {
    const selected = slotField.value;
    const available = all.filter(slot => statusOf(slot, saved) === 'available');
    slotField.replaceChildren(new Option(messages.noSlot, ''), ...available.map(slot => new Option(slot.label, slot.id)));
    if (available.some(slot => slot.id === selected)) slotField.value = selected;
    if (!grid) return;
    grid.replaceChildren(...days.map(day => {
      const card = document.createElement('div');
      card.className = 'slot-day';
      const title = document.createElement('h3');
      title.textContent = day.label;
      card.append(title);
      for (const slot of day.slots) {
        const button = document.createElement('button');
        const state = statusOf(slot, saved);
        button.type = 'button';
        button.disabled = state !== 'available';
        if (!button.disabled) {
          button.dataset.interactive = 'slot-choice';
          button.setAttribute('aria-pressed', 'false');
        }
        button.value = slot.id;
        const time = document.createElement('span');
        time.textContent = slot.time;
        const badge = document.createElement('span');
        badge.textContent = messages[state];
        button.setAttribute('aria-label', slot.label + ' · ' + messages[state]);
        button.append(time, badge);
        card.append(button);
      }
      return card;
    }));
    markSelection();
  }

  function markSelection() {
    grid?.querySelectorAll('button:not(:disabled)').forEach(button => {
      const selected = button.value === slotField.value;
      button.setAttribute('aria-pressed', String(selected));
      button.lastElementChild.textContent = selected ? messages.chosen : messages.available;
    });
  }

  function validate(field) {
    const value = field.value.trim();
    let valid = Boolean(value) && field.validity.valid;
    if (field.name === 'phone' && valid) {
      const digits = value.replace(/\D/g, '');
      valid = /^\+?[0-9()\s-]+$/.test(value) && digits.length >= 8 && digits.length <= 15;
    }
    const error = document.getElementById(field.id + '-error');
    field.setAttribute('aria-invalid', String(!valid));
    error.textContent = valid ? '' : booking.errors[field.name];
    error.hidden = valid;
    return valid;
  }

  grid?.addEventListener('click', event => {
    const button = event.target.closest('button:not(:disabled)');
    if (!button) return;
    const slot = all.find(item => item.id === button.value);
    if (statusOf(slot, saved) !== 'available') {
      refreshSlots();
      status.textContent = messages.unavailable;
      slotField.focus();
      return;
    }
    slotField.value = slot.id;
    validate(slotField);
    markSelection();
  });
  form.addEventListener('input', event => {
    if (event.target.hasAttribute('aria-invalid')) validate(event.target);
  });
  slotField.addEventListener('change', markSelection);
  form.addEventListener('submit', event => {
    event.preventDefault();
    refreshSlots();
    const fields = [...form.querySelectorAll('[required]')];
    const invalid = fields.filter(field => !validate(field));
    if (invalid.length) {
      status.textContent = messages.invalid;
      invalid[0].focus();
      return;
    }
    const slot = all.find(item => item.id === slotField.value);
    const ticket = {
      reference: 'PD-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      matter: form.elements.matter.value, slot: slot.id, label: slot.label
    };
    saved = ticket;
    let persisted = true;
    try {
      localStorage.setItem(booking.storageKey, JSON.stringify(ticket));
    } catch {
      persisted = false;
    }
    form.reset();
    for (const field of fields) field.removeAttribute('aria-invalid');
    refreshSlots();
    status.textContent = persisted ? messages.saved : messages.temporary;
    showConfirmation(ticket, true);
  });
  refreshSlots();
  showConfirmation(saved);
  submit.disabled = false;
}
