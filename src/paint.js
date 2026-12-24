import { sky, mul, transpose, refract } from './astro.js';
import { project, unproject, starRadius, starAlpha, RAD } from './view.js';

const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(',')},${a})`;
export const media = { mw: null, moonTex: null };

let grain;
function grainTile() {
  if (grain) return grain;
  grain = document.createElement('canvas'); grain.width = grain.height = 256;
  const g = grain.getContext('2d'); const d = g.createImageData(256, 256);
  let s = 7;
  for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; const v = s & 1 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = (s >> 8) % 5; }
  g.putImageData(d, 0, 0);
  return grain;
}

/** Smooth sky colour plus the Milky Way, worked out coarsely and scaled up: it holds no fine detail. */
export function paintAir(ctx, { cam, scene, tone, box, milky = 0.4, milkyRgb = [0.8, 0.86, 0.74] }) {
  const [x0, y0, w, h] = box;
  const k = Math.min(1, 1100 / Math.max(w, h));
  const [cw, ch] = [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))];
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d'); const im = g.createImageData(cw, ch); const d = im.data;
  const Mi = transpose(scene.M); const mw = media.mw;
  const sl = Math.hypot(scene.sun.v[0], scene.sun.v[1]) || 1;
  const [sx, sy] = [scene.sun.v[0] / sl, scene.sun.v[1] / sl];
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const v = unproject(cam, x0 + (i + 0.5) / k, y0 + (j + 0.5) / k);
    const up = Math.max(0, v[2]);
    const t = 1 - (1 - Math.min(1, up * 1.12)) ** 2.6;
    const vl = Math.hypot(v[0], v[1]) || 1;
    const near = Math.max(0, (v[0] * sx + v[1] * sy) / vl);
    const gl = near * near * Math.exp(-Math.asin(Math.min(1, up)) * 4.2) * 0.85;
    let m = 0;
    if (mw && milky && tone.dark > 0) {
      const e = mul(Mi, v);
      const a = (((0.5 - Math.atan2(e[1], e[0]) / (2 * Math.PI)) % 1) + 1) % 1 * mw.width - 0.5;
      const b = (0.5 - Math.asin(Math.max(-1, Math.min(1, e[2]))) / Math.PI) * mw.height - 0.5;
      const [ia, ib] = [Math.floor(a), Math.max(0, Math.min(mw.height - 2, Math.floor(b)))];
      const [fa, fb] = [a - ia, b - ib];
      const P = (x, y) => mw.data[(y * mw.width + ((x + mw.width) % mw.width)) * 4];
      const s = (P(ia, ib) * (1 - fa) + P(ia + 1, ib) * fa) * (1 - fb) + (P(ia, ib + 1) * (1 - fa) + P(ia + 1, ib + 1) * fa) * fb;
      const e1 = Math.min(1, up / 0.5);
      m = Math.max(0, s / 255 - 0.15) ** 1.4 * 1.8 * milky * tone.dark * e1 * e1 * (3 - 2 * e1);
    }
    const q = (j * cw + i) * 4;
    for (let n = 0; n < 3; n++) {
      let val = tone.low[n] + (tone.top[n] - tone.low[n]) * t;
      val += (tone.glow[n] - val) * gl;
      d[q + n] = (val + milkyRgb[n] * m) * 255 + ((i * 7 + j * 13) % 8) / 8;
    }
    d[q + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, x0, y0, w, h);
  ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat'); ctx.fillRect(x0, y0, w, h);
  ctx.restore();
}

/** Stars as true discs. ink: one colour for all, or null for their own tints. */
export function paintStars(ctx, { cam, scene, unit, box, ink = null, limit = 6.5, fade = 1, floor = 0, dim = true }) {
  const [x0, y0, w, h] = box; const M = scene.M; const v = sky.vec;
  for (let i = 0; i < sky.n; i++) {
    const m = sky.mag[i]; if (m > limit) break;
    const p = refract(mul(M, [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]));
    if (p[2] < floor) continue;
    const s = project(cam, p); if (!s) continue;
    const r = starRadius(m) * unit;
    if (s[0] < x0 - r || s[1] < y0 - r || s[0] > x0 + w + r || s[1] > y0 + h + r) continue;
    const e = Math.min(1, p[2] / 0.22);
    const a = starAlpha(m) * fade * (dim ? 0.45 + 0.55 * e * e * (3 - 2 * e) : 1);
    const c = ink || [sky.rgb[i * 3], sky.rgb[i * 3 + 1], sky.rgb[i * 3 + 2]];
    if (m < 1.6 && !ink) {
      const g = ctx.createRadialGradient(s[0], s[1], r * 0.8, s[0], s[1], r * 4);
      g.addColorStop(0, css(c, 0.18 * a)); g.addColorStop(1, css(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s[0], s[1], r * 4, 0, 7); ctx.fill();
    }
    ctx.fillStyle = css(c, a);
    ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 7); ctx.fill();
  }
}

export function paintLines(ctx, { cam, scene, width, color, floor = 0 }) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath();
  for (const c of sky.cons) for (const [a, b] of c.segs) {
    const p = refract(mul(scene.M, a)); const q = refract(mul(scene.M, b));
    if (p[2] < floor || q[2] < floor) continue;
    const A = project(cam, p); const B = project(cam, q);
    if (!A || !B || A[2] < -0.3 || B[2] < -0.3) continue;
    ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
  }
  ctx.stroke(); ctx.restore();
}

/** Angle on screen from "up" to the zenith at this direction, so the Moon hangs the right way round. */
function lean(cam, v) {
  const a = project(cam, v);
  const e = 0.01; const c = Math.hypot(v[0], v[1]) || 1e-6;
  const h = Math.asin(v[2]) + e;
  const b = project(cam, [(v[0] / c) * Math.cos(h), (v[1] / c) * Math.cos(h), Math.sin(h)]);
  return Math.atan2(b[0] - a[0], a[1] - b[1]);
}
export function paintMoon(ctx, { cam, scene, sprite, r, fade = 1 }) {
  if (scene.moon.v[2] < 0 || !sprite) return null;
  const s = project(cam, scene.moon.v); if (!s) return null;
  ctx.save(); ctx.translate(s[0], s[1]); ctx.rotate(lean(cam, scene.moon.v)); ctx.globalAlpha = fade;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(sprite, -r, -r, 2 * r, 2 * r); ctx.restore();
  return s;
}
export function paintPlanets(ctx, { cam, scene, unit, ink = null, fade = 1 }) {
  const out = [];
  for (const p of scene.planets) {
    if (p.v[2] < 0) continue;
    const s = project(cam, p.v); if (!s) continue;
    const r = Math.max(1.5, starRadius(p.mag)) * unit;
    ctx.fillStyle = css(ink || p.rgb, fade); ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 7); ctx.fill();
    out.push([p, s, r]);
  }
  return out;
}
/** Each star's real path between two instants. */
export function paintTrails(ctx, { cam, scene, from, to, unit, box, limit = 5.4 }) {
  const turn = ((to - from) / 86164090.5) * 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(turn / (0.9 * RAD)));
  const L = scene.lat * RAD; const pole = [0, Math.cos(L), Math.sin(L)];
  const [x0, y0, w, h] = box; const back = ((scene.ms - from) / 86164090.5) * 2 * Math.PI;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = sky.n - 1; i >= 0; i--) {
    const m = sky.mag[i]; if (m > limit) continue;
    const v = mul(scene.M, [sky.vec[i * 3], sky.vec[i * 3 + 1], sky.vec[i * 3 + 2]]);
    const d = v[0] * pole[0] + v[1] * pole[1] + v[2] * pole[2];
    const par = pole.map((c) => c * d); const a = v.map((c, k) => c - par[k]);
    const b = [pole[1] * a[2] - pole[2] * a[1], pole[2] * a[0] - pole[0] * a[2], pole[0] * a[1] - pole[1] * a[0]];
    ctx.beginPath(); let pen = false; let any = false;
    for (let s = 0; s <= steps; s++) {
      const t = back - (turn * s) / steps; // the sky turns westward: negative about the north pole
      const [c, n] = [Math.cos(t), Math.sin(t)];
      const p = [0, 1, 2].map((k) => par[k] + a[k] * c + b[k] * n);
      const q = p[2] > 0 ? project(cam, refract(p)) : null;
      if (!q || q[2] < -0.5) { pen = false; continue; }
      if (q[0] > x0 && q[0] < x0 + w && q[1] > y0 && q[1] < y0 + h) any = true;
      if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
      pen = true;
    }
    if (!any) continue;
    ctx.strokeStyle = css([sky.rgb[i * 3], sky.rgb[i * 3 + 1], sky.rgb[i * 3 + 2]].map((c, k) => Math.min(1, 0.5 * c + (0.5 * c ** 4)) ), Math.min(1, Math.max(0.16, 0.95 - 0.145 * m)));
    ctx.lineWidth = starRadius(m) * unit * 1.15; ctx.stroke();
  }
  ctx.restore();
}
