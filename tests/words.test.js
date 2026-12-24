import { test } from 'node:test';
import assert from 'node:assert/strict';
import { height, where, planetLine } from '../src/words.js';
import { buildScene } from '../src/astro.js';
import { toInstant } from '../src/time.js';

test('height words change where they should', () => {
  for (const [alt, word] of [[0.1, 'just above the horizon'], [4.9, 'just above the horizon'], [5, 'low'], [19, 'low'], [21.9, 'low'], [22, 'a third of the way up'], [27, 'a third of the way up'], [36.9, 'a third of the way up'], [37, 'halfway up'], [45, 'halfway up'], [54.9, 'halfway up'], [55, 'high'], [74.9, 'high'], [75, 'almost overhead'], [84.9, 'almost overhead']]) assert.equal(height(alt), word, `${alt} degrees`);
  assert.equal(where({ alt: 84.9, az: 180 }), 'almost overhead in the south'); assert.equal(where({ alt: 85, az: 180 }), 'overhead');
});
test('Tashkent, 14 March 1998, 9:30 pm: planets that had set are not called unrisen', () => {
  const s = buildScene(toInstant('Asia/Tashkent', { y: 1998, m: 3, d: 14, h: 21, mi: 30 }).ms, 41.2647, 69.2163);
  const at = Object.fromEntries(s.planets.map((p) => [p.name, p])); console.log(s.planets.map((p) => `${p.name} ${p.alt.toFixed(1)} ${p.az.toFixed(0)}`).join(', '), 'Moon', s.moon.alt.toFixed(1), s.moon.az.toFixed(0));
  assert.ok(at.Mars.alt < 0 && at.Mars.az > 180 && at.Saturn.alt < 0 && at.Saturn.az > 180);
  assert.equal(planetLine(s.planets, true), 'The bright planets were all below the horizon.');
  assert.match(where(s.moon), /^low in the/);
});
test('planets on either side of the horizon', () => {
  const p = (name, alt, mag = 0) => ({ name, alt, az: 90, mag });
  assert.equal(planetLine([p('Mars', 0.1), p('Venus', -0.1)], true), 'Mars (east) was above the horizon.');
  assert.equal(planetLine([p('Mars', 9), p('Venus', 9, -4)], false), 'Venus (east) and Mars (east) are above the horizon.');
});
