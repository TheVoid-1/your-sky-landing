import { MONTHS, YEAR_MIN, YEAR_MAX, daysIn, fmtDate, fmtTime, weekday, parseDate, parseTime } from './time.js';

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); for (const [k, v] of Object.entries(props)) if (k.includes('-') || k === 'role') n.setAttribute(k, v); n.append(...kids); return n; };
const monthFirst = /^en-(US|PH)\b/i.test(navigator.language || '');
const small = () => matchMedia('(max-width: 820px)').matches;

/**
 * One editor for all three answers: type, or tap. Enter accepts and moves on.
 * get(): current state. commit(field, value): store it.
 */
export function createFields({ pop, slots, get, commit, done }) {
  let open = null; let input; let near; let opts; let pick; let foot; let hits = []; let sel = 0; let draft = null;
  let worker = null; let wid = 0; let busy = null;

  const place = () => {
    if (!open || small()) return;
    const r = slots[open].getClientRects()[0]; const w = pop.offsetWidth; const h = pop.offsetHeight;
    pop.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left))}px`;
    const above = r.top - h - 12;
    pop.style.top = `${above >= 12 ? above : Math.max(12, Math.min(innerHeight - h - 12, r.bottom + 12))}px`;
  };
  const chips = (cls, items, on, act, label) => {
    const g = el('div', { className: `chips ${cls}`, role: 'group', 'aria-label': label });
    for (const [text, val, aria] of items) { const b = el('button', { type: 'button', textContent: text }); b.setAttribute('aria-pressed', on(val)); if (aria) b.setAttribute('aria-label', aria); b.onclick = () => act(val); g.append(b); }
    return g;
  };

  function drawDate() {
    const d = draft; const dec = d.dec;
    const set = (o) => {
      Object.assign(d, o);
      if (d.y && d.m && d.d) { d.d = Math.min(d.d, daysIn(d.y, d.m)); input.value = fmtDate(d); read(false); } else drawDate();
    };
    const decs = []; for (let y = YEAR_MIN; y < YEAR_MAX; y += 10) decs.push([`${y}s`, y]);
    const focusAt = [...pick.querySelectorAll('button')].indexOf(document.activeElement);
    pick.replaceChildren(
      chips('c-dec', decs, (v) => v === dec, (v) => set({ dec: v, y: null }), 'Decade'),
      chips('c-yr', Array.from({ length: 10 }, (_, i) => [dec + i, dec + i]), (v) => v === d.y, (v) => set({ y: v }), 'Year'),
      chips('c-mon', MONTHS.map((m, i) => [m.slice(0, 3), i + 1, m]), (v) => v === d.m, (v) => set({ m: v }), 'Month'),
      chips('c-day', Array.from({ length: d.m ? daysIn(d.y || 2000, d.m) : 31 }, (_, i) => [i + 1, i + 1]), (v) => v === d.d, (v) => set({ d: v }), 'Day'),
    );
    if (focusAt >= 0) pick.querySelectorAll('button')[focusAt]?.focus();
  }
  function drawTime() {
    const d = draft; const pm = d.h >= 12;
    const set = (o) => { Object.assign(d, o); input.value = fmtTime(d); read(false); };
    const focusAt = [...pick.querySelectorAll('button')].indexOf(document.activeElement);
    pick.replaceChildren(
      chips('c-ap', [['Before noon, am', 0], ['After noon, pm', 12]], (v) => (v === 12) === pm, (v) => set({ h: (d.h % 12) + v }), 'Half of the day'),
      chips('c-hr', [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => [h, h % 12]), (v) => v === d.h % 12, (v) => set({ h: v + (pm ? 12 : 0) }), 'Hour'),
      chips('c-hr', Array.from({ length: 12 }, (_, i) => [`:${String(i * 5).padStart(2, '0')}`, i * 5]), (v) => v === d.mi, (v) => set({ mi: v }), 'Minutes'),
    );
    if (focusAt >= 0) pick.querySelectorAll('button')[focusAt]?.focus();
  }

  const text = {
    date: (h) => [fmtDate(h), weekday(h)],
    time: (h) => [fmtTime(h), h.h === 0 && h.mi === 0 ? 'the start of that day' : h.h < 5 ? 'in the small hours' : h.h < 12 ? 'in the morning' : h.h < 18 ? 'in the afternoon' : 'in the evening'],
    city: (h) => [h.name, [h.region && h.region !== h.name ? h.region : '', h.country].filter(Boolean).join(', ')],
  };
  function list(items, message = '') {
    hits = items; sel = 0; near.textContent = message;
    opts.replaceChildren(...items.map((h, i) => {
      const [a, b] = text[open](h);
      const o = el('button', { type: 'button', className: 'opt', id: `opt-${i}`, role: 'option', tabIndex: -1 }, el('b', { textContent: a }), el('span', { textContent: b }));
      o.setAttribute('aria-selected', i === sel); o.onpointermove = () => mark(i); o.onclick = () => take(h); return o;
    }));
    mark(0); place();
  }
  function mark(i) {
    sel = i; [...opts.children].forEach((o, k) => o.setAttribute('aria-selected', k === i));
    if (opts.children[i]) input.setAttribute('aria-activedescendant', `opt-${i}`); else input.removeAttribute('aria-activedescendant');
  }
  function read(typed = true) {
    if (open === 'city') return ask();
    const r = open === 'date' ? parseDate(input.value, monthFirst) : parseTime(input.value);
    if (r.hits[0]) Object.assign(draft, r.hits[0], open === 'date' ? { dec: Math.floor(r.hits[0].y / 10) * 10 } : {});
    list(typed || r.hits.length < 2 ? r.hits : r.hits.slice(0, 1), r.hits.length > 1 && typed ? (open === 'date' ? 'That can be read two ways. Which one?' : 'Morning or evening?') : r.near || '');
    (open === 'date' ? drawDate : drawTime)(); place();
  }
  function ask() {
    const q = input.value.trim();
    if (!worker) {
      worker = new Worker(new URL('./cities.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (open !== 'city') return;
        if (data.again) { if (input.value.trim() && data.id === wid) ask(); return; }
        if (data.id !== wid) return;
        clearTimeout(busy);
        if (data.error) return list([], 'The list of towns did not load. Check your connection and type again.');
        if (!input.value.trim()) return list([]);
        list(data.hits, data.hits.length ? (data.hits[0].near ? 'No exact match. Did you mean one of these?' : '') : 'No town by that name with more than 1,000 people. Try the nearest bigger one.');
      };
    }
    wid += 1; worker.postMessage({ id: wid, q, base: new URL(import.meta.env.BASE_URL, location.href).href + 'data/' });
    if (!q) list([], 'Any town of more than 1,000 people. You can add the country after a comma.');
    else { clearTimeout(busy); busy = setTimeout(() => { if (!hits.length) near.textContent = 'Looking…'; }, 250); }
  }
  function take(h) {
    const f = open; if (!h) return; const changed = commit(f, h);
    const next = { date: 'time', time: 'city' }[f];
    if (next && changed !== 'stop') show(next); else { close(false); done(); }
  }
  function show(f, seed = '') {
    if (open) slots[open].setAttribute('aria-expanded', 'false');
    open = f; const s = get();
    slots[f].setAttribute('aria-expanded', 'true');
    const label = { date: 'Which day?', time: 'What time, on the clock there?', city: 'Which town or city?' }[f];
    input = el('input', { type: 'text', id: 'answer', name: `sky-${f}`, autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'answers', 'aria-autocomplete': 'list', 'aria-describedby': 'near', enterKeyHint: f === 'city' ? 'done' : 'next', placeholder: { date: '14 March 1994', time: '9:40 pm', city: 'Start typing a town' }[f] });
    input.setAttribute('autocorrect', 'off'); input.setAttribute('data-1p-ignore', ''); input.setAttribute('data-lpignore', 'true');
    near = el('p', { className: 'near', id: 'near' }); near.setAttribute('aria-live', 'polite');
    opts = el('div', { className: 'opts', id: 'answers', role: 'listbox', 'aria-label': 'Answers' });
    pick = el('div', { className: 'pick' }); foot = el('div', { className: 'foot' });
    if (f === 'time') foot.append(el('button', { type: 'button', className: 'link', textContent: 'I don’t know the time', onclick: () => take({ unknown: true }) }));
    else foot.append(el('button', { type: 'button', className: 'link', textContent: 'Close', onclick: () => close() }));
    foot.append(el('button', { type: 'button', className: 'go', textContent: { date: 'Next, the time', time: 'Next, the town', city: 'Use this town' }[f], onclick: () => (hits[sel] ? take(hits[sel]) : input.focus()) }));
    pop.replaceChildren(el('label', { htmlFor: 'answer', textContent: label }), input, near, opts, pick, foot);
    pop.setAttribute('aria-label', label); pop.hidden = false;
    if (small()) document.documentElement.style.overflow = 'hidden';
    draft = f === 'date' ? { ...s.date, dec: Math.floor(s.date.y / 10) * 10 } : f === 'time' ? { ...(s.time.unknown ? { h: 21, mi: 0 } : s.time) } : null;
    input.value = seed || { date: fmtDate(s.date), time: s.time.unknown ? '' : fmtTime(s.time), city: s.city.name }[f];
    input.oninput = () => read();
    input.focus({ preventScroll: true }); if (!seed) input.select();
    if (f === 'city' && !seed) { list([s.city]); wid += 1; ask(); } else read(!!seed);
    place();
  }
  function close(back = true) {
    if (!open) return; const f = open; slots[f].setAttribute('aria-expanded', 'false'); open = null; pop.hidden = true; document.documentElement.style.overflow = '';
    if (back) slots[f].focus({ preventScroll: true });
  }
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.target !== input) return;
    if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); mark((sel + 1) % hits.length); }
    if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); mark((sel - 1 + hits.length) % hits.length); }
    if (e.key === 'Enter') { e.preventDefault(); if (hits[sel]) take(hits[sel]); }
  });
  pop.addEventListener('focusout', (e) => { if (e.relatedTarget && !pop.contains(e.relatedTarget) && !Object.values(slots).includes(e.relatedTarget)) close(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !pop.contains(e.target) && !e.target.closest('.slot')) close(false); });
  addEventListener('resize', place); addEventListener('scroll', place, { passive: true });
  for (const [f, b] of Object.entries(slots)) {
    b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
    b.onclick = () => (open === f ? close() : show(f));
    b.addEventListener('keydown', (e) => { if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); show(f, e.key); } });
  }
  return { show, close };
}
