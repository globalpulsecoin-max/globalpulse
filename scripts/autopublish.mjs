// GlobalPulse auto-publish
// Reads RSS feeds, skips stories already on the site, and saves new ones to Supabase.
// With an AI key (GEMINI_API_KEY — free tier, or ANTHROPIC_API_KEY — paid) each story is written as an
// original 10–11 line article with key points. Without one, it is published as a short summary.
// Every story gets a real photo: its own feed photo → the news page's photo → an AI photo (never blank).
// A catch-up pass also fixes recent stories that are missing a photo or the detailed write-up.
//
// Runs on GitHub Actions (see .github/workflows/autopublish.yml), or locally:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/autopublish.mjs
import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';
import { createCanvas } from '@napi-rs/canvas';
import { FEEDS } from './feeds.mjs';
import { writeStory, aiProvider } from './lib/ai-writer.mjs';
import { findPhoto } from './lib/ig-photo.mjs';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
  BACKFILL_MAX = '4',      // recent stories fixed per run (missing photo / detailed write-up)
  MAX_PER_FEED = '2',      // newest N items looked at per feed
  MAX_NEW = '12',          // max new articles per run (controls AI cost)
  DRY_RUN = '',            // "1" = don't write to the database
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GlobalPulseBot/1.0; +https://globalpulse.co.in)' },
  customFields: { item: [['media:content', 'media:content', { keepArray: true }], ['media:thumbnail', 'media:thumbnail'], ['media:group', 'media:group']] },
});

// ── helpers ─────────────────────────────────────────────────
const stripHtml = (s = '') => s.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
const escHtml = (s = '') => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slugify = t => t.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 90).replace(/-+$/, '');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cleanLink = u => { try { const x = new URL(u); ['utm_source', 'utm_medium', 'utm_campaign', 'at_medium', 'at_campaign'].forEach(k => x.searchParams.delete(k)); return x.toString(); } catch { return u; } };

function coverImage(item) {
  const pick = [];
  if (item.enclosure?.url && (!item.enclosure.type || item.enclosure.type.startsWith('image'))) pick.push(item.enclosure.url);
  for (const m of [].concat(item['media:content'] || [])) if (m?.$?.url && (!m.$.medium || m.$.medium === 'image')) pick.push(m.$.url);
  if (item['media:thumbnail']?.$?.url) pick.push(item['media:thumbnail'].$.url);
  const g = item['media:group']?.['media:content']; if (g) for (const m of [].concat(g)) if (m?.$?.url) pick.push(m.$.url);
  if (item.itunes?.image) pick.push(item.itunes.image);
  const m = (item.content || item['content:encoded'] || '').match(/<img[^>]+src=["']([^"']+)["']/i); if (m) pick.push(m[1]);
  let url = pick.find(Boolean) || null;
  if (url) url = url.replace(/ichef\.bbci\.co\.uk\/(ace\/standard|news)\/\d+\//, 'ichef.bbci.co.uk/$1/976/'); // bigger BBC images
  return url;
}

const paragraphs = text => text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
  .map(p => `<p>${escHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n');

// ── photos ──────────────────────────────────────────────────
// Returns a web address for the story photo. AI photos are resized and saved in Supabase Storage.
async function photoFor(a, opts) {
  const pic = await findPhoto(a, opts);
  if (!pic) return null;
  if (pic.url) return pic.url;
  const img = pic.photo, w = Math.min(1280, img.width), h = Math.round(img.height * w / img.width);
  const c = createCanvas(w, h); c.getContext('2d').drawImage(img, 0, 0, w, h);
  const key = `auto/${(a.slug || 'story').slice(0, 60)}-${Date.now().toString(36)}.jpg`;
  const up = await db.storage.from('covers').upload(key, await c.encode('jpeg', 82), { contentType: 'image/jpeg', upsert: true });
  if (up.error) throw new Error('photo upload: ' + up.error.message);
  return db.storage.from('covers').getPublicUrl(key).data.publicUrl;
}
const writer = aiProvider();

// ── main ────────────────────────────────────────────────────
const started = Date.now();
const { data: cats, error: catErr } = await db.from('categories').select('id,slug');
if (catErr) { console.error('Cannot read categories:', catErr.message); process.exit(1); }
const catBySlug = new Map(cats.map(c => [c.slug, c.id]));

// 1) Gather candidates from all feeds (in parallel)
const perFeed = parseInt(MAX_PER_FEED), maxNew = parseInt(MAX_NEW);
const results = await Promise.allSettled(FEEDS.map(async f => {
  const feed = await parser.parseURL(f.url);
  return feed.items.slice(0, perFeed).map(item => ({ f, item }));
}));
let candidates = [];
results.forEach((r, i) => {
  if (r.status === 'fulfilled') candidates.push(...r.value);
  else console.warn(`✗ feed failed: ${FEEDS[i].source} ${FEEDS[i].url} — ${String(r.reason).slice(0, 120)}`);
});

// 2) Interleave categories so one feed can't fill the whole run
const byCat = {};
for (const c of shuffle(candidates)) (byCat[c.f.category] ||= []).push(c);
candidates = [];
while (Object.values(byCat).some(a => a.length)) for (const a of Object.values(byCat)) if (a.length) candidates.push(a.shift());

// 3) Skip ones we already have (by link or slug)
const links = candidates.map(c => cleanLink(c.item.link || '')).filter(Boolean);
const { data: existing } = await db.from('articles').select('source_url').in('source_url', links);
const have = new Set((existing || []).map(e => e.source_url));

let published = 0, skipped = 0, failed = 0, writerOff = false;
for (const { f, item } of candidates) {
  if (published >= maxNew) break;
  const title = stripHtml(item.title || '');
  const link = cleanLink(item.link || '');
  const categoryId = catBySlug.get(f.category);
  if (!title || !link || have.has(link) || !categoryId) { skipped++; continue; }

  const raw = stripHtml(item['content:encoded'] || item.content || item.contentSnippet || item.summary || '');
  const base = slugify(title) || 'story';
  const { data: clash } = await db.from('articles').select('id').eq('slug', base).maybeSingle();
  const slug = clash ? `${base}-${Date.now().toString(36)}` : base;

  try {
    const cover = await photoFor({ title, slug, cover_image: coverImage(item), source_url: link, category: { name: f.category } }).catch(() => null);
    if (!cover) { skipped++; console.warn(`– no usable photo yet, will retry next run: ${title.slice(0, 70)}`); continue; }
    let excerpt = raw.slice(0, 400) || title, content = raw ? paragraphs(raw) : '';
    if (writer && !writerOff) {
      try { const w = await writeStory({ title, raw, url: link, source: f.source, category: f.category }); if (w) ({ excerpt, content } = w); }
      catch (e) { console.warn(`  (AI write skipped: ${String(e.message).slice(0, 120)})`); if (/quota|exhausted|429|401|403|api.?key|authentication|credit|permission/i.test(e.message)) { writerOff = true; console.warn('  AI writer turned off for this run — check the API key / credit.'); } }
    }
    const row = {
      title, slug, excerpt, content,
      cover_image: cover,
      status: 'published', category_id: categoryId,
      source_name: f.source, source_url: link,
      published_at: new Date().toISOString(),
    };
    if (DRY_RUN) { console.log('[dry-run]', f.category, '|', title); published++; continue; }
    const { error } = await db.from('articles').insert(row);
    if (error) { if (error.code === '23505') { skipped++; continue; } throw error; }
    have.add(link); published++;
    console.log(`✓ ${f.category.padEnd(13)} ${f.source.padEnd(15)} ${title.slice(0, 80)}`);
  } catch (e) {
    failed++;
    const m = String(e?.message || e);
    console.warn(`✗ ${title.slice(0, 60)} — ${m.slice(0, 160)}`);
  }
}

// 4) Catch-up: recent stories with no photo, or (when an AI key is set) without the detailed write-up
let fixed = 0;
if (!DRY_RUN) {
  const since = new Date(Date.now() - 3 * 864e5).toISOString();
  const { data: recent } = await db.from('articles')
    .select('id,title,slug,excerpt,content,cover_image,source_url,source_name,category:categories(name)')
    .eq('status', 'published').gte('published_at', since).order('published_at', { ascending: false }).limit(150);
  const needs = (recent || []).filter(a => !a.cover_image || (writer && !writerOff && a.source_url && !/Key points<\/h3>/i.test(a.content || '')))
    .sort((x, y) => (x.cover_image ? 1 : 0) - (y.cover_image ? 1 : 0));   // missing photos first
  for (const a of needs.slice(0, parseInt(BACKFILL_MAX))) {
    const patch = {};
    try {
      if (!a.cover_image) { const url = await photoFor(a); if (url) patch.cover_image = url; }
      if (writer && !writerOff && a.source_url && !/Key points<\/h3>/i.test(a.content || '')) {
        const w = await writeStory({ title: a.title, raw: stripHtml(`${a.excerpt || ''} ${a.content || ''}`), url: a.source_url, source: a.source_name, category: a.category?.name });
        if (w) { patch.excerpt = w.excerpt; patch.content = w.content; }
      }
      if (Object.keys(patch).length) { await db.from('articles').update(patch).eq('id', a.id); fixed++; console.log(`↻ fixed ${Object.keys(patch).join('+')}: ${a.title.slice(0, 70)}`); }
    } catch (e) { console.warn(`↻ ✗ ${a.title.slice(0, 50)} — ${String(e.message).slice(0, 120)}`); if (/quota|exhausted|429|401|403|api.?key|authentication|credit/i.test(e.message)) writerOff = true; }
  }
}

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s — published ${published}, skipped ${skipped}, failed ${failed}, fixed ${fixed}, AI writer: ${writer || 'off (add GEMINI_API_KEY)'}`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
