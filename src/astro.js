import * as A from 'astronomy-engine';

const RAD = Math.PI / 180;
export const sky = { n: 0, vec: null, base: null, pm: null, mag: null, ci: null, rgb: null, names: [], cons: [], epoch: 2000 };

/** B-V colour index to a gentle version of the star's true tint. */
function tint(ci) {
  const stops = [[-0.4, 168, 196, 255], [0, 214, 226, 255], [0.35, 250, 248, 250], [0.65, 255, 243, 222], [1.1, 255, 214, 168], [1.6, 255, 184, 128], [2.1, 255, 160, 104]];
  let i = 1;
  while (i < stops.length - 1 && ci > stops[i][0]) i++;
  const [a, b] = [stops[i - 1], stops[i]];
  const t = Math.min(1, Math.max(0, (ci - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((k) => (a[k] + (b[k] - a[k]) * t) / 255);
}

export const radec = (ra, dec) => {
  const c = Math.cos(dec * RAD);
  return [c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(dec * RAD)];
};

export function setStars(buffer, extra) {
  const n = (sky.n = buffer.byteLength / 14);
  const ra = new Uint32Array(buffer, 0, n);
  const de = new Int32Array(buffer, n * 4, n);
  const pr = new Int16Array(buffer, n * 8, n);
  const pd = new Int16Array(buffer, n * 10, n);
  const mg = new Uint8Array(buffer, n * 12, n);
  const ci = new Uint8Array(buffer, n * 13, n);
  sky.vec = new Float32Array(n * 3);
  sky.base = new Float64Array(n * 3);
  sky.pm = new Float64Array(n * 3);
  sky.mag = new Float32Array(n);
  sky.rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = (ra[i] / 4294967295) * 2 * Math.PI;
    const d = (de[i] / 2147483647) * Math.PI / 2;
    const [cr, sr, cd, sd] = [Math.cos(r), Math.sin(r), Math.cos(d), Math.sin(d)];
    sky.base.set([cd * cr, cd * sr, sd], i * 3);
    const mas = RAD / 3.6e6;
    const [a, b] = [pr[i] * mas, pd[i] * mas]; // pmRA already includes cos(dec)
    sky.pm.set([-sr * a - sd * cr * b, cr * a - sd * sr * b, cd * b], i * 3);
    sky.mag[i] = mg[i] / 30 - 1.5;
    sky.rgb.set(tint(ci[i] / 100 - 0.5), i * 3);
  }
  sky.names = extra.names;
  sky.cons = extra.cons.map(([name, rank, at, lines]) => {
    const segs = [];
    for (const l of lines) for (let i = 1; i < l.length; i++) {
      const a = radec(...l[i - 1]);
      const b = radec(...l[i]);
      const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const k = Math.max(1, Math.ceil(Math.acos(Math.min(1, dot)) / (5 * RAD)));
      let p = a;
      for (let j = 1; j <= k; j++) {
        const q = [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * (j / k));
        const L = Math.hypot(...q);
        const u = q.map((v) => v / L);
        segs.push([p, u]);
        p = u;
      }
    }
    return { name, rank, at: radec(...at), segs };
  });
  moveStars(2000);
}

/** Apply each star's own drift across the sky since the year 2000. */
export function moveStars(year) {
  const t = year - 2000;
  sky.epoch = year;
  for (let i = 0; i < sky.n * 3; i++) sky.vec[i] = sky.base[i] + sky.pm[i] * t;
}

export const mul = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const matmul = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  return o;
};
export const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** J2000 equatorial to local axes, rows = east, north, up. Precession and nutation included. */
export function localMatrix(ms, lat, lon) {
  const r = A.Rotation_EQJ_HOR(A.MakeTime(new Date(ms)), new A.Observer(lat, lon, 0)).rot;
  // library: v_hor[j] = sum_i rot[i][j] * v[i]; axes north, west, up
  return [-r[0][1], -r[1][1], -r[2][1], r[0][0], r[1][0], r[2][0], r[0][2], r[1][2], r[2][2]];
}

/** Lift by the bending of light in air, as the eye sees it. Input and output: local unit vector. */
export function refract(v) {
  const h = Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD;
  if (h < -1) return v;
  const h2 = (h + 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60) * RAD;
  const c = Math.hypot(v[0], v[1]) || 1e-9;
  const k = Math.cos(h2) / c;
  return [v[0] * k, v[1] * k, Math.sin(h2)];
}
export const altaz = (v) => ({ alt: Math.asin(v[2]) / RAD, az: ((Math.atan2(v[0], v[1]) / RAD) + 360) % 360 });

const PLANETS = [['Mercury', [1, 0.9, 0.78]], ['Venus', [1, 0.98, 0.9]], ['Mars', [1, 0.66, 0.46]], ['Jupiter', [1, 0.93, 0.8]], ['Saturn', [1, 0.88, 0.66]]];

export function topo(body, ms, lat, lon) {
  const e = A.Equator(body, A.MakeTime(new Date(ms)), new A.Observer(lat, lon, 0), false, true);
  const L = Math.hypot(e.vec.x, e.vec.y, e.vec.z);
  return { v: [e.vec.x / L, e.vec.y / L, e.vec.z / L], dist: L };
}

export function buildScene(ms, lat, lon) {
  const M = localMatrix(ms, lat, lon);
  const time = A.MakeTime(new Date(ms));
  const at = (b) => {
    const t = topo(b, ms, lat, lon);
    const e = refract(mul(M, t.v));
    return { eq: t.v, v: e, dist: t.dist, ...altaz(e) };
  };
  const sun = at('Sun');
  const moon = at('Moon');
  const phase = A.MoonPhase(time);
  const lit = A.Illumination('Moon', time).phase_fraction;
  const planets = PLANETS.map(([name, rgb]) => ({ name, rgb, mag: A.Illumination(name, time).mag, ...at(name) }));
  return { ms, lat, lon, M, sun, moon: { ...moon, phase, lit }, planets, year: 2000 + (ms - 946728000000) / 31557600000 };
}

export function phaseName(p, lit) {
  if (lit < 0.01) return 'new Moon';
  if (lit > 0.985) return 'full Moon';
  if (Math.abs(lit - 0.5) < 0.04) return p < 180 ? 'first quarter Moon' : 'last quarter Moon';
  return `${p < 180 ? 'waxing' : 'waning'} ${lit < 0.5 ? 'crescent' : 'gibbous'} Moon`;
}

/** Sunset, first full darkness and dawn for the evening that starts after this instant (local noon). */
export function eveningOf(noonMs, lat, lon) {
  const obs = new A.Observer(lat, lon, 0);
  const t0 = A.MakeTime(new Date(noonMs));
  const cross = (dir, alt, from = t0) => {
    const r = A.SearchAltitude('Sun', obs, dir, from, 1.02, alt);
    return r ? r.date.getTime() : null;
  };
  const set = A.SearchRiseSet('Sun', obs, -1, t0, 1.02);
  let low = noonMs, lowAlt = 90;
  for (let i = 0; i <= 288; i++) {
    const t = noonMs + i * 3e5;
    const s = topo('Sun', t, lat, lon);
    const z = Math.asin(mul(localMatrix(t, lat, lon), s.v)[2]) / RAD;
    if (z < lowAlt) { lowAlt = z; low = t; }
  }
  for (const alt of [-18, -12, -6]) {
    if (lowAlt < alt - 0.3) {
      const start = cross(-1, alt);
      const t = start ?? noonMs + 6 * 36e5; // already dark at noon: polar night
      const end = cross(1, alt, A.MakeTime(new Date(Math.max(t, low - 36e5))));
      return { sunset: set ? set.date.getTime() : null, dark: Math.ceil(t / 6e4) * 6e4, dawn: end ?? noonMs + 20 * 36e5, level: alt, low, lowAlt };
    }
  }
  return { sunset: set ? set.date.getTime() : null, dark: low, dawn: null, level: lowAlt < -0.833 ? 0 : 99, low, lowAlt };
}

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const wind = (az) => WINDS[Math.round(az / 45) % 8];

/** The lunar disc as this observer saw it: NASA LRO imagery, lit by the real Sun direction. */
export function moonSprite(tex, scene, size) {
  const R = A.RotationAxis('Moon', A.MakeTime(new Date(scene.ms)));
  const c = scene.moon.eq; // observer to Moon
  const zen = scene.M.slice(6, 9);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const up = nrm(zen.map((z, i) => z - dot(zen, c) * c[i]));
  const right = cross(c, up); // to the observer's right when facing the Moon
  // body axes in J2000
  const n = [R.north.x, R.north.y, R.north.z];
  const node = nrm(cross([0, 0, 1], n));
  const w = R.spin * RAD;
  const nn = cross(n, node);
  const px = node.map((x, i) => x * Math.cos(w) + nn[i] * Math.sin(w));
  const py = cross(n, px);
  const sunv = nrm(scene.sun.eq.map((x, i) => x * scene.sun.dist - c[i] * scene.moon.dist));
  const out = new ImageData(size, size);
  const rad = size / 2 - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = (x + 0.5 - size / 2) / rad;
    const b = -(y + 0.5 - size / 2) / rad;
    const r2 = a * a + b * b;
    const edge = Math.min(1, Math.max(0, (1 - Math.sqrt(r2)) * rad + 0.5));
    if (!edge) continue;
    const f = Math.sqrt(Math.max(0, 1 - r2));
    const p = [0, 1, 2].map((i) => right[i] * a + up[i] * b - c[i] * f);
    const lat = Math.asin(Math.max(-1, Math.min(1, dot(p, n))));
    const lon = Math.atan2(dot(p, py), dot(p, px));
    const tx = Math.min(tex.width - 1, Math.floor((lon / (2 * Math.PI) + 0.5) * tex.width));
    const ty = Math.min(tex.height - 1, Math.floor((0.5 - lat / Math.PI) * tex.height));
    const alb = tex.data[(ty * tex.width + tx) * 4] / 255;
    const mu0 = Math.max(0, dot(p, sunv));
    const lum = mu0 > 0 ? (2 * mu0) / (mu0 + Math.max(0.05, f)) : 0; // Lommel-Seeliger, flat like the real Moon
    const v = Math.min(1, alb ** 1.45 * 1.62 * lum + 0.05 * alb);
    const k = (y * size + x) * 4;
    out.data[k] = 255 * Math.min(1, v * 1.02 + 0.03);
    out.data[k + 1] = 255 * Math.min(1, v + 0.05);
    out.data[k + 2] = 255 * Math.min(1, v * 0.93 + 0.05);
    out.data[k + 3] = 255 * edge;
  }
  return out;
}
