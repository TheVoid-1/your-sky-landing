import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setStars, sky, moveStars, buildScene, mul, topo, localMatrix, altaz, eveningOf } from '../src/astro.js';
import { offsetAt, toInstant, parseDate, parseTime } from '../src/time.js';
const j = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const cases = j('cases.json'), ref = j('reference.json');
const R = Math.PI / 180;
const sep = (az1, a1, az2, a2) => {
  const v = (z, a) => [Math.cos(a * R) * Math.sin(z * R), Math.cos(a * R) * Math.cos(z * R), Math.sin(a * R)];
  const p = v(az1, a1), q = v(az2, a2);
  return 2 * Math.asin(Math.min(1, Math.hypot(...p.map((x, i) => x - q[i])) / 2)) / R * 60;
};
const buf = fs.readFileSync(new URL('../public/data/stars.bin', import.meta.url));
setStars(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), j('../public/data/sky.json'));

test('Moon, Sun and planets agree with JPL Horizons', () => {
  const worst = {};
  for (const [city, body, az, alt] of ref.bodies) {
    const [, lat, lon, t] = cases.find((c) => c[0] === city);
    const ms = Date.parse(t);
    const h = altaz(mul(localMatrix(ms, lat, lon), topo(body, ms, lat, lon).v));
    const d = sep(h.az, h.alt, az, alt);
    (worst[body] ??= []).push([+d.toFixed(3), city]);
  }
  console.log('arcminutes, worst per body', Object.fromEntries(Object.entries(worst).map(([b, l]) => [b, l.sort((a, b) => b[0] - a[0])[0].join(' ')])));
  for (const l of Object.values(worst)) assert.ok(l[0][0] < 1.5);
});
test('illuminated fraction of the Moon agrees with JPL Horizons', () => {
  let w = 0;
  for (const [city, body, , , lit] of ref.bodies) if (body === 'Moon') {
    const [, lat, lon, t] = cases.find((c) => c[0] === city);
    w = Math.max(w, Math.abs(buildScene(Date.parse(t), lat, lon).moon.lit * 100 - lit));
  }
  console.log('worst lit difference, percentage points', w.toFixed(2));
  assert.ok(w < 1.5);
});
test('200 brightest stars agree with astropy (IAU SOFA)', () => {
  const o = {};
  for (const [city, list] of ref.stars) {
    const [, lat, lon, t] = cases.find((c) => c[0] === city);
    const ms = Date.parse(t);
    moveStars(2000 + (ms - 946728000000) / 31557600000);
    const M = localMatrix(ms, lat, lon);
    const e = list.map(([az, alt], i) => { const h = altaz(mul(M, sky.vec.slice(i * 3, i * 3 + 3))); return sep(h.az, h.alt, az, alt); });
    o[city] = `max ${Math.max(...e).toFixed(2)} mean ${(e.reduce((a, b) => a + b) / e.length).toFixed(2)}`;
    assert.ok(Math.max(...e) < 1.5);
  }
  console.log('arcminutes', o);
});
test('zone history agrees with the IANA database', () => {
  const z = j('zones.json');
  const bad = z.filter(([t, ms, s]) => Math.abs(offsetAt(t, ms) / 1000 - s) > 1);
  console.log(`${z.length} checks, ${bad.length} differ`, bad.slice(0, 12).map(([t, ms, s]) => `${t} ${new Date(ms).toISOString().slice(0, 10)} ref ${s} got ${offsetAt(t, ms) / 1000}`));
  // Before 1970 browsers merge a few zones that share later rules, so only that era may differ.
  assert.equal(bad.filter((b) => b[1] >= 0).length, 0);
  assert.ok(bad.length / z.length < 0.03);
});
test('skipped and repeated clock times', () => {
  assert.equal(toInstant('America/New_York', { y: 2021, m: 3, d: 14, h: 2, mi: 30 }).kind, 'gap');
  assert.equal(toInstant('America/New_York', { y: 2021, m: 11, d: 7, h: 1, mi: 30 }).kind, 'twice');
  assert.equal(toInstant('Asia/Tashkent', { y: 1985, m: 7, d: 1, h: 0, mi: 0 }).ms, Date.UTC(1985, 5, 30, 17));
});
test('typing dates and times', () => {
  const d = (s, us) => parseDate(s, us).hits.map((h) => `${h.y}-${h.m}-${h.d}`).join(' ');
  assert.equal(d('14 march 1994'), '1994-3-14'); assert.equal(d('Mar 14, 94'), '1994-3-14'); assert.equal(d('14.03.1994'), '1994-3-14');
  assert.equal(d('3/4/1994'), '1994-4-3 1994-3-4'); assert.equal(d('3/4/1994', true), '1994-3-4 1994-4-3'); assert.equal(d('14031994'), '1994-3-14');
  assert.equal(d('1994-03-14'), '1994-3-14'); assert.equal(d('31 feb 1994'), ''); assert.equal(d('29 feb 2024'), '2024-2-29');
  const t = (s) => parseTime(s).hits.map((h) => `${h.h}:${h.mi}`).join(' ');
  assert.equal(t('9:40 pm'), '21:40'); assert.equal(t('2140'), '21:40'); assert.equal(t('21.40'), '21:40'); assert.equal(t('9'), '21:0 9:0'); assert.equal(t('12 am'), '0:0'); assert.equal(t('07:05'), '7:5'); assert.equal(t('25:00'), '');
});
test('evenings near the poles have an answer', () => {
  console.log('Tromso June', eveningOf(Date.UTC(2020, 5, 21, 10), 69.65, 18.96).level, 'Tromso Dec', eveningOf(Date.UTC(2020, 11, 21, 11), 69.65, 18.96).level, 'London June', eveningOf(Date.UTC(2020, 5, 21, 11), 51.5, -0.1).level);
});
