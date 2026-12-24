import { setStars, moveStars, buildScene, localMatrix, matmul, transpose, eveningOf, moonSprite, phaseName, wind, sky, mul, altaz, refract } from './astro.js';
import { camera, cyFor, groundPath, project, tones, hex, horizonY, lerp, RAD } from './view.js';
import { createGL } from './gl.js';
import { media, paintAir, paintLines, paintMoon, paintPlanets, paintStars } from './paint.js';
import { planetLine, where } from './words.js';
import { DESIGNS, SIZES, drawPoster, tagPng } from './posters.js';
import { createFields } from './fields.js';
import { MONTHS, fmtDate, fmtTime, offsetAt, toInstant, wall } from './time.js';

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const BASE = import.meta.env.BASE_URL;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const GROUND = hex('#f2c4c1');
const VIEW_ALT = 32;

const state = { date: null, time: { unknown: true }, city: null, lines: false, lifted: false, shown: false, az: 180 };
let now = null; // what is on screen: { scene, evening, when, day, sprite, kind }
let glr = null; let dirty = true; let journey = null; let started = 0; let hover = null; let sink = 0; let sinkTo = 0; let shift = 0;

/* ---------- data ---------- */
const need = (u) => fetch(BASE + u).then((r) => { if (!r.ok) throw new Error(u); return r; });
const picture = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = BASE + u; });
const pixels = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height); };

function homeCity(home, places) {
  let tz = 'Europe/Lisbon';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch { /* keep Lisbon */ }
  if (!home[tz]) tz = 'Europe/Lisbon';
  const [name, cc, lat, lon] = home[tz];
  return { name, cc, region: '', country: places.ctry[cc], lat, lon, tz };
}

/* ---------- working out a moment ---------- */
function compute() {
  const { date, city } = state;
  const noon = toInstant(city.tz, { ...date, h: 12, mi: 0 }).ms;
  const evening = eveningOf(noon, city.lat, city.lon);
  let ms; let kind = 'ok';
  if (state.time.unknown) ms = evening.dark; else ({ ms, kind } = toInstant(city.tz, { ...date, ...state.time }));
  const scene = buildScene(ms, city.lat, city.lon);
  const w = wall(city.tz, ms);
  return { scene, evening, kind, w, clock: fmtTime(w), city, date, unknown: !!state.time.unknown };
}
const sunAlt = (n) => n.scene.sun.alt;
const toneNow = (n) => tones(state.lifted ? Math.min(-18, sunAlt(n)) : sunAlt(n));
const clockAt = (ms) => fmtTime(wall(now.city.tz, ms));

/** Face the part of the sky with the most to see. */
function bestAz(scene) {
  let best = 0; let top = -1;
  const pts = [];
  for (let i = 0; i < 120; i++) { const v = refract(mul(scene.M, sky.vec.slice(i * 3, i * 3 + 3))); if (v[2] > 0.08 && v[2] < 0.9) pts.push([altaz(v).az, 10 ** (-0.22 * sky.mag[i])]); }
  for (const p of scene.planets) if (p.alt > 4 && p.alt < 62) pts.push([p.az, 1.6]);
  if (scene.moon.alt > 4 && scene.moon.alt < 62) pts.push([scene.moon.az, 3.4]);
  if (scene.sun.alt > -0.8) pts.push([scene.sun.az, 4]);
  for (let a = 0; a < 360; a += 15) { const s = pts.reduce((t, [z, w]) => { const d = Math.abs(((z - a + 540) % 360) - 180); return t + (d < 58 ? w * (1.2 - d / 80) : 0); }, 0); if (s > top) { top = s; best = a; } }
  return best;
}

/* ---------- drawing the stage ---------- */
const cv = $('#stars'); const lb = $('#labels'); const lx = lb.getContext('2d'); let cx2 = null; let fallbackKey = '';
let size = { w: 0, h: 0, d: 1 };
let headH = 0; const groundTop = { ask: 0, shown: 0 };
function measure() {
  const r = $('.stage').getBoundingClientRect(); const d = devicePixelRatio || 1;
  size = { w: r.width, h: r.height, d };
  for (const c of [cv, lb]) { const [w, h] = [Math.round(r.width * d), Math.round(r.height * d)]; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  headH = $('.top').offsetHeight * 0.82;
  const gap = Math.max(46, r.height * 0.062);
  const pad = parseFloat(getComputedStyle($('.ground')).paddingBottom);
  const h = (el) => { const was = el.hidden; el.hidden = false; const o = $('.ask').hidden; const s = $('.shown').hidden; $('.ask').hidden = el !== $('.ask'); $('.shown').hidden = el !== $('.shown'); const v = el.offsetHeight; $('.ask').hidden = o; $('.shown').hidden = s; el.hidden = was; return v; };
  groundTop.ask = r.height - h($('.ask')) - pad - gap; groundTop.shown = r.height - h($('.shown')) - pad - gap;
  fallbackKey = ''; dirty = true;
}
function stageCam(az) {
  const { w, h, d } = size; const s = (w > h ? Math.max(w / 2.42, h / 1.75) : w / 1.24) * d;
  return camera(az, VIEW_ALT, s, (w * d) / 2, cyFor(lerp(groundTop.ask, groundTop.shown, sink) * d, VIEW_ALT, s));
}
const unitNow = () => size.d * Math.min(2.5, Math.max(0.82, Math.min(size.w, size.h) / 860));

function paintLabels(cam, scene, tone, fade, moving) {
  const { w, h, d } = size; lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, lb.width, lb.height);
  const k = Math.min(2.4, Math.max(1, Math.min(w, h) / 900)) * d; const day = !state.lifted && scene.sun.alt > -3 && !moving;
  root.classList.toggle('day', day);
  lx.textBaseline = 'middle'; lx.textAlign = 'center';
  // compass, set into the ground
  lx.fillStyle = '#0e2e2b'; lx.font = `600 ${14 * k}px "Firstnight Text"`;
  ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'].forEach((t, i) => {
    const a = i * 45 * RAD; const p = project(cam, [Math.sin(a), Math.cos(a), 0]);
    if (!p || p[2] < 0.05 || p[0] < 30 * k || p[0] > w * d - 30 * k) return;
    const off = Math.abs(p[0] - cam.cx) / cam.s; lx.save(); lx.translate(p[0], p[1] + 17 * k); lx.rotate(-Math.atan(off * 0.36) * Math.sign(p[0] - cam.cx)); lx.fillText(t, 0, 0); lx.restore();
  });
  if (moving) return;
  lx.save(); groundPath(lx, cam, lb.width, lb.height); lx.clip('evenodd'); lx.restore();
  const taken = [];
  const put = (t, x, y, font, color, r = 0) => {
    lx.font = font; const tw = lx.measureText(t).width; const b = [x + r - 4 * k, y - 11 * k, x + r + tw + 6 * k, y + 11 * k];
    if (y > groundEdge(cam, x) - 14 * k || y < headH * d + 8 * k || b[2] > w * d || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return;
    taken.push(b); lx.textAlign = 'left'; lx.fillStyle = color; lx.fillText(t, x + r, y);
  };
  const ink = day ? 'rgba(14,46,43,' : 'rgba(255,246,230,';
  const T = (wt, px) => `${wt} ${px * k}px "Firstnight Text"`;
  lx.globalAlpha = fade;
  if (now.sprite) { const r = 13 * k; const s = paintMoon(lx, { cam, scene, sprite: now.sprite, r, fade: day ? 0.75 : 1 }); lx.globalAlpha = fade; if (s) put('Moon', s[0], s[1], T(600, 14), `${ink}1)`, r + 8 * k); }
  if (scene.sun.alt > -0.8 && !state.lifted) { const s = project(cam, scene.sun.v); if (s) { const g = lx.createRadialGradient(s[0], s[1], 14 * k, s[0], s[1], 150 * k); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,250,228,${0.8 * (1 - i / 8) ** 2.6})`); lx.save(); lx.beginPath(); lx.rect(0, 0, w * d, groundEdge(cam, s[0])); lx.clip(); lx.fillStyle = g; lx.fillRect(s[0] - 150 * k, s[1] - 150 * k, 300 * k, 300 * k); lx.fillStyle = '#fffbe9'; lx.beginPath(); lx.arc(s[0], s[1], 15 * k, 0, 7); lx.fill(); lx.restore(); put('Sun', s[0], s[1], T(600, 14), `${ink}1)`, 24 * k); } }
  if (!day || state.lifted) for (const [p, s, r] of paintPlanets(lx, { cam, scene, unit: unitNow() * 1.25, fade })) { lx.globalAlpha = fade; put(p.name, s[0], s[1], T(600, 14), `${ink}1)`, r + 7 * k); }
  if (!day) {
    for (const [i, n] of sky.names) if (sky.mag[i] < 1.35) { const v = refract(mul(scene.M, sky.vec.slice(i * 3, i * 3 + 3))); if (v[2] < 0.04) continue; const s = project(cam, v); if (s && s[2] > -0.2) put(n, s[0], s[1], T(400, 13), `${ink}.72)`, 9 * k); }
    if (state.lines) { for (const c of sky.cons) { if (c.rank > 2) continue; const v = mul(scene.M, c.at); if (v[2] < 0.06) continue; const s = project(cam, v); if (s && s[2] > -0.2) put(c.name, s[0], s[1], T(400, 13), 'rgba(242,196,193,.95)'); } }
    if (hover) { const s = project(cam, refract(mul(scene.M, sky.vec.slice(hover[0] * 3, hover[0] * 3 + 3)))); if (s) { lx.strokeStyle = `${ink}.9)`; lx.lineWidth = 1.4 * k; lx.beginPath(); lx.arc(s[0], s[1], 9 * k, 0, 7); lx.stroke(); lx.font = T(600, 14); const tw = lx.measureText(hover[1]).width; lx.fillStyle = 'rgba(4,25,27,.8)'; lx.fillRect(s[0] + 13 * k, s[1] - 12 * k, tw + 12 * k, 24 * k); lx.fillStyle = '#fff6e6'; lx.textAlign = 'left'; lx.fillText(hover[1], s[0] + 19 * k, s[1]); } }
  }
  lx.globalAlpha = 1;
}
const groundEdge = (cam, x) => { const C = cam.alt * RAD; const r = (cam.s * 2) / Math.sin(C); const cy = cam.cy - (cam.s * 2) / Math.tan(C); return cy + Math.sqrt(Math.max(0, r * r - (x - cam.cx) ** 2)); };

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const Rz = (a) => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const tilt = (lat) => { const L = lat * RAD; return [0, 1, 0, -Math.sin(L), 0, Math.cos(L), Math.cos(L), 0, Math.sin(L)]; };
/** Split a sky into latitude, turn and the slow drift of the axis, so two skies can be joined by a real rotation. */
function split(scene) {
  const eq = matmul(transpose(tilt(scene.lat)), scene.M); const turn = Math.atan2(eq[1], eq[0]);
  return { lat: scene.lat, turn, rest: matmul(transpose(Rz(turn)), eq) };
}
function matrixAt(j, t) {
  const e = ease(Math.min(1, Math.max(0, t)));
  const rest = j.a.rest.map((v, i) => lerp(v, j.b.rest[i], e));
  return matmul(tilt(lerp(j.a.lat, j.b.lat, e)), matmul(Rz(lerp(j.a.turn, j.end, e)), rest));
}

function frame(t) {
  requestAnimationFrame(frame);
  if (!now || document.hidden || !onScreen) return;
  const moving = !!journey;
  if (Math.abs(sinkTo - sink) > 0.0005 && !journey) { sink = calm.matches ? sinkTo : sink + (sinkTo - sink) * 0.12; dirty = true; } else if (!journey) sink = sinkTo;
  if (Math.abs(shift) > 0.02) { state.az = (state.az + shift + 360) % 360; shift *= 0.92; dirty = true; }
  const twinkle = !calm.matches && glr;
  const fade = calm.matches ? 1 : Math.min(1, (t - started) / 1400);
  if (fade < 1) dirty = true;
  if (!dirty && !moving && !twinkle) return;
  let M = now.scene.M; let tone = toneNow(now); let trail = null; let az = state.az; let sun = now.scene.sun.v;
  if (journey) {
    const k = Math.min(1, (t - journey.t0) / journey.ms);
    const e = ease(k); M = matrixAt(journey, k); az = lerp(journey.az0, journey.az1, e); sink = lerp(journey.s0, sinkTo, ease(Math.min(1, k * 1.25)));
    const mid = Math.sin(Math.PI * k); const night = tones(-18); // the sky wheels through darkness
    const from = k < 0.5 ? journey.tone : tone; tone = Object.fromEntries(Object.entries(from).map(([n, v]) => [n, Array.isArray(v) ? v.map((x, i) => lerp(x, night[n][i], Math.min(1, mid * 1.5))) : lerp(v, night[n], Math.min(1, mid * 1.5))]));
    const w = wall(now.city.tz, lerp(journey.from, now.scene.ms, e)); const label = `${MONTHS[w.m - 1]} ${w.y}`; if ($('#passing').textContent !== label) $('#passing').textContent = label;
    const speed = Math.abs(matrixSpeed(journey, k));
    if (speed > 0.012) { const n = 9; trail = Array.from({ length: n }, (_, i) => matrixAt(journey, k - (0.045 * (n - 1 - i)) / (n - 1))); }
    if (k >= 1) { journey = null; state.az = (az + 360) % 360; M = now.scene.M; arrive(); }
  }
  const cam = stageCam(az);
  if (glr) glr.draw({ cam, M, tone, sun, ground: GROUND, unit: unitNow(), time: t / 1000, twinkle: twinkle ? 1 : 0, lines: state.lines && !trail ? fade : 0, fade: fade * tone.stars, trail });
  else if (dirty || moving) flat(cam, tone);
  if (dirty || moving) paintLabels(cam, now.scene, tone, fade, moving);
  if (!moving) dirty = false;
}
const matrixSpeed = (j, k) => ((ease(Math.min(1, k + 0.01)) - ease(Math.max(0, k - 0.01))) / 0.02) * (j.end - j.a.turn) * (16 / j.ms);

/** No WebGL: the same sky, drawn with the poster painter. */
function flat(cam, tone) {
  const key = [cam.az, cam.cy, state.lines, state.lifted, now.scene.ms, cv.width, cv.height].join(); if (key === fallbackKey) return; fallbackKey = key;
  cx2 ??= cv.getContext('2d'); const box = [0, 0, cv.width, cv.height]; const o = { cam, scene: now.scene, box };
  paintAir(cx2, { ...o, tone }); if (state.lines) paintLines(cx2, { ...o, width: size.d, color: 'rgba(242,196,193,.5)' });
  paintStars(cx2, { ...o, unit: unitNow(), fade: tone.stars }); groundPath(cx2, cam, cv.width, cv.height); cx2.fillStyle = '#f2c4c1'; cx2.fill('evenodd');
}

/* ---------- words ---------- */
const past = () => now.scene.ms < Date.now();
function whenText(n) { return n.unknown ? `${fmtDate(n.date)}, ${n.evening.level === 99 ? 'the lowest Sun' : 'nightfall'}` : `${fmtDate(n.date)}, ${n.clock}`; }
const placeText = (c) => (c.country && c.country !== c.name ? `${c.name}, ${c.country}` : c.name);

function note() {
  const n = now; const alt = sunAlt(n); const e = n.evening; const was = past() ? 'was' : 'is'; let s = '';
  if (n.unknown) {
    if (e.level === 99) s = `The Sun did not set there that day, so this is ${n.clock}, when it stood lowest. The stars were behind the daylight.`;
    else if (e.level === 0 || e.level === -6) s = `Shown at ${n.clock}, the darkest it got: a white night, when only the brightest stars came out.`;
    else s = `No hour given, so this is ${n.clock}, when that evening’s sky ${past() ? 'first turned' : 'first turns'} fully dark.`;
  } else if (alt > -0.833) s = `The Sun ${was} up at ${n.clock}, so daylight ${past() ? 'hid' : 'hides'} these stars. ${state.lifted ? 'We have lifted the daylight to show where they stood.' : 'They were there all the same.'}`;
  else if (alt > -6) s = Math.abs(e.dark - n.scene.ms) < 6e4 ? `This ${was} the darkest it got: a white night, when only the brightest stars could be seen.` : `The Sun ${was} just below the horizon at ${n.clock}. The sky ${was} still bright, with few stars to be seen.`;
  else if (alt > -16) s = `There was still some twilight at ${n.clock}. The fainter stars are drawn clearer than they looked.`;
  else s = `Every star is where it stood at ${n.clock}. Drag to look around.`;
  if (n.kind === 'gap') s += ' Clocks jumped over that time that day, so it is read as an hour later.';
  if (n.kind === 'twice') s += ' Clocks showed that time twice that night. This is the first.';
  return s;
}
function facts() {
  const { scene, evening: e } = now; const m = scene.moon; const out = []; const is = past();
  const pn = phaseName(m.phase, m.lit); const art = /^(full|new)/.test(pn) ? 'The' : 'A';
  if (m.alt > 0) out.push(`${art} ${pn}, ${Math.round(m.lit * 100)}% lit, ${is ? 'stood' : 'stands'} ${where(m)}.`);
  else out.push(`The Moon ${is ? 'was' : 'is'} below the horizon, a ${pn.replace(' Moon', '')} ${Math.round(m.lit * 100)}% lit.`.replace('a new', 'new and').replace('a full', 'full and'));
  out.push(planetLine(scene.planets, is));
  for (const [i, nme] of sky.names) { const h = altaz(refract(mul(scene.M, sky.vec.slice(i * 3, i * 3 + 3)))); if (h.alt > 3) { out.push(`The brightest star ${is ? 'was' : 'is'} ${nme}, ${where(h)}.`); break; } }
  if (e.sunset && e.level < 0) out.push(`The Sun ${is ? 'set' : 'sets'} at ${clockAt(e.sunset)}${e.level <= -12 ? ` and the sky ${is ? 'was' : 'is'} ${e.level === -18 ? 'fully' : 'nearly'} dark at ${clockAt(e.dark)}` : ''}.`);
  $('#facts').textContent = out.join(' ');
  $('#f-h').textContent = is ? 'What was up there' : 'What is up there';
}
function slots() {
  const f = { date: fmtDate(state.date), time: state.time.unknown ? 'nightfall' : fmtTime(state.time), city: state.city.name };
  for (const b of document.querySelectorAll('.slot')) { b.textContent = f[b.dataset.field]; b.setAttribute('aria-label', `${{ date: 'Date', time: 'Time', city: 'Town' }[b.dataset.field]}: ${f[b.dataset.field]}. Change`); }
  const w = toInstant(state.city.tz, { ...state.date, ...(state.time.unknown ? { h: 21, mi: 0 } : state.time) }).ms;
  $('#tense').textContent = w < Date.now() - 6e4 ? 'this was the sky over' : 'this is the sky over';
}
function strip() {
  $('#s-when').textContent = `${whenText(now).replace(/ (?=[ap]m)/, '\u00a0')}, ${now.city.name}`; $('#s-note').textContent = note();
  const acts = $('#acts'); const add = (t, cls, fn, pressed) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = t; b.onclick = fn; if (pressed !== undefined) b.setAttribute('aria-pressed', pressed); acts.append(b); return b; };
  acts.replaceChildren();
  const bright = sunAlt(now) > -6 && !now.unknown;
  const offer = bright && now.evening.level !== 99 && Math.abs(now.evening.dark - now.scene.ms) > 6e4;
  if (offer) add(`${now.evening.level === 0 ? 'See the darkest moment' : 'See that night'}, ${clockAt(now.evening.dark)}`, 'go', toNight);
  if (sunAlt(now) > -6) add('Lift the daylight', 'quiet', () => { state.lifted = !state.lifted; dirty = true; strip(); measure(); }, state.lifted);
  add('Make the poster', offer ? 'quiet' : 'go', () => $('#poster').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }));
  add('Constellations', 'quiet', () => { state.lines = !state.lines; $('#p-lines').checked = state.lines; dirty = true; strip(); preview(); }, state.lines);
  add('Change', 'quiet', () => { state.shown = false; sinkTo = 0; dirty = true; swap(); document.querySelector('.slot').focus({ preventScroll: true }); });
}
function swap() { $('#passing').hidden = true; $('.ask').hidden = state.shown; $('.shown').hidden = !state.shown; const el = state.shown ? $('.shown') : $('.ask'); el.classList.remove('arrive'); void el.offsetWidth; el.classList.add('arrive'); }
function toNight() {
  const w = wall(now.city.tz, now.evening.dark); state.date = { y: w.y, m: w.m, d: w.d }; state.time = { h: w.h, mi: w.mi }; slots(); travel();
}

/* ---------- the turn of the sky ---------- */
function settle() {
  moveStars(now.scene.year); glr?.moved();
  if (media.moonTex) { const n = 384; const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').putImageData(moonSprite(media.moonTex, now.scene, n), 0, 0); now.sprite = c; }
  dirty = true;
}
function travel() {
  const old = now; state.lifted = false; const next = compute(); now = next; settle();
  state.shown = true; const az = bestAz(now.scene); strip(); facts(); measure(); sinkTo = 1;
  if (calm.matches || !glr) { state.az = az; sink = 1; swap(); arrive(); return; }
  $('.ask').hidden = true; $('.shown').hidden = true; $('#passing').hidden = false;
  const a = split(old.scene); const b = split(now.scene); const dir = now.scene.ms < old.scene.ms ? -1 : 1;
  let end = b.turn; while ((end - a.turn) * dir < 2.2) end += dir * 2 * Math.PI; // always at least a third of a turn
  const d0 = ((az - state.az + 540) % 360) - 180;
  journey = { a, b, end, from: old.scene.ms, t0: performance.now(), ms: 3400, az0: state.az, az1: state.az + d0, s0: sink, tone: toneNow({ scene: old.scene }) };
}
function arrive() {
  if (!state.shown) return; swap(); $('#s-when').focus({ preventScroll: true });
  $('#live').textContent = `${whenText(now)}, ${placeText(now.city)}. ${note()}`; poster.title || ($('#title').placeholder = now.city.name); preview();
}

/* ---------- looking around ---------- */
let grab = null;
lb.addEventListener('pointerdown', (e) => { if (journey) return; grab = { x: e.clientX, az: state.az, id: e.pointerId, last: e.clientX, v: 0 }; shift = 0; hover = null; lb.setPointerCapture(e.pointerId); });
lb.addEventListener('pointermove', (e) => {
  const s = stageCam(0).s / size.d;
  if (grab && e.pointerId === grab.id) { const k = 57.3 / s; state.az = (grab.az - (e.clientX - grab.x) * k + 720) % 360; grab.v = -(e.clientX - grab.last) * k; grab.last = e.clientX; dirty = true; return; }
  if (!now || journey || e.pointerType === 'touch') return; seek(e);
});
function seek(e) {
  const r = lb.getBoundingClientRect(); const cam = stageCam(state.az); const [x, y] = [(e.clientX - r.left) * size.d, (e.clientY - r.top) * size.d];
  let best = null; let bd = (20 * size.d) ** 2;
  for (const [i, n] of sky.names) { const v = refract(mul(now.scene.M, sky.vec.slice(i * 3, i * 3 + 3))); if (v[2] < 0.01) continue; const s = project(cam, v); if (!s) continue; const q = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (q < bd) { bd = q; best = [i, n]; } }
  if (best?.[0] !== hover?.[0]) { hover = best; dirty = true; }
}
const drop = (e) => { if (!grab) return; if (Math.abs(e.clientX - grab.x) < 4 && now) seek(e); else if (!calm.matches && Math.abs(grab.v) > 0.05) shift = Math.max(-4, Math.min(4, grab.v)); grab = null; preview(); };
lb.addEventListener('pointerup', drop); lb.addEventListener('pointercancel', () => { grab = null; });
lb.addEventListener('pointerleave', () => { if (hover) { hover = null; dirty = true; } });
lb.addEventListener('keydown', (e) => { const d = { ArrowLeft: -15, ArrowRight: 15 }[e.key]; if (d && !journey) { e.preventDefault(); if (calm.matches) { state.az = (state.az + d + 360) % 360; dirty = true; } else shift = d * 0.08; preview(); } });
let onScreen = true; new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; dirty = true; }).observe($('.stage'));

/* ---------- poster studio ---------- */
const poster = { id: 'horizon', size: 'print', title: '', message: '' };
function posterData() {
  const n = now; const e = n.evening; let [from, to] = [e.dark, e.dawn ?? e.dark + 4 * 36e5]; if (e.level > -6) { from = e.low - 3 * 36e5; to = e.low + 3 * 36e5; } if (to - from > 11 * 36e5) to = from + 11 * 36e5;
  return { scene: n.scene, sprite: n.sprite, az: state.az, lines: state.lines, title: poster.title.trim() || n.city.name, message: poster.message.trim(), when: whenText(n), day: fmtDate(n.date), where: placeText(n.city), night: { from, to, fromText: clockAt(from), toText: clockAt(to) } };
}
function preview() {
  clearTimeout(preview.t); preview.t = setTimeout(() => {
    if (!now) return; const z = SIZES.find((s) => s.id === poster.size); const p = posterData(); const c = $('#preview'); const box = $('.view').getBoundingClientRect();
    const maxH = matchMedia('(max-width: 820px)').matches ? innerHeight * 0.78 : innerHeight * 0.76; const k = Math.min(box.width / z.w, maxH / z.h); const d = Math.min(devicePixelRatio || 1, 1 / k);
    c.style.width = `${z.w * k}px`; c.style.height = `${z.h * k}px`; c.width = Math.round(z.w * k * d); c.height = Math.round(z.h * k * d);
    drawPoster(c.getContext('2d'), poster.id, c.width, c.height, p); c.setAttribute('aria-label', `Poster preview, ${DESIGNS.find((x) => x.id === poster.id).name}: ${p.title}, ${p.when}, ${p.where}`);
    $('#p-of').textContent = `the sky over ${now.city.name}, ${whenText(now)}`;
    if (!preview.full) { preview.full = true; } thumbs(p);
  }, 140);
}
/** The poster by itself. On a phone it fills the height and slides sideways, so the small lines can be read. */
function large() {
  const z = SIZES.find((s) => s.id === poster.size); const box = $('#big'); const c = $('#big canvas'); const phone = matchMedia('(max-width: 820px)').matches;
  const k = phone ? Math.max(innerHeight / z.h, innerWidth / z.w) : Math.min(innerHeight * 0.96 / z.h, innerWidth * 0.96 / z.w); const d = Math.min(devicePixelRatio || 1, 1 / k);
  c.style.width = `${z.w * k}px`; c.style.height = `${z.h * k}px`; c.width = Math.round(z.w * k * d); c.height = Math.round(z.h * k * d);
  drawPoster(c.getContext('2d'), poster.id, c.width, c.height, posterData()); c.setAttribute('aria-label', $('#preview').getAttribute('aria-label')); box.showModal();
}
function thumbs(p) {
  clearTimeout(thumbs.t); let i = 0; const step = () => { const d = DESIGNS[i++]; if (!d) return; const c = $(`#th-${d.id}`); c.width = 300; c.height = 400; drawPoster(c.getContext('2d'), d.id, 300, 400, p); thumbs.t = setTimeout(step, 30); }; thumbs.t = setTimeout(step, 60);
}
function studio() {
  $('#designs').append(...DESIGNS.map((d) => { const l = document.createElement('label'); l.className = 'design'; l.innerHTML = `<input type="radio" name="design" value="${d.id}" ${d.id === poster.id ? 'checked' : ''}><canvas id="th-${d.id}" width="300" height="400" aria-hidden="true"></canvas>${d.name}`; return l; }));
  $('#sizes').append(...SIZES.map((s) => { const l = document.createElement('label'); l.className = 'size'; l.innerHTML = `<input type="radio" name="size" value="${s.id}" ${s.id === poster.size ? 'checked' : ''}><span>${s.name}<small>${s.w} × ${s.h} pixels</small></span>`; return l; }));
  const upd = () => { const d = DESIGNS.find((x) => x.id === poster.id); $('#d-note').textContent = d.note; $('#turn').hidden = d.id === 'trails' || d.id === 'four'; $('.tune .check').hidden = d.id === 'trails' || d.id === 'four'; }; upd();
  $('.make').addEventListener('change', (e) => { if (e.target.name === 'design') poster.id = e.target.value; else if (e.target.name === 'size') poster.size = e.target.value; else if (e.target.id === 'p-lines') { state.lines = e.target.checked; strip(); dirty = true; } else return; $('#done').textContent = ''; upd(); preview(); });
  for (const id of ['#large', '#preview']) $(id).addEventListener('click', large);
  $('#big').addEventListener('click', () => $('#big').close()); $('#big').addEventListener('close', () => { $('#big canvas').width = 1; });
  $('#title').addEventListener('input', (e) => { poster.title = e.target.value; preview(); }); $('#message').addEventListener('input', (e) => { poster.message = e.target.value; preview(); });
  $('#turn').addEventListener('click', (e) => { const d = +e.target.dataset.turn; if (d) { state.az = (state.az + d + 360) % 360; dirty = true; preview(); } });
  $('.make').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#save'); if (b.getAttribute('aria-busy') === 'true') return; const z = SIZES.find((s) => s.id === poster.size);
    b.setAttribute('aria-busy', 'true'); b.textContent = 'Drawing the poster…'; $('#done').textContent = ''; await new Promise((r) => setTimeout(r, 60));
    const c = document.createElement('canvas');
    try {
      c.width = z.w; c.height = z.h; const g = c.getContext('2d'); if (!g) throw new Error('canvas'); const p = posterData(); drawPoster(g, poster.id, z.w, z.h, p);
      const raw = await new Promise((r) => c.toBlob(r, 'image/png')); if (!raw) throw new Error('blob');
      const blob = await tagPng(raw, z.dpi, 'Stars: HYG database, CC BY-SA 4.0. Towns: GeoNames, CC BY 4.0. Moon and Milky Way: NASA/SVS, ESA/Gaia. Made with Firstnight.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `firstnight-${p.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'sky'}-${z.w}x${z.h}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
      $('#done').textContent = `Downloaded: ${z.w} × ${z.h} pixels, ${(blob.size / 1048576).toFixed(1)} MB.`;
    } catch { $('#done').textContent = 'This device ran out of room for a file that big. Choose a smaller size and download again.'; }
    c.width = c.height = 1; b.removeAttribute('aria-busy'); b.textContent = 'Download the poster';
  });
}

/* ---------- begin ---------- */
async function begin() {
  const [buf, extra, home, places] = await Promise.all([need('data/stars.bin').then((r) => r.arrayBuffer()), need('data/sky.json').then((r) => r.json()), need('data/home.json').then((r) => r.json()), need('data/places.json').then((r) => r.json()), document.fonts.load('850 40px "Firstnight Display"'), document.fonts.load('600 14px "Firstnight Text"'), document.fonts.load('400 14px "Firstnight Text"')]);
  setStars(buf, extra); state.city = homeCity(home, places); const w = wall(state.city.tz, Date.now()); state.date = { y: w.y, m: w.m, d: w.d };
  try { glr = createGL(cv); } catch { glr = null; } glr?.upload();
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.hash || ($('#s-note').textContent = 'The graphics stopped. Reload the page to see the sky again.'); });
  now = compute(); settle(); state.az = bestAz(now.scene); slots(); strip(); facts(); measure(); started = performance.now(); requestAnimationFrame(frame);
  const slotEls = Object.fromEntries([...document.querySelectorAll('.slot')].map((b) => [b.dataset.field, b]));
  createFields({ pop: $('#pop'), slots: slotEls, get: () => state, commit: (f, v) => { state[f] = f === 'date' ? { y: v.y, m: v.m, d: v.d } : f === 'time' ? (v.unknown ? { unknown: true } : { h: v.h, mi: v.mi }) : v; slots(); measure(); }, done: () => $('.ask .go').focus({ preventScroll: true }) });
  $('.ask').addEventListener('submit', (e) => { e.preventDefault(); if (!journey) travel(); });
  let rt; new ResizeObserver(() => { measure(); clearTimeout(rt); rt = setTimeout(preview, 200); }).observe($('.stage'));
  studio(); $('#title').placeholder = state.city.name; preview();
  picture('data/moon.jpg').then((i) => { media.moonTex = pixels(i); settle(); preview(); }).catch(() => {});
  picture('data/milkyway.webp').then((i) => { media.mw = pixels(i); glr?.milkyWay(i); fallbackKey = ''; dirty = true; preview(); }).catch(() => {});
}
begin().catch((e) => { console.error(e); $('#hint').textContent = 'The star catalogue did not load. Check your connection and reload the page.'; });
if (import.meta.env.DEV) window.__sky = { state, now: () => now, glr: () => glr };
