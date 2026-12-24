import { camera, cyFor, groundPath, horizonY, project, tones, hex } from './view.js';
import { paintAir, paintStars, paintLines, paintMoon, paintPlanets, paintTrails } from './paint.js';

export const DESIGNS = [
  { id: 'horizon', name: 'Horizon', note: 'The view from the ground, looking the way you turned it.' },
  { id: 'name', name: 'Window', note: 'Your words cut out of the page, the sky behind them.' },
  { id: 'trails', name: 'All night', note: 'Every star’s real path from nightfall to dawn.' },
  { id: 'four', name: 'Four ways', note: 'North, east, south and west at the same moment.' },
];
export const SIZES = [
  { id: 'print', name: 'Print, 30 × 40 cm', w: 3543, h: 4724, dpi: 300 },
  { id: 'large', name: 'Print, 50 × 70 cm', w: 5906, h: 8268, dpi: 300 },
  { id: 'screen', name: '4K screen', w: 3840, h: 2160, dpi: 96 },
  { id: 'phone', name: '4K phone', w: 2160, h: 3840, dpi: 96 },
];

const D = (w, px) => `${w} ${px}px "Firstnight Display", "Firstnight Text", system-ui, sans-serif`;
const T = (w, px) => `${w} ${px}px "Firstnight Text", system-ui, sans-serif`;
const INK = '#0e2e2b';
const BLUSH = '#f2c4c1';

function words(ctx, text, width) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(t).width > width) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
/** Same wrapping, evened out so no single word is left alone on the last row. */
function even(ctx, text, width) {
  const first = words(ctx, text, width); let w = width;
  while (first.length > 1 && w > width * 0.5) { const t = words(ctx, text, w * 0.97); if (t.length > first.length) break; w *= 0.97; }
  return words(ctx, text, w);
}
const spacing = (ctx, px) => { if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`; };

/** Largest size at which the text fits the box, wrapping between words only. */
function fit(ctx, text, face, maxW, maxH, max, lead, track = 0) {
  let [lo, hi] = [4, max]; let best = { size: 4, lines: [text] };
  for (let i = 0; i < 18; i++) {
    const s = (lo + hi) / 2;
    ctx.font = face(s); spacing(ctx, s * track);
    const lines = words(ctx, text, maxW);
    const ok = lines.every((l) => ctx.measureText(l).width <= maxW) && lines.length * s * lead <= maxH;
    if (ok) { best = { size: s, lines }; lo = s; } else hi = s;
  }
  spacing(ctx, 0);
  return best;
}
function lines(ctx, f, face, x, y, lead, track = 0) {
  ctx.font = face(f.size); spacing(ctx, f.size * track); ctx.textBaseline = 'alphabetic';
  f.lines.forEach((l, i) => ctx.fillText(l, x, y + i * f.size * lead));
  spacing(ctx, 0);
  return y + (f.lines.length - 1) * f.size * lead;
}

/** Break words into rows, each row as wide as the page: a solid block of letters. */
function lockup(ctx, text, W, H) {
  const ws = text.split(/\s+/).filter(Boolean); let best = null;
  const n = ws.length;
  const metric = (row) => {
    ctx.font = D(900, 1000); spacing(ctx, -18);
    const m = ctx.measureText(row); spacing(ctx, 0);
    return { row, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, l: m.actualBoundingBoxLeft, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
  };
  const total = 1 << Math.min(10, Math.max(0, n - 1));
  for (let mask = 0; mask < total; mask++) {
    const rows = []; let cur = ws[0];
    for (let i = 1; i < n; i++) if (mask & (1 << (i - 1))) { rows.push(cur); cur = ws[i]; } else cur += ` ${ws[i]}`;
    rows.push(cur);
    if (rows.length > 7) continue;
    const ms = rows.map(metric); const gap = 0.035 * W;
    let sizes = ms.map((m) => (W / m.w));
    const cap = Math.min(...sizes) * 2.6; sizes = sizes.map((s) => Math.min(s, cap));
    const hh = ms.reduce((t, m, i) => t + (m.a + m.d) * sizes[i], 0);
    const k = Math.min(1, (H - gap * (rows.length - 1)) / hh);
    const area = ms.reduce((t, m, i) => t + (m.a + m.d) * m.w * (sizes[i] * k) ** 2, 0);
    if (!best || area > best.area) best = { area, rows: ms, sizes: sizes.map((s) => s * k), gap, height: hh * k + gap * (rows.length - 1) };
  }
  return best;
}

/** Draw one poster at any size. p: { scene, sprite, night, az, title, message, when, where, coords, lines } */
export function drawPoster(ctx, id, W, H, p) {
  const u = Math.min(W, H) / 1000; const wide = W > H; const m = 64 * u;
  // A keepsake always shows the stars, even when daylight hid them.
  const tone = tones(Math.min(p.scene.sun.alt, -9)); const scene = p.scene;
  ctx.save(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  const caption = [p.when, p.where];

  if (id === 'horizon') {
    const alt = 34; const hy = H * (wide ? 0.7 : 0.735);
    const s = wide ? W / 2.5 : W / 1.42;
    const cam = camera(p.az, alt, s, W / 2, cyFor(hy, alt, s)); const box = [0, 0, W, H];
    paintAir(ctx, { cam, scene, tone, box, milky: 0.46 });
    if (p.lines) paintLines(ctx, { cam, scene, width: 1.1 * u, color: 'rgba(242,196,193,.5)' });
    paintStars(ctx, { cam, scene, unit: 1.25 * u, box });
    paintPlanets(ctx, { cam, scene, unit: 1.5 * u });
    paintMoon(ctx, { cam, scene, sprite: p.sprite, r: 17 * u });
    groundPath(ctx, cam, W, H); ctx.fillStyle = BLUSH; ctx.fill('evenodd');
    ctx.fillStyle = INK;
    const top = hy + 60 * u; const bottom = H - m;
    const small = 24 * u; const side = wide ? W * 0.34 : 0;
    if (wide) {
      const f = fit(ctx, p.title, (s2) => D(850, s2), W - 2 * m - side, bottom - top, 170 * u, 0.95, -0.02);
      lines(ctx, f, (s2) => D(850, s2), m, bottom - (f.lines.length - 1) * f.size * 0.95, 0.95, -0.02);
      ctx.font = T(400, small); const x = W - side + m * 0.2; const msg = p.message ? even(ctx, p.message, side - m * 1.2) : [];
      const all = [...msg, ...(msg.length ? [''] : []), ...caption];
      all.forEach((l, i) => ctx.fillText(l, x, bottom - (all.length - 1 - i) * small * 1.42));
    } else {
      ctx.font = T(400, small);
      const msg = p.message ? even(ctx, p.message, (W - 2 * m) * 0.62) : [];
      const foot = bottom - Math.max(0, Math.max(msg.length, 2) - 1) * small * 1.42;
      const f = fit(ctx, p.title, (s2) => D(850, s2), W - 2 * m, foot - small * 2.4 - top, 190 * u, 0.93, -0.02);
      lines(ctx, f, (s2) => D(850, s2), m, foot - small * 2.6 - (f.lines.length - 1) * f.size * 0.93, 0.93, -0.02);
      ctx.font = T(400, small);
      msg.forEach((l, i) => ctx.fillText(l, m, foot + i * small * 1.42));
      ctx.textAlign = msg.length ? 'right' : 'left';
      caption.forEach((l, i) => ctx.fillText(l, msg.length ? W - m : m, foot + i * small * 1.42));
    }
  }

  if (id === 'name') {
    const paper = '#dfe3f0'; const blue = '#1c2a8c';
    const alt = 58; const s = wide ? W / 2.15 : H / 1.75;
    const cam = camera(p.az, alt, s, W / 2, H * 0.5); const box = [0, 0, W, H];
    ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    paintStars(ctx, { cam, scene, unit: 1.5 * u, box, ink: hex(blue), dim: false });
    const cap = 24 * u; ctx.font = T(400, cap);
    const msg = p.message ? even(ctx, p.message, (W - 2 * m) * (wide ? 0.5 : 0.62)) : [];
    const foot = Math.max(msg.length, 2) * cap * 1.42 + 34 * u;
    const area = [m, m, W - 2 * m, H - 2 * m - foot];
    let lk = lockup(ctx, p.title, area[2], area[3]);
    // a short word fills a tall page better on its side
    const side = !wide && lockup(ctx, p.title, area[3], area[2]); const turned = side && side.area > lk.area * 1.4; if (turned) lk = side;
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const g = layer.getContext('2d');
    let y = area[1] + (area[3] - lk.height); let x = m;
    if (turned) { g.save(); g.translate(area[0], area[1] + area[3]); g.rotate(-Math.PI / 2); x = 0; y = 0; }
    g.fillStyle = '#000'; g.textBaseline = 'alphabetic';
    lk.rows.forEach((r, i) => {
      const z = lk.sizes[i]; y += r.a * z;
      g.font = D(900, 1000 * z); spacing(g, -18 * z); g.fillText(r.row, x + r.l * z, y); y += r.d * z + lk.gap;
    });
    // knock the paper's dots out from under the letters, then lay the night through them
    if (turned) g.restore();
    g.globalCompositeOperation = 'source-atop';
    paintAir(g, { cam, scene, box, milky: 0.3, milkyRgb: [0.72, 0.78, 1], tone: { top: hex('#0b1258'), low: hex('#1c2a8c'), glow: hex('#1c2a8c'), dark: 1 } });
    if (p.lines) paintLines(g, { cam, scene, width: 1.5 * u, color: 'rgba(223,227,240,.55)' });
    paintStars(g, { cam, scene, unit: 1.75 * u, box, dim: false }); paintPlanets(g, { cam, scene, unit: 2 * u }); paintMoon(g, { cam, scene, sprite: p.sprite, r: 24 * u });
    ctx.drawImage(layer, 0, 0);
    layer.width = 1;
    // clear a quiet strip for the small print
    ctx.fillStyle = paper; ctx.fillRect(0, H - m - foot + 14 * u, W, foot + m);
    ctx.fillStyle = blue; ctx.font = T(400, cap); const b = H - m - (Math.max(msg.length, 2) - 1) * cap * 1.42;
    msg.forEach((l, i) => ctx.fillText(l, m, b + i * cap * 1.42));
    ctx.textAlign = msg.length ? 'right' : 'left';
    caption.forEach((l, i) => ctx.fillText(l, msg.length ? W - m : m, b + i * cap * 1.42));
  }

  if (id === 'trails') {
    const north = scene.lat >= 0; const lat = Math.abs(scene.lat); const box = [0, 0, W, H];
    const s = wide ? W / 2.5 : W / 1.5; const alt = Math.max(8, Math.min(62, lat * 0.75 + 6));
    // aim beside the pole so the circles close off-centre
    const cam = camera((north ? 0 : 180) + (wide ? 16 : 9), alt, s, W / 2, 0);
    cam.cy = wide ? H * 0.52 : H * 0.44;
    const lowest = horizonY(cam); if (lowest < H * 0.86) cam.cy += H * 0.86 - lowest;
    ctx.fillStyle = '#1a0f1e'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, H * 0.3, 0, horizonY(cam)); g.addColorStop(0, '#1a0f1e'); g.addColorStop(1, '#43203a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    paintTrails(ctx, { cam, scene, from: p.night.from, to: p.night.to, unit: 1.05 * u, box, limit: 5.6 });
    groundPath(ctx, cam, W, H); ctx.fillStyle = '#1a0f1e'; ctx.fill('evenodd');
    const cap = 24 * u; ctx.font = T(400, cap); const colW = wide ? W * 0.3 : (W - 2 * m) * 0.62;
    const msg = p.message ? even(ctx, p.message, colW) : []; const k = Math.max(msg.length, 2);
    const f = fit(ctx, p.title, (z) => D(800, z), wide ? W * 0.46 : W - 2 * m, 150 * u, 74 * u, 1, -0.015);
    const base = H - m; const blockTop = wide ? base - Math.max((f.lines.length - 1) * f.size, (k - 1) * cap * 1.42) : base - (k - 1) * cap * 1.42 - cap * 2.2 - (f.lines.length - 1) * f.size;
    const shade = ctx.createLinearGradient(0, blockTop - 190 * u, 0, blockTop - 40 * u); shade.addColorStop(0, 'rgba(26,15,30,0)'); shade.addColorStop(1, 'rgba(26,15,30,1)');
    ctx.fillStyle = shade; ctx.fillRect(0, blockTop - 190 * u, W, H);
    ctx.fillStyle = '#ffd9b8';
    const from = `Star paths from ${p.night.fromText} to ${p.night.toText}`;
    const right = [p.where, from]; 
    if (wide) {
      lines(ctx, f, (z) => D(800, z), m, base - (f.lines.length - 1) * f.size, 1, -0.015);
      ctx.font = T(400, cap);
      msg.forEach((l, i) => ctx.fillText(l, W * 0.5, base - (msg.length - 1 - i) * cap * 1.42));
      ctx.textAlign = 'right'; [p.day, ...right].forEach((l, i) => ctx.fillText(l, W - m, base - (2 - i) * cap * 1.42));
    } else {
      const rows = [...msg, `${p.day}, ${p.where}`, from];
      const t = base - (rows.length - 1) * cap * 1.42 - cap * 2.2;
      lines(ctx, f, (z) => D(800, z), m, t - (f.lines.length - 1) * f.size, 1, -0.015);
      ctx.font = T(400, cap); rows.forEach((l, i) => ctx.fillText(l, m, base - (rows.length - 1 - i) * cap * 1.42));
    }
  }

  if (id === 'four') {
    const bands = [['North', 0, '#0f3d3a', '#fff3df'], ['East', 90, '#f2c4c1', '#5b1230'], ['South', 180, '#f0b13c', '#3a1b05'], ['West', 270, '#c5492f', '#ffe9d2']];
    const cap = 24 * u; const footH = wide ? 190 * u : 250 * u; const paper = '#fbf3ea';
    ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    const cols = wide ? 2 : 1; const rows = 4 / cols; const bw = W / cols; const bh = (H - footH) / rows;
    bands.forEach(([name, az, bg, ink], i) => {
      const x = (i % cols) * bw; const y = Math.floor(i / cols) * bh; const box = [x, y, bw, bh];
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, Math.ceil(bw), Math.ceil(bh)); ctx.clip();
      ctx.fillStyle = bg; ctx.fillRect(x, y, bw + 1, bh + 1);
      const s = bw / 2 / (2 * Math.tan(Math.PI / 8)); // exactly 90 degrees wide at the horizon
      const cam = camera(az, 0, s, x + bw / 2, y + bh); const c = hex(ink);
      paintLines(ctx, { cam, scene, width: 1.3 * u, color: `rgba(${c.map((v) => v * 255).join(',')},.45)` });
      paintStars(ctx, { cam, scene, unit: 2 * u, box, ink: c, limit: 6, dim: false });
      const pl = paintPlanets(ctx, { cam, scene, unit: 2.6 * u, ink: c });
      paintMoon(ctx, { cam, scene, sprite: p.sprite, r: 22 * u });
      ctx.fillStyle = ink; ctx.font = T(500, 16 * u); ctx.textAlign = 'left';
      for (const [q, sp, r] of pl) if (sp[0] > x + 10 * u && sp[0] < x + bw - 90 * u && sp[1] > y + 20 * u && sp[1] < y + bh - 50 * u) ctx.fillText(q.name, sp[0] + r + 7 * u, sp[1] + 5 * u);
      ctx.restore();
      ctx.fillStyle = ink; ctx.font = D(850, 34 * u); ctx.fillText(name, x + m, y + bh - 24 * u);
    });
    ctx.fillStyle = '#0f3d3a'; ctx.textAlign = 'left'; ctx.font = T(400, cap);
    const base = H - 52 * u; const colW = wide ? W * 0.3 : (W - 2 * m) * 0.4;
    const f = fit(ctx, p.title, (z) => D(850, z), W - 2 * m - colW - 40 * u, footH - 100 * u, 120 * u, 0.95, -0.02);
    lines(ctx, f, (z) => D(850, z), m, base - (f.lines.length - 1) * f.size * 0.95, 0.95, -0.02);
    ctx.font = T(400, cap); const msg = p.message ? even(ctx, p.message, colW).slice(0, 4) : [];
    const all = [...msg, ...caption]; ctx.textAlign = 'right';
    all.forEach((l, i) => ctx.fillText(l, W - m, base - (all.length - 1 - i) * cap * 1.36));
  }
  ctx.restore();
}

/** Add print resolution and data credits to the PNG itself. */
export async function tagPng(blob, dpi, credit) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (a) => { let c = 0xffffffff; for (const b of a) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const o = new Uint8Array(12 + data.length); const v = new DataView(o.buffer);
    v.setUint32(0, data.length); o.set([...type].map((c) => c.charCodeAt(0)), 4); o.set(data, 8); v.setUint32(8 + data.length, crc(o.subarray(4, 8 + data.length)));
    return o;
  };
  const phys = new Uint8Array(9); const v = new DataView(phys.buffer); const ppm = Math.round(dpi / 0.0254); v.setUint32(0, ppm); v.setUint32(4, ppm); phys[8] = 1;
  const text = new TextEncoder().encode(`Copyright\0${credit}`);
  const parts = [src.subarray(0, 33), chunk('pHYs', phys), chunk('tEXt', text)];
  for (let i = 33; i < src.length;) { // drop any density chunk the browser wrote
    const len = new DataView(src.buffer, i, 4).getUint32(0) + 12; const type = String.fromCharCode(...src.subarray(i + 4, i + 8));
    if (type !== 'pHYs') parts.push(src.subarray(i, i + len));
    i += len;
  }
  return new Blob(parts, { type: 'image/png' });
}
