// Daily "newspaper" post on Instagram (@globalpulse.in_): the day's top 16 stories in the
// GlobalPulse broadsheet style — the same stories as globalpulse.co.in/newspaper
// (both pick them with public/assets/js/paper.js).
//
// One post, 3 slides (1080×1350):
//   1. Front page — masthead, lead story with photo, headlines of stories 2–5
//   2. Stories 2–9 with short summaries
//   3. Stories 10–16 + "Read all at globalpulse.co.in"
// Posts once a day (remembered in app_settings 'ig_newspaper_date'); NP_FORCE=1 posts again.
// DRY_RUN=1 only saves the slides and caption as files.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { pickEdition, loadEdition, editionNo, clip, summaryOf, PAPER_SIZE, todayKey } from '../public/assets/js/paper.js';
import { findPhoto } from './lib/ig-photo.mjs';
import { hashtagsFor } from '../public/assets/js/hashtags.js';
import { getToken, publishCarousel } from './lib/instagram-api.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IG_ACCESS_TOKEN, DRY_RUN = '', NP_FORCE = '' } = process.env;
const SAMPLE = process.env.NP_SAMPLE ? JSON.parse(fs.readFileSync(process.env.NP_SAMPLE, 'utf8')) : null;  // local preview only
if (!SAMPLE && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const db = SAMPLE ? null : createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stop = msg => { console.log(msg); process.exit(0); };

const IST = 'Asia/Kolkata';
const today = todayKey();   // the edition date (changes at 6 AM India time)
const { data: last } = SAMPLE ? { data: null } : await db.from('app_settings').select('value').eq('key', 'ig_newspaper_date').maybeSingle();
if (!NP_FORCE && !DRY_RUN && last?.value === today) stop(`Today's newspaper (${today}) is already on Instagram.`);

// Today's edition — the editors' version from Admin → Newspaper if saved, else picked automatically
let ed, edited = false;
if (SAMPLE) ed = pickEdition(SAMPLE.articles, PAPER_SIZE);
else {
  const r = await loadEdition(db, today).catch(e => { console.error(e.message); process.exit(1); });
  ed = r.items; edited = r.edited;
  // freeze today's automatic edition so the website shows the same stories all day
  if (!edited && !DRY_RUN && ed.length >= 8) {
    const { error } = await db.from('newspaper_editions').upsert({ day: today, article_ids: ed.map(a => a.id), updated_at: new Date().toISOString() });
    console.log(error ? `(could not save the edition: ${error.message})` : `Edition ${today} saved for the whole day.`);
  }
}
if (ed.length < 8) stop(`Only ${ed.length} stories for today — no newspaper today.`);
console.log(`${edited ? 'Edited' : 'Automatic'} edition: ${ed.length} stories.`);
const [lead, ...rest] = ed;

// Fonts — one family name per weight (Skia otherwise picks the wrong weight)
const here = path.dirname(fileURLToPath(import.meta.url));
for (const [f, fam] of [
  ['PlayfairDisplay_900Black.ttf', 'PF9'], ['PlayfairDisplay_700Bold.ttf', 'PF7'],
  ['SourceSerif4_400Regular.ttf', 'SS4'], ['SourceSerif4_400Italic.ttf', 'SSi'], ['SourceSerif4_600SemiBold.ttf', 'SS6'],
  ['Inter_600SemiBold.ttf', 'IN6'], ['Inter_700Bold.ttf', 'IN7'],
]) GlobalFonts.registerFromPath(path.join(here, 'fonts', f), fam);
const mark = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'logo-mark.png')));
const pic = SAMPLE ? (SAMPLE.photo ? { photo: await loadImage(fs.readFileSync(SAMPLE.photo)), from: 'sample' } : null) : await findPhoto(lead);

const W = 1080, H = 1350, M = 64, INK = '#1a1a1a', RED = '#8a1c1c', NAVY = '#10204a', PAPER = '#f6f1e6', RULE = '#b9b2a1';
const T = s => String(s || '').replace(/₹\s?/g, 'Rs ').replace(/\s+/g, ' ').trim();   // the serif fonts have no ₹ sign
const longDate = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: IST });
const cat = a => (a.category?.name || 'News').toUpperCase();

function wrap(ctx, text, maxW) {
  const out = []; let line = '';
  for (const w of T(text).split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
// draws wrapped text, at most maxLines (last line gets "…"); returns the y below it
function para(ctx, text, x, y, maxW, lh, maxLines = 99) {
  let lines = wrap(ctx, text, maxW);
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let l = lines[maxLines - 1];
    while (ctx.measureText(l + '…').width > maxW && l.includes(' ')) l = l.replace(/\s+\S*$/, '');
    lines[maxLines - 1] = l.replace(/[,;:\s]+$/, '') + '…';
  }
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  return y + lines.length * lh;
}
const spaced = (ctx, text, x, y, sp, align = 'left') => {   // letter-spaced caps
  const w = [...text].reduce((s, ch) => s + ctx.measureText(ch).width + sp, -sp);
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
};
const hr = (ctx, y, h = 1, c = INK) => { ctx.fillStyle = c; ctx.fillRect(M, y, W - 2 * M, h); };

function pageBase(slideNo) {
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.06;                                    // logo watermark
  const ww = 660, wh = ww * mark.height / mark.width;
  ctx.drawImage(mark, (W - ww) / 2, H * 0.58 - wh / 2, ww, wh);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
  // footer
  hr(ctx, H - 86, 3); hr(ctx, H - 80, 1);
  ctx.fillStyle = '#444'; ctx.font = '22px IN6';
  ctx.textAlign = 'left'; ctx.fillText('globalpulse.co.in  ·  @globalpulse.in_', M, H - 44);
  ctx.textAlign = 'right'; ctx.fillText(slideNo < 3 ? `${slideNo}/3   Swipe  →` : '3/3   Full stories: link in bio', W - M, H - 44);
  ctx.textAlign = 'left';
  return { c, ctx };
}

function masthead(ctx, big) {
  ctx.fillStyle = '#444'; ctx.font = '19px IN6';
  spaced(ctx, `VOL. I · NO. ${editionNo()}`, M, 62, 2);
  spaced(ctx, 'BENGALURU EDITION', W / 2, 62, 2, 'center');
  spaced(ctx, 'GLOBALPULSE.CO.IN', W - M, 62, 2, 'right');
  const size = big ? 104 : 64;
  ctx.font = `${size}px PF9`;
  const tw = ctx.measureText('GLOBAL PULSE').width, lw = big ? 118 : 74, lh = lw * mark.height / mark.width, gap = big ? 24 : 16;
  const x0 = (W - (lw + gap + tw)) / 2, base = big ? 196 : 152;
  ctx.drawImage(mark, x0, base - size * 0.74 - (lh - size * 0.74) / 2, lw, lh);
  ctx.fillStyle = NAVY; ctx.fillText('GLOBAL PULSE', x0 + lw + gap, base);
  const by = base + (big ? 30 : 26);
  hr(ctx, by, 4); hr(ctx, by + 44, 1.5);
  ctx.fillStyle = INK; ctx.font = '20px IN7';
  spaced(ctx, longDate.toUpperCase(), M, by + 30, 1.5);
  spaced(ctx, `TODAY'S TOP ${ed.length}`, W - M, by + 30, 1.5, 'right');
  return by + 44;
}

// ── slide 1: front page ──
function slide1() {
  const { c, ctx } = pageBase(1);
  let y = masthead(ctx, true) + 26;
  const ph = 300;
  if (pic?.photo) {                                          // lead photo, cover-cropped
    const im = pic.photo, s = Math.max((W - 2 * M) / im.width, ph / im.height);
    ctx.save(); ctx.beginPath(); ctx.rect(M, y, W - 2 * M, ph); ctx.clip();
    ctx.drawImage(im, M + (W - 2 * M - im.width * s) / 2, y + (ph - im.height * s) / 2, im.width * s, im.height * s);
    ctx.restore();
    y += ph + 30;
  }
  ctx.fillStyle = RED; ctx.font = '20px IN7'; spaced(ctx, `1 · ${cat(lead)}`, M, y + 14, 2.5);
  ctx.fillStyle = INK; ctx.font = '48px PF9';
  y = para(ctx, lead.title, M, y + 68, W - 2 * M, 55, pic?.photo ? 3 : 5);
  ctx.font = '26px SS4'; ctx.fillStyle = '#2b2b2b';
  y = para(ctx, summaryOf(lead), M, y + 14, W - 2 * M, 37, pic?.photo ? 2 : 4) + 8;
  hr(ctx, y, 1.5);
  ctx.fillStyle = INK; ctx.font = '19px IN7'; spaced(ctx, 'ALSO IN TODAY\'S PAPER', M, y + 38, 2);
  y += 54;
  for (const [i, a] of rest.slice(0, 4).entries()) {
    if (y > H - 170) break;
    ctx.fillStyle = RED; ctx.font = '34px PF9'; ctx.fillText(String(i + 2), M, y + 36);
    ctx.fillStyle = INK; ctx.font = '27px PF7';
    y = para(ctx, a.title, M + 52, y + 34, W - 2 * M - 52, 33, 1) + 10;
  }
  return c.encode('jpeg', 92);
}

// ── slides 2 & 3: two columns of numbered stories ──
function listSlide(no, items, startN) {
  const { c, ctx } = pageBase(no);
  let top = masthead(ctx, false) + 18;
  const colW = (W - 2 * M - 40) / 2, rows = Math.ceil(items.length / 2);
  const bottom = H - 110, rowH = (bottom - top) / rows;
  ctx.fillStyle = RULE; ctx.fillRect(W / 2 - 0.5, top + 8, 1, rows * rowH - 16);
  items.forEach((a, i) => {
    const col = i % 2, row = Math.floor(i / 2), x = M + col * (colW + 40);
    let y = top + row * rowH + 8;
    ctx.fillStyle = RED; ctx.font = '44px PF9'; ctx.fillText(String(startN + i), x, y + 40);
    const nw = ctx.measureText(String(startN + i)).width;
    ctx.fillStyle = '#555'; ctx.font = '17px IN7'; spaced(ctx, cat(a), x + nw + 12, y + 38, 2);
    ctx.fillStyle = INK; ctx.font = '29px PF7';
    y = para(ctx, a.title, x, y + 82, colW, 35, 3);
    ctx.fillStyle = '#2b2b2b'; ctx.font = '22px SS4';
    const room = Math.floor((top + (row + 1) * rowH - 18 - (y + 4)) / 30);
    if (room > 0 && summaryOf(a)) para(ctx, clip(T(summaryOf(a)), 220), x, y + 8, colW, 30, Math.min(room, 4));
    if (row < rows - 1) { ctx.fillStyle = RULE; ctx.fillRect(x, top + (row + 1) * rowH - 4, colW, 1); }
  });
  if (no === 3 && items.length % 2) {                        // empty last cell → call to action
    const x = M + colW + 40, y = top + (rows - 1) * rowH + 20;
    ctx.fillStyle = NAVY; ctx.fillRect(x, y, colW, rowH - 44);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = '34px PF9'; ctx.fillText('Read every story', x + colW / 2, y + (rowH - 44) / 2 - 8);
    ctx.font = '24px IN7'; ctx.fillText('globalpulse.co.in/newspaper', x + colW / 2, y + (rowH - 44) / 2 + 32);
    ctx.textAlign = 'left';
  }
  return c.encode('jpeg', 92);
}

const slides = [await slide1(), await listSlide(2, rest.slice(0, 8), 2), await listSlide(3, rest.slice(8, 15), 10)];
const caption = [
  `📰 TODAY'S NEWSPAPER — ${longDate}`,
  '',
  `The top ${ed.length} stories from India and the world, on one page:`,
  '',
  ...ed.map((a, i) => `${i + 1}. ${T(a.title)}`),
  '',
  '🔗 Read every story in full: link in bio · globalpulse.co.in/newspaper',
  '',
  hashtagsFor({ title: ed.map(a => a.title).join(' ') }, { extra: ['#newspaper', '#todaysnews', '#headlines', '#worldnews'], max: 20 }),
].join('\n');

if (DRY_RUN) {
  slides.forEach((b, i) => fs.writeFileSync(`newspaper-${i + 1}.jpg`, b));
  fs.writeFileSync('newspaper-caption.txt', caption);
  stop(`[dry-run] newspaper-1..3.jpg + caption (${ed.length} stories, lead photo: ${pic?.from || 'none'})`);
}

const { data: stored } = await db.from('app_settings').select('key').eq('key', 'ig_token').maybeSingle();
if (!IG_ACCESS_TOKEN && !stored) stop('Instagram not set up (no IG_ACCESS_TOKEN) — skipping.');
const token = await getToken();
const urls = [];
for (const [i, jpg] of slides.entries()) {
  const key = `ig/newspaper-${today}-${Date.now()}-${i + 1}.jpg`;
  const up = await db.storage.from('covers').upload(key, jpg, { contentType: 'image/jpeg', upsert: true });
  if (up.error) { console.error('upload: ' + up.error.message); process.exit(1); }
  urls.push(db.storage.from('covers').getPublicUrl(key).data.publicUrl);
}
const res = await publishCarousel({ token, imageUrls: urls, caption });
await db.from('app_settings').upsert({ key: 'ig_newspaper_date', value: today, updated_at: new Date().toISOString() });
console.log(`✓ Newspaper posted to Instagram (${ed.length} stories) ${res.permalink || ''}`);
process.exit(0);
