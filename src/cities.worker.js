// City search runs here, on the visitor's own device.
let places; let list = []; let ready = null;
export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’‘ʻʼ`´]/g, '').replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const add = (txt) => {
  for (const l of txt.split('\n')) {
    const a = l.split('\t'); const f = fold(a[0]);
    list.push({ a, keys: a[6] ? [f, ...a[6].split('|')] : [f] });
  }
};
const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r; });
function load(base) {
  ready ??= (async () => {
    [places] = await Promise.all([get(`${base}places.json`).then((r) => r.json()), get(`${base}cities-big.txt`).then((r) => r.text()).then(add)]);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
let small = null;
/** Edit distance with swapped letters, giving up above `max`. Trailing letters of b are free (prefix match). */
function dist(a, b, max) {
  const n = a.length; const m = Math.min(b.length, n + max);
  let p2; let p = Array.from({ length: m + 1 }, (_, i) => i);
  for (let i = 1; i <= n; i++) {
    const c = [i]; let lo = i;
    for (let j = 1; j <= m; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v; if (v < lo) lo = v;
    }
    if (lo > max) return 99;
    p2 = p; p = c;
  }
  const full = p[m] + (b.length - m);
  return Math.min(full, Math.min(...p) + 0.35);
}
function search(q) {
  const [first, ...rest] = q.split(',').map(fold);
  if (!first) return [];
  const tail = rest.join(' ').trim(); const hits = [];
  const alike = first.replace(/q/g, 'k'); // Samarqand, Samarkand
  const ctry = (x) => `${fold(places.adm[+x.a[2]] || '')} ${fold(places.ctry[x.a[1]] || '')} ${x.a[1].toLowerCase()}`;
  list.forEach((x, i) => {
    let s = 0;
    for (let k = 0; k < x.keys.length; k++) {
      const key = x.keys[k];
      const v = key === first || key === alike ? 100 : key.startsWith(first) ? (k ? 36 : 62) : !k && key.includes(` ${first}`) ? 34 : 0;
      if (v) s = Math.max(s, v - (k && v === 100 ? 3 : 0));
    }
    if (!s && first.includes(' ')) { // "springfield illinois"
      const cut = first.indexOf(' '); const head = first.slice(0, cut);
      if (x.keys[0].startsWith(head) && first.startsWith(x.keys[0]) && ctry(x).includes(first.slice(x.keys[0].length).trim())) s = 90;
    }
    if (s) { if (tail && !ctry(x).includes(tail)) return; hits.push([s + 30 / (1 + i / 900), i]); }
  });
  if (!hits.some((h) => h[0] > 86) && first.length > 3) {
    const had = new Set(hits.map((h) => h[1]));
    const max = first.length > 6 ? 2 : 1;
    list.forEach((x, i) => {
      if (had.has(i)) return;
      let best = 99;
      for (const key of x.keys) { if (key.length < first.length - max || (key[0] !== first[0] && key[1] !== first[0] && key[0] !== first[1])) continue; const d = dist(first, key, max); if (d < best) best = d; }
      if (best <= max) hits.push([58 - best * 15 + 34 / (1 + i / 900), i, 1]);
    });
  }
  hits.sort((a, b) => b[0] - a[0]);
  const out = []; const seen = new Set();
  for (const [, i, near] of hits) {
    const a = list[i].a; const id = `${a[0]}${a[1]}${a[2]}`;
    if (seen.has(id)) continue; seen.add(id);
    out.push({ name: a[0], cc: a[1], region: places.adm[+a[2]], country: places.ctry[a[1]], lat: +a[3], lon: +a[4], tz: places.tz[+a[5]], near: !!near });
    if (out.length === 6) break;
  }
  return out;
}
let last = 0;
self.onmessage = async ({ data }) => {
  last = data.id;
  try {
    await load(data.base);
    if (data.q) self.postMessage({ id: data.id, hits: search(data.q), more: !small?.done });
    if (!small) { small = { done: false }; try { add(await get(`${data.base}cities-small.txt`).then((r) => r.text())); small.done = true; } catch (e) { small = null; throw e; } if (data.id === last || data.q) self.postMessage({ id: last, again: true }); }
  } catch { self.postMessage({ id: data.id, error: true }); }
};
