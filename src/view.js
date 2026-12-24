import { mul, refract } from './astro.js';
const RAD = Math.PI / 180;

/** Stereographic camera: shapes in the sky keep their shape. Angles in degrees, lengths in pixels. */
export function camera(az, alt, s, cx, cy) {
  const [A, C] = [az * RAD, alt * RAD];
  const f = [Math.cos(C) * Math.sin(A), Math.cos(C) * Math.cos(A), Math.sin(C)];
  const r = [Math.cos(A), -Math.sin(A), 0];
  const u = [-Math.sin(C) * Math.sin(A), -Math.sin(C) * Math.cos(A), Math.cos(C)];
  return { f, r, u, s, cx, cy, az, alt };
}
export function project(cam, v) {
  const d = v[0] * cam.f[0] + v[1] * cam.f[1] + v[2] * cam.f[2];
  if (d < -0.75) return null;
  const k = (2 / (1 + d)) * cam.s;
  return [cam.cx + k * (v[0] * cam.r[0] + v[1] * cam.r[1]), cam.cy - k * (v[0] * cam.u[0] + v[1] * cam.u[1] + v[2] * cam.u[2]), d];
}
export function unproject(cam, X, Y) {
  const x = (X - cam.cx) / cam.s;
  const y = (cam.cy - Y) / cam.s;
  const q = 4 / (4 + x * x + y * y);
  const d = 2 * q - 1;
  return [0, 1, 2].map((i) => cam.f[i] * d + cam.r[i] * x * q + cam.u[i] * y * q);
}
/** y of the horizon straight ahead, and the inverse. */
export const horizonY = (cam) => cam.cy + cam.s * 2 * Math.tan((cam.alt / 2) * RAD);
export const cyFor = (hy, alt, s) => hy - s * 2 * Math.tan((alt / 2) * RAD);
/** The horizon is a circle on screen. */
export function horizonCircle(cam) {
  const C = cam.alt * RAD;
  if (C < 1e-3) return null;
  return { x: cam.cx, y: cam.cy - (cam.s * 2) / Math.tan(C), r: (cam.s * 2) / Math.sin(C) };
}
/** Fill everything under the horizon. */
export function groundPath(ctx, cam, w, h) {
  const c = horizonCircle(cam);
  ctx.beginPath();
  if (!c) { ctx.rect(0, cam.cy, w, h); return; }
  ctx.rect(-2, -2, w + 4, h + 4);
  ctx.moveTo(c.x + c.r, c.y);
  ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2, true);
}
export const toLocal = (scene, eq) => refract(mul(scene.M, eq));

const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// sun altitude -> top of sky, low sky, light on the Sun's side
const TONES = [
  [-18, '#04191b', '#1c544d', '#1c544d'],
  [-12, '#062326', '#246158', '#4f7a63'],
  [-7, '#0b3438', '#35786c', '#c99a78'],
  [-3, '#19555a', '#5f9d8f', '#f3a988'],
  [1, '#3d8488', '#a5c9bb', '#fbc6a0'],
  [12, '#56a0a3', '#c3ddd2', '#eef0dc'],
].map((r) => [r[0], hex(r[1]), hex(r[2]), hex(r[3])]);
export function tones(alt) {
  let i = 1;
  while (i < TONES.length - 1 && alt > TONES[i][0]) i++;
  const [a, b] = [TONES[i - 1], TONES[i]];
  const t = Math.min(1, Math.max(0, (alt - a[0]) / (b[0] - a[0])));
  const m = (k) => a[k].map((v, j) => lerp(v, b[k][j], t));
  return { top: m(1), low: m(2), glow: m(3), dark: Math.min(1, Math.max(0, (-alt - 4) / 9)), stars: alt > -0.8 ? 0.16 : Math.min(1, 0.45 + Math.max(0, -alt) / 14) };
}
export const starRadius = (m) => 2.35 * 10 ** (-0.108 * m);
export const starAlpha = (m) => Math.min(1, Math.max(0.2, 1.22 - 0.145 * m));
export { RAD, lerp, hex };
