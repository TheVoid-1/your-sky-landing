// Plain words for where things stood. Kept apart so the tests can hold them to the numbers.
import { wind } from './astro.js';

export const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

/** Height above the horizon in degrees, as a person would say it. The top of the sky is 90. */
export function height(alt) {
  if (alt < 5) return 'just above the horizon';
  if (alt < 22) return 'low';
  if (alt < 37) return 'a third of the way up';
  if (alt < 55) return 'halfway up';
  if (alt < 75) return 'high';
  return 'almost overhead';
}
export const where = (o) => (o.alt >= 85 ? 'overhead' : `${height(o.alt)} in the ${wind(o.az)}`);

export function planetLine(planets, past) {
  const up = planets.filter((p) => p.alt > 0 && p.mag < 3).sort((a, b) => a.mag - b.mag);
  if (!up.length) return `The bright planets ${past ? 'were' : 'are'} all below the horizon.`;
  return `${list(up.map((p) => `${p.name} (${wind(p.az)})`))} ${up.length > 1 ? (past ? 'were' : 'are') : past ? 'was' : 'is'} above the horizon.`;
}
