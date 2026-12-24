// Clock time in a named place <-> an instant. Uses the browser's own IANA zone
// history, so summer time and old rule changes are applied for the exact date.
const fmts = new Map();
function fmt(tz) {
  if (!fmts.has(tz)) {
    fmts.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  return fmts.get(tz);
}

export function wall(tz, ms) {
  const o = {};
  for (const p of fmt(tz).formatToParts(ms)) if (p.type !== 'literal') o[p.type] = +p.value;
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}

export function offsetAt(tz, ms) {
  const w = wall(tz, ms);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/** kind: 'ok' | 'gap' (clock skipped this time) | 'twice' (clock showed it twice) */
export function toInstant(tz, { y, m, d, h, mi }) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const offs = [...new Set([-26, 0, 26].map((k) => offsetAt(tz, guess + k * 36e5)))];
  const hits = [...new Set(offs.map((o) => guess - o).filter((t) => offsetAt(tz, t) === guess - t))].sort((a, b) => a - b);
  if (hits.length) return { ms: hits[0], kind: hits.length > 1 ? 'twice' : 'ok' };
  return { ms: guess - offsetAt(tz, guess - 26 * 36e5), kind: 'gap' };
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const YEAR_MIN = 1900;
export const YEAR_MAX = 2050;
export const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const fmtDate = (o) => `${o.d} ${MONTHS[o.m - 1]} ${o.y}`;
export const weekday = (o) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(o.y, o.m - 1, o.d)).getUTCDay()];
export const fmtTime = (o) => `${o.h % 12 || 12}:${String(o.mi).padStart(2, '0')} ${o.h < 12 ? 'am' : 'pm'}`;

const okDate = (y, m, d) => y >= YEAR_MIN && y <= YEAR_MAX && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);

/** Every sensible reading of what was typed, best first. */
export function parseDate(text, monthFirst = false) {
  const t = text.toLowerCase().trim();
  if (!t) return { hits: [] };
  const now = new Date().getFullYear();
  const yr = (s) => (s.length > 2 ? +s : +s + (2000 + +s > now ? 1900 : 2000));
  const nums = t.match(/\d+/g) || [];
  const word = (t.match(/[a-z]{3,}/g) || []).map((w) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.slice(0, 3)))).find((i) => i >= 0);
  let c = [];
  let near = '';
  if (word !== undefined) {
    if (nums.length >= 2) {
      const [a, b] = nums;
      c = a.length === 4 ? [[+a, word + 1, +b]] : [[yr(b), word + 1, +a]];
    } else near = nums.length ? 'Now add the year.' : 'Add the day and the year.';
  } else if (nums.length === 1 && nums[0].length === 8) {
    const n = nums[0];
    const dmy = [+n.slice(4), +n.slice(2, 4), +n.slice(0, 2)];
    const mdy = [+n.slice(4), +n.slice(0, 2), +n.slice(2, 4)];
    c = [...(monthFirst ? [mdy, dmy] : [dmy, mdy]), [+n.slice(0, 4), +n.slice(4, 6), +n.slice(6)]];
  } else if (nums.length >= 3) {
    const [a, b, y] = nums;
    if (a.length === 4) c = [[+a, +b, +y]];
    else c = monthFirst ? [[yr(y), +a, +b], [yr(y), +b, +a]] : [[yr(y), +b, +a], [yr(y), +a, +b]];
  } else near = 'Day, month and year, like 14 March 1994.';
  const seen = new Set();
  const hits = c.filter(([y, m, d]) => okDate(y, m, d) && !seen.has(`${m}-${d}`) && seen.add(`${m}-${d}`)).map(([y, m, d]) => ({ y, m, d }));
  if (!hits.length && c.length) {
    const [y] = c[0];
    near = y < YEAR_MIN || y > YEAR_MAX ? `Choose a year from ${YEAR_MIN} to ${YEAR_MAX}.` : 'That day is not in the calendar. Check the day and month.';
  }
  return { hits, near };
}

export function parseTime(text) {
  const t = text.toLowerCase().trim();
  if (/^noon|midday/.test(t)) return { hits: [{ h: 12, mi: 0 }] };
  if (/^midn/.test(t)) return { hits: [{ h: 0, mi: 0 }] };
  const r = t.match(/^(\d{1,2})(?:\s*[:.,h]\s*(\d{1,2})|(\d{2}))?\s*([ap])?\.?\s*m?\.?$/);
  if (!r) return { hits: [], near: t ? 'A time like 9:40 pm or 21:40.' : '' };
  const h = +r[1];
  const mi = +(r[2] ?? r[3] ?? 0);
  if (mi > 59 || h > 24 || (r[4] && (h > 12 || h < 1))) return { hits: [], near: 'A time like 9:40 pm or 21:40.' };
  if (r[4]) return { hits: [{ h: (h % 12) + (r[4] === 'p' ? 12 : 0), mi }] };
  if (h === 0 || h > 12 || r[1].length === 2 && r[1][0] === '0') return { hits: [{ h: h % 24, mi }] };
  const am = { h: h % 12, mi };
  const pm = { h: (h % 12) + 12, mi };
  return { hits: h === 12 ? [pm, am] : [pm, am] };
}
