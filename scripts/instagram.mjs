// Auto-post new GlobalPulse stories to Instagram (@globalpulse.in_).
// Runs after auto-publish every hour. For each chosen story it draws the GlobalPulse-style
// image (same design as the admin Instagram maker), uploads it, and publishes it with a caption.
//
// Which stories: Featured or Breaking ones (set IG_ALL_STORIES=1 for every story),
// published in the last IG_WINDOW_HOURS, never posted before, at most IG_DAILY_MAX per 24 hours.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { drawPost, caption } from '../public/assets/js/insta.js';
import { getToken, publishImage } from './lib/instagram-api.mjs';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IG_ACCESS_TOKEN,
  IG_DAILY_MAX = '6', IG_PER_RUN = '2', IG_WINDOW_HOURS = '12', IG_ALL_STORIES = '',
  IG_FORMAT = 'post', DRY_RUN = '',
} = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// Is Instagram set up at all?
const { data: stored } = await db.from('app_settings').select('key').eq('key', 'ig_token').maybeSingle();
if (!IG_ACCESS_TOKEN && !stored) { console.log('Instagram not set up (no IG_ACCESS_TOKEN) — skipping.'); process.exit(0); }

// Fonts + logo for the image
const here = path.dirname(fileURLToPath(import.meta.url));
const F = f => path.join(here, 'fonts', f);
GlobalFonts.registerFromPath(F('PlayfairDisplay_700Bold.ttf'), 'Playfair Display');
for (const f of ['Inter_400Regular.ttf', 'Inter_600SemiBold.ttf', 'Inter_700Bold.ttf', 'Inter_800ExtraBold.ttf']) GlobalFonts.registerFromPath(F(f), 'Inter');
const logo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'logo-light.png')));

// 1) How many did we post in the last 24 hours?
const dayAgo = new Date(Date.now() - 864e5).toISOString();
const { count: postedToday } = await db.from('articles').select('id', { count: 'exact', head: true }).gte('ig_posted_at', dayAgo);
const room = Math.min(parseInt(IG_PER_RUN), parseInt(IG_DAILY_MAX) - (postedToday || 0));
if (room <= 0) { console.log(`Daily Instagram limit reached (${postedToday}/${IG_DAILY_MAX}).`); process.exit(0); }

// 2) Pick stories
const now = new Date().toISOString();
const since = new Date(Date.now() - parseFloat(IG_WINDOW_HOURS) * 3.6e6).toISOString();
let q = db.from('articles').select('id,title,excerpt,cover_image,is_breaking,is_featured,source_name,category:categories(name,color)')
  .in('status', ['published', 'scheduled']).is('ig_posted_at', null).gte('published_at', since).lte('published_at', now)
  .order('is_breaking', { ascending: false }).order('published_at', { ascending: false }).limit(room);
if (!IG_ALL_STORIES) q = q.or('is_featured.eq.true,is_breaking.eq.true');
const { data: items, error } = await q;
if (error) { console.error(error.message); process.exit(1); }
if (!items.length) { console.log('No new stories for Instagram.'); process.exit(0); }

const token = DRY_RUN ? '' : await getToken();
let done = 0;
for (const a of items) {
  try {
    // photo
    let photo = null;
    if (a.cover_image) {
      try {
        const r = await fetch(a.cover_image, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GlobalPulseBot/1.0)' } });
        if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) photo = await loadImage(Buffer.from(await r.arrayBuffer()));
      } catch { /* coloured background instead */ }
    }
    // draw
    const canvas = createCanvas(1080, 1350);
    drawPost(canvas, { title: a.title, excerpt: a.excerpt, category: a.category, breaking: a.is_breaking, showSummary: false, format: IG_FORMAT, photo, logo });
    const jpg = await canvas.encode('jpeg', 90);
    const cap = caption({ title: a.title, excerpt: a.excerpt, category: a.category, breaking: a.is_breaking, source: a.source_name });
    if (DRY_RUN) { fs.writeFileSync(`ig-${a.id}.jpg`, jpg); console.log(`[dry-run] saved ig-${a.id}.jpg — ${a.title}`); continue; }

    // upload (Instagram fetches the image from a public link)
    const key = `ig/${a.id}-${Date.now()}.jpg`;
    const up = await db.storage.from('covers').upload(key, jpg, { contentType: 'image/jpeg', upsert: true });
    if (up.error) throw new Error('upload: ' + up.error.message);
    const imageUrl = db.storage.from('covers').getPublicUrl(key).data.publicUrl;

    // publish
    const res = await publishImage({ token, imageUrl, caption: cap });
    await db.from('articles').update({ ig_posted_at: new Date().toISOString() }).eq('id', a.id);
    done++;
    console.log(`✓ Instagram: ${a.title.slice(0, 70)} ${res.permalink || ''}`);
    await new Promise(r => setTimeout(r, 5000));
  } catch (e) {
    console.warn(`✗ ${a.title.slice(0, 60)} — ${String(e.message).slice(0, 200)}`);
    if (/token|OAuth|permission|session/i.test(e.message)) { console.error('Stopping: check the Instagram token (README → Instagram).'); break; }
  }
}
console.log(`Done — posted ${done} to Instagram (${(postedToday || 0) + done}/${IG_DAILY_MAX} in the last 24h).`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
