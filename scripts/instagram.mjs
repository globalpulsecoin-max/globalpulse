// Auto-post GlobalPulse stories to Instagram (@globalpulse.in_) — mainly INDIAN news, 4–5 posts a day.
// Each post is a 2-slide carousel in the GlobalPulse style (same design as the admin Instagram maker,
// public/assets/js/insta.js):
//   slide 1 "Brief"     — big photo, headline, one-line brief
//   slide 2 "In detail" — photo strip, headline, summary, key points
//
// Runs after auto-publish every hour and posts at most one story per run:
//   • INDIAN news (India category, or stories about India): up to IG_INDIA_DAILY a day (default 5)
//   • other news: only IMPORTANT ones (Breaking or Featured): up to IG_OTHER_DAILY a day (default 2)
//   • only in daytime India (IG_START_HOUR–IG_END_HOUR IST, default 8:00–22:00)
//   • at least IG_MIN_GAP_HOURS between posts (default 3) so they spread over the day;
//     a Breaking story only needs IG_BREAKING_GAP_HOURS (default 1)
// A story is only posted with a real photo: its own photo → the news page's photo → an AI photo.
// If none can be found it is skipped (never posted with a blank image).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { drawPost } from '../public/assets/js/insta.js';
import { buildContent, buildCaption } from './lib/ig-content.mjs';
import { findPhoto } from './lib/ig-photo.mjs';
import { getToken, publishCarousel } from './lib/instagram-api.mjs';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IG_ACCESS_TOKEN,
  IG_INDIA_DAILY = '5', IG_OTHER_DAILY = '2', IG_MIN_GAP_HOURS = '3', IG_BREAKING_GAP_HOURS = '1',
  IG_START_HOUR = '8', IG_END_HOUR = '22', IG_WINDOW_HOURS = '12', DRY_RUN = '', IG_FORCE = '',
} = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stop = msg => { console.log(msg); process.exit(0); };

// Is Instagram set up at all?
const { data: stored } = await db.from('app_settings').select('key').eq('key', 'ig_token').maybeSingle();
if (!IG_ACCESS_TOKEN && !stored && !DRY_RUN) stop('Instagram not set up (no IG_ACCESS_TOKEN) — skipping.');

const INDIA = /\b(India|Indian|Bharat|Modi|Lok Sabha|Rajya Sabha|RBI|ISRO|BCCI|IPL|Bengaluru|Bangalore|Karnataka|Mumbai|Delhi|Chennai|Kolkata|Hyderabad|Pune|Ahmedabad|Kerala|Tamil Nadu|Maharashtra|Gujarat|Rajasthan|Uttar Pradesh|Bihar|West Bengal|Telangana|Andhra|Odisha|Punjab|Haryana|Assam|Goa|Madhya Pradesh|Jammu|Kashmir|rupee|crore|lakh)\b|₹/i;
const isIndian = a => a.category?.slug === 'india' || INDIA.test(`${a.title} ${a.excerpt || ''}`);
const important = a => a.is_breaking || a.is_featured;

// 1) Timing — daytime in India  (IG_FORCE=1 skips the time checks, for a manual test run)
const istHour = parseInt(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
if (!IG_FORCE && (istHour < parseInt(IG_START_HOUR) || istHour >= parseInt(IG_END_HOUR))) stop(`Outside posting hours (${istHour}:00 IST) — Instagram waits for the morning.`);

// 2) What did we post in the last 24 hours?
const dayAgo = new Date(Date.now() - 864e5).toISOString();
const { data: posted } = await db.from('articles').select('title,excerpt,ig_posted_at,category:categories(slug)').gte('ig_posted_at', dayAgo).order('ig_posted_at', { ascending: false });
const indiaLeft = parseInt(IG_INDIA_DAILY) - (posted || []).filter(isIndian).length;
const otherLeft = parseInt(IG_OTHER_DAILY) - (posted || []).filter(a => !isIndian(a)).length;
const hoursSince = posted?.length ? (Date.now() - new Date(posted[0].ig_posted_at)) / 3.6e6 : 99;
if (indiaLeft <= 0 && otherLeft <= 0) stop(`Daily Instagram limits reached (India ${IG_INDIA_DAILY}, others ${IG_OTHER_DAILY}).`);

// 3) Pick the story — Breaking first, then Indian news, then other important news
const now = new Date().toISOString();
const since = new Date(Date.now() - parseFloat(IG_WINDOW_HOURS) * 3.6e6).toISOString();
const { data: recent, error } = await db.from('articles')
  .select('id,title,excerpt,content,cover_image,source_url,is_breaking,is_featured,source_name,published_at,category:categories(name,slug,color)')
  .in('status', ['published', 'scheduled']).is('ig_posted_at', null).gte('published_at', since).lte('published_at', now)
  .order('published_at', { ascending: false }).limit(80);
if (error) { console.error(error.message); process.exit(1); }
const gapOk = a => IG_FORCE || hoursSince >= parseFloat(a.is_breaking ? IG_BREAKING_GAP_HOURS : IG_MIN_GAP_HOURS);
const eligible = a => gapOk(a) && (isIndian(a) ? indiaLeft > 0 : otherLeft > 0 && important(a));
const rank = a => (a.is_breaking ? 0 : 4) + (isIndian(a) ? 0 : 2) + (a.category?.slug === 'india' ? 0 : 1);
const items = recent.filter(eligible).sort((x, y) => rank(x) - rank(y));
if (!items.length) stop(hoursSince < parseFloat(IG_MIN_GAP_HOURS)
  ? `Last Instagram post was ${hoursSince.toFixed(1)}h ago — next one after ${IG_MIN_GAP_HOURS}h (sooner only for Breaking news).`
  : 'No new Indian or important stories for Instagram right now.');
const room = 1;   // one post per run keeps them spread out

// Fonts (one family name per weight — Skia otherwise picks the wrong weight) + logo
const here = path.dirname(fileURLToPath(import.meta.url));
const F = f => path.join(here, 'fonts', f);
GlobalFonts.registerFromPath(F('PlayfairDisplay_700Bold.ttf'), 'Playfair Display');
for (const [f, fam] of [['Inter_400Regular.ttf', 'Inter4'], ['Inter_600SemiBold.ttf', 'Inter6'], ['Inter_700Bold.ttf', 'Inter7'], ['Inter_800ExtraBold.ttf', 'Inter8']]) GlobalFonts.registerFromPath(F(f), fam);
const logo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'logo-light.png')));
const footLogo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'ig-logo-round.png')));
const render = o => { const c = createCanvas(1080, 1350); drawPost(c, { format: 'post', logo, footLogo, ...o }); return c.encode('jpeg', 92); };

const token = DRY_RUN ? '' : await getToken();
let done = 0;
for (const a of items) {
  if (done >= room) break;
  try {
    // photo first — no photo, no post
    const pic = await findPhoto(a);
    if (!pic) { console.warn(`– skipped (no usable photo): ${a.title.slice(0, 70)}`); continue; }

    const c = await buildContent(a);
    const base = { category: a.category, breaking: a.is_breaking, photo: pic.photo, photoIsAI: pic.isAI };
    const slides = [
      await render({ ...base, mode: 'brief', title: c.headline, excerpt: c.brief, slideNote: 'Swipe for details  →' }),
      await render({ ...base, mode: 'detail', title: c.headline, excerpt: c.summary, points: c.highlights }),
    ];
    const cap = buildCaption(a, { ...c, photoIsAI: pic.isAI });

    if (DRY_RUN) {
      slides.forEach((b, i) => fs.writeFileSync(`ig-${a.id}-${i + 1}.jpg`, b));
      fs.writeFileSync(`ig-${a.id}-caption.txt`, cap);
      console.log(`[dry-run] ig-${a.id}-1.jpg + -2.jpg (${pic.from}) — ${a.title}`); done++; continue;
    }

    // upload both slides (Instagram fetches images from a public link)
    const urls = [];
    for (const [i, jpg] of slides.entries()) {
      const key = `ig/${a.id}-${Date.now()}-${i + 1}.jpg`;
      const up = await db.storage.from('covers').upload(key, jpg, { contentType: 'image/jpeg', upsert: true });
      if (up.error) throw new Error('upload: ' + up.error.message);
      urls.push(db.storage.from('covers').getPublicUrl(key).data.publicUrl);
    }

    const res = await publishCarousel({ token, imageUrls: urls, caption: cap });
    await db.from('articles').update({ ig_posted_at: new Date().toISOString() }).eq('id', a.id);
    done++;
    console.log(`✓ Instagram (Brief + Detail, ${pic.from}): ${a.title.slice(0, 70)} ${res.permalink || ''}`);
  } catch (e) {
    console.warn(`✗ ${a.title.slice(0, 60)} — ${String(e.message).slice(0, 200)}`);
    if (/token|OAuth|permission|session/i.test(e.message)) { console.error('Stopping: check the Instagram token (README → Instagram).'); break; }
  }
}
console.log(`Done — posted ${done}. Left today: India ${Math.max(0, indiaLeft - done)}, others ${otherLeft}.`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
