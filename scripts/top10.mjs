// "Top 10 News Today" — one Instagram carousel every evening: the 10 biggest stories of the last 24 hours,
// one slide each (photo, rank, headline, short summary), with a numbered caption and hashtags.
// Carousels like this get saved and shared more than single posts, which helps reach new people.
// Runs on GitHub Actions (top10.yml). Posts once a day (app_settings 'ig_top10_date'); TOP10_FORCE=1 posts again.
// DRY_RUN=1 only saves the slides and caption as files.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { drawPost } from '../public/assets/js/insta.js';
import { pickEdition, PAPER_FIELDS } from '../public/assets/js/paper.js';
import { hashtagsFor } from '../public/assets/js/hashtags.js';
import { buildContent } from './lib/ig-content.mjs';
import { findPhoto } from './lib/ig-photo.mjs';
import { getToken, publishCarousel } from './lib/instagram-api.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IG_ACCESS_TOKEN, DRY_RUN = '', TOP10_FORCE = '' } = process.env;
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stop = m => { console.log(m); process.exit(0); };
const IST = 'Asia/Kolkata';
const today = new Date().toLocaleDateString('en-CA', { timeZone: IST });

const { data: stored } = await db.from('app_settings').select('key').eq('key', 'ig_token').maybeSingle();
if (!IG_ACCESS_TOKEN && !stored && !DRY_RUN) stop('Instagram not set up — skipping.');
const { data: last } = await db.from('app_settings').select('value').eq('key', 'ig_top10_date').maybeSingle();
if (!TOP10_FORCE && !DRY_RUN && last?.value === today) stop(`Today's Top 10 (${today}) is already on Instagram.`);

// the day's biggest stories (last 24 hours), duplicates merged, a mix of sections
const since = new Date(Date.now() - 864e5).toISOString();
const { data: pool, error } = await db.from('articles').select(PAPER_FIELDS.replace('category:categories(name,slug)', 'category:categories(name,slug,color)') + ',content')
  .eq('status', 'published').gte('published_at', since).order('published_at', { ascending: false }).limit(250);
if (error) stop('DB: ' + error.message);
const ranked = pickEdition(pool || [], 20);
if (ranked.length < 10) stop(`Only ${ranked.length} stories in the last 24 hours — no Top 10 today.`);

// fonts + logo (same look as the other GlobalPulse posts)
const here = path.dirname(fileURLToPath(import.meta.url));
const F = f => path.join(here, 'fonts', f);
GlobalFonts.registerFromPath(F('PlayfairDisplay_700Bold.ttf'), 'Playfair Display');
for (const [f, fam] of [['Inter_400Regular.ttf', 'Inter4'], ['Inter_600SemiBold.ttf', 'Inter6'], ['Inter_700Bold.ttf', 'Inter7'], ['Inter_800ExtraBold.ttf', 'Inter8']]) GlobalFonts.registerFromPath(F(f), fam);
const logo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'logo-light.png')));
const footLogo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'ig-logo-round.png')));
const shortDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST }).toUpperCase();

// 10 stories that have a real photo
const picked = [];
for (const a of ranked) {
  if (picked.length >= 10) break;
  const pic = await findPhoto(a).catch(() => null);
  if (!pic) { console.warn(`– no photo, skipped: ${a.title.slice(0, 60)}`); continue; }
  const c = await buildContent(a).catch(() => null);
  picked.push({ a, pic, c });
}
if (picked.length < 10) stop(`Only ${picked.length} stories with photos — no Top 10 today.`);

const RED = '#d62828';
const slides = [];
for (const [i, { a, pic, c }] of picked.entries()) {
  const cv = createCanvas(1080, 1350);
  drawPost(cv, {
    format: 'post', mode: 'brief', logo, footLogo, category: a.category, photo: pic.photo, photoIsAI: pic.isAI,
    title: c?.headline || a.title, excerpt: c?.brief || a.excerpt || '',
    banner: [i === 0 ? `TOP 10 TODAY · ${shortDate}` : `#${i + 1} OF 10`, RED],
    slideNote: i === 0 ? 'Swipe for all 10 stories  →' : i < 9 ? `Next: #${i + 2}  →` : 'Full stories · link in bio',
  });
  const ctx = cv.getContext('2d'), photoBottom = Math.round(1350 * 0.56);
  if (i === 0) {   // big cover title on the photo
    const sh = ctx.createLinearGradient(0, 170, 0, 560); sh.addColorStop(0, 'rgba(6,14,30,0)'); sh.addColorStop(0.5, 'rgba(6,14,30,.55)'); sh.addColorStop(1, 'rgba(6,14,30,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, 170, 1080, 390);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
    ctx.font = '800 150px Inter8'; ctx.fillText('TOP 10', 540, 390);
    ctx.font = '800 64px Inter8'; ctx.fillText('NEWS TODAY', 540, 470); ctx.textAlign = 'left';
  }
  // rank circle on the photo
  const r = 74, cx = 1080 - 72 - r, cy = photoBottom - r - 30;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = RED; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${i === 9 ? 70 : 84}px Inter8`;
  ctx.fillText(String(i + 1), cx, cy + 4); ctx.textAlign = 'left';
  slides.push(await cv.encode('jpeg', 90));
}

const longDate = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: IST });
const caption = [
  `🔟 TOP 10 NEWS TODAY — ${longDate}`,
  '',
  'The 10 biggest stories from India and the world in one swipe 👉',
  '',
  ...picked.map(({ a, c }, i) => `${i + 1}. ${c?.headline || a.title}`),
  '',
  '💾 Save this post and share it with someone who missed today\'s news.',
  '🔔 Follow @globalpulse.in_ for your daily Top 10.',
  '🔗 Full stories: link in bio · globalpulse.co.in',
  '',
  hashtagsFor({ title: picked.map(p => p.a.title).join(' ') }, { extra: ['#top10', '#top10news', '#todaysnews', '#newsoftheday', '#headlines', '#carousel', '#savethis'], max: 30 }),
].join('\n').slice(0, 2200);

if (DRY_RUN) {
  slides.forEach((b, i) => fs.writeFileSync(`top10-${i + 1}.jpg`, b));
  fs.writeFileSync('top10-caption.txt', caption);
  stop('[dry-run] top10-1..10.jpg + caption');
}

const urls = [];
for (const [i, jpg] of slides.entries()) {
  const key = `ig/top10-${today}-${Date.now()}-${i + 1}.jpg`;
  const up = await db.storage.from('covers').upload(key, jpg, { contentType: 'image/jpeg', upsert: true });
  if (up.error) stop('upload: ' + up.error.message);
  urls.push(db.storage.from('covers').getPublicUrl(key).data.publicUrl);
}
const token = await getToken();
const res = await publishCarousel({ token, imageUrls: urls, caption, maxWaitMs: 180000 });
await db.from('app_settings').upsert({ key: 'ig_top10_date', value: today, updated_at: new Date().toISOString() });
console.log(`✓ Top 10 posted: ${res.permalink || ''}`);
