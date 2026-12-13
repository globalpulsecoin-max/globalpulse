// GlobalPulse Instagram carousel design — two slides per story, matching the @globalpulse.in_ house style:
//   Slide 1 "Key highlights": badge, big headline, date bar, summary, photo, KEY HIGHLIGHTS box
//   Slide 2 "Brief":          BRIEF badge, headline, short brief, date bar, large photo
// Three logos on every slide: the wide GLOBALPULSE.IN banner (top-left), the round profile emblem and the
// website "G" logo (both in the footer).
// Canvas: @napi-rs/canvas (server). 1350×1080 landscape (5:4), the same shape as the existing posts.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';

export const W = 1350, H = 1080;
const here = path.dirname(fileURLToPath(import.meta.url));
const FONTS = path.join(here, '..', 'fonts');
const IMG = path.join(here, '..', '..', 'public', 'assets', 'img');

let assets = null;
export async function loadAssets() {
  if (assets) return assets;
  GlobalFonts.registerFromPath(path.join(FONTS, 'Anton-Regular.ttf'), 'Anton');
  // one family name per weight — Skia otherwise picks the wrong weight from a shared family
  for (const [f, fam] of [['Inter_400Regular.ttf', 'Inter4'], ['Inter_600SemiBold.ttf', 'Inter6'], ['Inter_700Bold.ttf', 'Inter7'], ['Inter_800ExtraBold.ttf', 'Inter8']]) GlobalFonts.registerFromPath(path.join(FONTS, f), fam);
  const img = f => loadImage(fs.readFileSync(path.join(IMG, f)));
  assets = { banner: await img('ig-logo.png'), round: await img('ig-logo-round.png'), site: await img('logo-light.png') };
  return assets;
}

const C = {
  bg1: '#030d1c', bg2: '#06193a', bg3: '#0a2550', cyan: '#3fb6ff', cyanDim: 'rgba(63,182,255,.55)',
  blue: '#1668dc', blue2: '#0b4db8', red: '#e53935', text: '#ffffff', soft: '#d6e2f2', panel: 'rgba(8,30,66,.86)',
};

// ── helpers ──────────────────────────────────────────────────
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function wrap(ctx, text, maxW) {
  const words = String(text || '').split(/\s+/).filter(Boolean); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width <= maxW || !line) line = t; else { lines.push(line); line = w; } }
  if (line) lines.push(line);
  return lines;
}
// Largest font size (start→min) at which text fits in maxLines; trims with … at the minimum size
function fit(ctx, text, maxW, maxLines, start, min, font, step = 2) {
  for (let s = start; s >= min; s -= step) { ctx.font = font(s); const l = wrap(ctx, text, maxW); if (l.length <= maxLines) return { size: s, lines: l }; }
  ctx.font = font(min); const l = wrap(ctx, text, maxW).slice(0, maxLines);
  l[maxLines - 1] = l[maxLines - 1].replace(/[\s,;:–—-]*\S*$/, '') + '…';
  return { size: min, lines: l };
}
function cover(ctx, img, x, y, w, h, focusY = 0.4) {
  const r = Math.max(w / img.width, h / img.height), iw = img.width * r, ih = img.height * r;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) * focusY, iw, ih);
}

// A dotted world map (rough continents) for the top-right corner, like the house style
const CONTINENTS = [ // [cx, cy, rx, ry] in a 100×50 box
  [18, 14, 13, 8], [26, 22, 7, 6], [30, 35, 6, 10], [33, 44, 3, 4],             // N. America, Central, S. America
  [50, 12, 6, 5], [53, 28, 7, 11], [60, 41, 2, 3],                               // Europe, Africa, Madagascar
  [66, 14, 16, 8], [70, 25, 6, 6], [80, 26, 6, 5], [84, 40, 7, 4], [42, 6, 4, 3], // Asia, India, SE Asia, Australia, Greenland
];
function dottedMap(ctx, x, y, w, h, alpha = 0.38) {
  ctx.save(); ctx.fillStyle = `rgba(80,160,255,${alpha})`;
  const step = 7;
  for (let py = 0; py < h; py += step) for (let px = 0; px < w; px += step) {
    const u = px / w * 100, v = py / h * 50;
    const inside = CONTINENTS.some(([cx, cy, rx, ry]) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1);
    if (inside) { ctx.beginPath(); ctx.arc(x + px, y + py, 1.6, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

function background(ctx) {
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, C.bg1); g.addColorStop(0.55, C.bg2); g.addColorStop(1, C.bg3);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, 90, 20, W * 0.78, 90, 520);
  glow.addColorStop(0, 'rgba(40,120,255,.30)'); glow.addColorStop(1, 'rgba(40,120,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
}
function frame(ctx) {
  ctx.save();
  ctx.shadowColor = 'rgba(63,182,255,.55)'; ctx.shadowBlur = 18;
  ctx.strokeStyle = C.cyanDim; ctx.lineWidth = 3; rr(ctx, 18, 18, W - 36, H - 36, 30); ctx.stroke();
  ctx.restore();
}
function header(ctx, A) {
  const h = 150, w = A.banner.width * h / A.banner.height;
  ctx.drawImage(A.banner, 34, 30, w, h);
}

// Small vector icons (drawn, so no icon files are needed)
function icon(ctx, kind, x, y, s, color = C.cyan) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s / 11); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const r = s / 2;
  switch (kind) {
    case 'pin': ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.55, Math.PI, 0); ctx.lineTo(0, r * 0.95); ctx.closePath(); ctx.fill();
      ctx.fillStyle = C.bg2; ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.22, 0, Math.PI * 2); ctx.fill(); break;
    case 'bolt': ctx.beginPath(); ctx.moveTo(r * 0.15, -r); ctx.lineTo(-r * 0.55, r * 0.12); ctx.lineTo(-r * 0.02, r * 0.12); ctx.lineTo(-r * 0.2, r); ctx.lineTo(r * 0.6, -r * 0.18); ctx.lineTo(r * 0.05, -r * 0.18); ctx.closePath(); ctx.fill(); break;
    case 'chart': [[-0.7, 0.2], [-0.15, -0.25], [0.4, -0.7]].forEach(([bx, top]) => { ctx.fillRect(bx * r, top * r, r * 0.38, (0.9 - top) * r); }); break;
    case 'check': ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r * 0.42, 0); ctx.lineTo(-r * 0.1, r * 0.32); ctx.lineTo(r * 0.45, -r * 0.35); ctx.stroke(); break;
    case 'star': ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.42 : r * 0.95; ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } ctx.closePath(); ctx.fill(); break;
    case 'globe': ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, 0, r * 0.4, r * 0.9, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(r * 0.9, 0); ctx.moveTo(-r * 0.75, -r * 0.45); ctx.lineTo(r * 0.75, -r * 0.45); ctx.moveTo(-r * 0.75, r * 0.45); ctx.lineTo(r * 0.75, r * 0.45); ctx.stroke(); break;
    case 'calendar': rr(ctx, -r * 0.9, -r * 0.7, r * 1.8, r * 1.6, r * 0.2); ctx.stroke(); ctx.fillRect(-r * 0.9, -r * 0.7, r * 1.8, r * 0.45);
      ctx.fillRect(-r * 0.5, -r, r * 0.16, r * 0.5); ctx.fillRect(r * 0.34, -r, r * 0.16, r * 0.5);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ctx.fillRect(-r * 0.55 + i * r * 0.45, r * 0.0 + j * r * 0.38, r * 0.22, r * 0.2); break;
    case 'insta': rr(ctx, -r * 0.85, -r * 0.85, r * 1.7, r * 1.7, r * 0.45); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.45, r * 0.09, 0, Math.PI * 2); ctx.fill(); break;
  }
  ctx.restore();
}
const HIGHLIGHT_ICONS = ['pin', 'bolt', 'chart', 'check'];

function footer(ctx, A) {
  const y = H - 106;
  ctx.save();
  const line = ctx.createLinearGradient(48, 0, W - 48, 0);
  line.addColorStop(0, 'rgba(63,182,255,0)'); line.addColorStop(0.15, 'rgba(63,182,255,.6)'); line.addColorStop(0.85, 'rgba(63,182,255,.6)'); line.addColorStop(1, 'rgba(63,182,255,0)');
  ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(W - 48, y); ctx.stroke();
  const cy = y + 44;
  ctx.textBaseline = 'middle';
  // left: follow
  icon(ctx, 'globe', 70, cy, 34);
  ctx.font = '25px Inter8'; ctx.fillStyle = C.cyan; ctx.fillText('FOLLOW FOR REAL-TIME UPDATES', 98, cy + 1);
  // middle: round emblem + handle
  const rs = 64, rx = 560;
  ctx.save(); ctx.beginPath(); ctx.arc(rx + rs / 2, cy, rs / 2, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(A.round, rx, cy - rs / 2, rs, rs); ctx.restore();
  ctx.strokeStyle = C.cyanDim; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(rx + rs / 2, cy, rs / 2 + 1, 0, Math.PI * 2); ctx.stroke();
  icon(ctx, 'insta', rx + rs + 26, cy, 26, '#fff');
  ctx.font = '30px Inter7'; ctx.fillStyle = '#fff'; ctx.fillText('@globalpulse.in_', rx + rs + 48, cy + 1);
  // right: website logo + address
  const sh = 34, sw = A.site.width * sh / A.site.height, sx = W - 56 - sw;
  ctx.drawImage(A.site, sx, cy - 34, sw, sh);
  ctx.font = '20px Inter6'; ctx.fillStyle = C.soft; ctx.textAlign = 'right';
  ctx.fillText('globalpulse.co.in', W - 58, cy + 18);
  ctx.restore();
}

function pill(ctx, x, y, text, { bg = [C.blue, C.blue2], size = 30, h = 58, padX = 24 } = {}) {
  ctx.font = `${size}px Inter8`; const w = ctx.measureText(text).width + padX * 2;
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]);
  ctx.fillStyle = g; rr(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + padX, y + h / 2 + 1);
  return w;
}
function badges(ctx, x, y, o) {
  let bx = x;
  if (o.breaking) bx += pill(ctx, bx, y, 'BREAKING', { bg: ['#f0433c', '#b71c1c'] }) + 12;
  pill(ctx, bx, y, o.badge);
}
function dateBar(ctx, x, y, text, w) {
  ctx.font = '28px Inter7'; const tw = ctx.measureText(text).width; const bw = w || tw + 110;
  ctx.fillStyle = 'rgba(10,40,90,.65)'; rr(ctx, x, y, bw, 60, 14); ctx.fill();
  ctx.strokeStyle = C.cyanDim; ctx.lineWidth = 2; ctx.stroke();
  icon(ctx, 'calendar', x + 38, y + 31, 30, C.cyan);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + 70, y + 31);
}
function headline(ctx, text, x, y, maxW, maxLines, start, min) {
  const f = fit(ctx, text.toUpperCase(), maxW, maxLines, start, min, s => `${s}px Anton`);
  ctx.font = `${f.size}px Anton`; ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 10;
  const lh = Math.round(f.size * 1.12);
  f.lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  ctx.restore();
  return y + f.lines.length * lh;
}
function paragraph(ctx, text, x, y, maxW, maxH, start, min, color = C.soft) {
  let f;
  for (let s = start; s >= min; s -= 1) { ctx.font = `${s}px Inter4`; const l = wrap(ctx, text, maxW); if (l.length * s * 1.42 <= maxH) { f = { size: s, lines: l }; break; } }
  if (!f) f = fit(ctx, text, maxW, Math.max(1, Math.floor(maxH / (min * 1.42))), min, min, s => `${s}px Inter4`);
  ctx.font = `${f.size}px Inter4`; ctx.fillStyle = color; ctx.textBaseline = 'top';
  f.lines.forEach((l, i) => ctx.fillText(l, x, y + i * f.size * 1.42));
  return y + f.lines.length * f.size * 1.42;
}
function aiTag(ctx, right, bottom) {
  ctx.font = '18px Inter6'; const t = 'AI-generated image', w = ctx.measureText(t).width + 24;
  ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(ctx, right - w, bottom - 34, w, 28, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(t, right - w + 12, bottom - 19);
}

// ── Slide 1: KEY HIGHLIGHTS ──────────────────────────────────
// s: { headline, badge, breaking, date, summary, highlights[4], photo, photoIsAI }
export function drawHighlights(s, A) {
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  background(ctx); dottedMap(ctx, 700, 28, 600, 190); frame(ctx); header(ctx, A);

  const L = 58, LW = 620, R = 712, RW = W - 52 - R;
  badges(ctx, L, 205, s);
  let y = headline(ctx, s.headline, L, 285, LW, 4, 92, 54) + 22;
  dateBar(ctx, L, y, s.date); y += 84;
  paragraph(ctx, s.summary, L, y, LW, H - 120 - y, 31, 24);

  // photo
  const py = 205, ph = 330;
  ctx.save(); rr(ctx, R, py, RW, ph, 22); ctx.clip(); cover(ctx, s.photo, R, py, RW, ph); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3; rr(ctx, R, py, RW, ph, 22); ctx.stroke();
  if (s.photoIsAI) aiTag(ctx, R + RW - 12, py + ph - 8);

  // key highlights box
  const by = py + ph + 22, bh = H - 118 - by;
  ctx.fillStyle = C.panel; rr(ctx, R, by, RW, bh, 22); ctx.fill();
  ctx.strokeStyle = C.cyanDim; ctx.lineWidth = 2; ctx.stroke();
  pill(ctx, R + 20, by + 18, 'KEY HIGHLIGHTS', { size: 26, h: 48, padX: 18 });
  const items = (s.highlights || []).slice(0, 4), top = by + 84, rowH = (bh - 96) / Math.max(items.length, 1);
  items.forEach((t, i) => {
    const cy = top + rowH * i + rowH / 2;
    icon(ctx, HIGHLIGHT_ICONS[i % 4], R + 46, cy, 34);
    const f = fit(ctx, t, RW - 110, 2, 29, 22, z => `${z}px Inter6`);
    ctx.font = `${f.size}px Inter6`; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    const lh = f.size * 1.2, y0 = cy - (f.lines.length - 1) * lh / 2;
    f.lines.forEach((l, k) => ctx.fillText(l, R + 84, y0 + k * lh));
  });
  footer(ctx, A);
  return canvas;
}

// ── Slide 2: BRIEF ───────────────────────────────────────────
// s: { headline, date, brief, photo, photoIsAI }
export function drawBrief(s, A) {
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  background(ctx);
  // big photo on the right, faded into navy on the left and at the bottom
  const px = 520, top = 20, bottom = H - 100;
  ctx.save(); rr(ctx, 20, 20, W - 40, H - 40, 28); ctx.clip();
  cover(ctx, s.photo, px, top, W - 20 - px, bottom - top, 0.35);
  const fadeL = ctx.createLinearGradient(px, 0, px + 420, 0);
  fadeL.addColorStop(0, C.bg2); fadeL.addColorStop(0.2, C.bg2); fadeL.addColorStop(0.55, 'rgba(6,25,58,.7)'); fadeL.addColorStop(1, 'rgba(6,25,58,0)');
  ctx.fillStyle = fadeL; ctx.fillRect(px - 2, top, 422, bottom - top);
  const fadeB = ctx.createLinearGradient(0, bottom - 160, 0, bottom);
  fadeB.addColorStop(0, 'rgba(6,25,58,0)'); fadeB.addColorStop(1, C.bg2);
  ctx.fillStyle = fadeB; ctx.fillRect(px, bottom - 160, W - px, 162);
  const fadeT = ctx.createLinearGradient(0, top, 0, top + 200);
  fadeT.addColorStop(0, 'rgba(3,13,28,.55)'); fadeT.addColorStop(1, 'rgba(3,13,28,0)');
  ctx.fillStyle = fadeT; ctx.fillRect(px, top, W - px, 200);
  ctx.restore();
  if (s.photoIsAI) aiTag(ctx, W - 40, bottom - 14);
  frame(ctx); header(ctx, A);

  const L = 58, LW = 600;
  pill(ctx, L, 215, 'BRIEF');
  let y = headline(ctx, s.headline, L, 295, LW, 4, 96, 54) + 22;
  ctx.fillStyle = C.cyan; ctx.fillRect(L, y, 120, 6); y += 34;
  const dateY = H - 120 - 64;
  paragraph(ctx, s.brief, L, y, 540, dateY - 24 - y, 34, 24, '#eef4fb');
  dateBar(ctx, L, dateY, s.date);
  footer(ctx, A);
  return canvas;
}

// "13 DECEMBER 2026 | SUNDAY" in India time
export function dateLabel(d = new Date()) {
  const o = { timeZone: 'Asia/Kolkata' };
  const day = d.toLocaleDateString('en-GB', { ...o, day: 'numeric' }), mon = d.toLocaleDateString('en-GB', { ...o, month: 'long' });
  const yr = d.toLocaleDateString('en-GB', { ...o, year: 'numeric' }), wd = d.toLocaleDateString('en-GB', { ...o, weekday: 'long' });
  return `${day} ${mon} ${yr}  |  ${wd}`.toUpperCase();
}
