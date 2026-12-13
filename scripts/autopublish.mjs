// GlobalPulse auto-publish
// Reads RSS feeds, skips stories already on the site, and saves new ones to Supabase.
// If ANTHROPIC_API_KEY is set, Claude rewrites each story into a full article (paid API).
// If not, the story is published as a short summary with a link to the original (free).
//
// Runs on GitHub Actions (see .github/workflows/autopublish.yml), or locally:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/autopublish.mjs
import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';
import { FEEDS } from './feeds.mjs';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY,
  ANTHROPIC_MODEL = 'claude-haiku-5-5',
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

// ── Claude rewrite (optional) ───────────────────────────────
let anthropic = null;
if (ANTHROPIC_API_KEY) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
}

async function rewriteWithClaude({ title, raw, source, category }) {
  const prompt = `You are a senior news editor at GlobalPulse, an Indian digital news publication. Rewrite the RSS item below into an original, publication-ready news article for Indian readers.

Source: ${source}
Category: ${category}
Original title: ${title}
Original text: ${raw.slice(0, 4000)}

Rules:
- Use ONLY facts present in the original text. Do not invent quotes, numbers, names or events. If the original is short, write a shorter article rather than padding it.
- EXCERPT: a punchy 2–3 sentence summary with the most newsworthy fact.
- CONTENT: 4–7 paragraphs of clear, professional prose in your own words. Explain context and, where genuinely relevant, the India angle. No bullet points, no headings, don't repeat the title.
- Separate paragraphs with a blank line.

Reply ONLY with JSON: {"excerpt": "...", "content": "..."}`;

  const msg = await anthropic.messages.create({
    model: ANTHROPIC_MODEL, max_tokens: 2000,
    messages: [{ role: 'user', content: prompt }],
  });
  const text = msg.content.find(c => c.type === 'text')?.text || '';
  const json = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || 'null');
  if (!json?.content) throw new Error('Claude returned no content');
  return { excerpt: stripHtml(json.excerpt || '').slice(0, 500), content: paragraphs(stripHtml(json.content.replace(/\n/g, '\u0000')).replace(/\u0000/g, '\n')) };
}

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

let published = 0, skipped = 0, failed = 0;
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
    let excerpt, content;
    if (anthropic && raw.length > 40) {
      ({ excerpt, content } = await rewriteWithClaude({ title, raw, source: f.source, category: f.category }));
    } else {
      excerpt = raw.slice(0, 400) || title;
      content = raw ? paragraphs(raw) : '';
    }
    const row = {
      title, slug, excerpt, content,
      cover_image: coverImage(item),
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
    if (/credit balance|401|invalid x-api-key/i.test(m)) { console.error('Stopping: Anthropic API key/credit problem.'); break; }
  }
}

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s — published ${published}, skipped ${skipped}, failed ${failed}, AI rewrite: ${anthropic ? 'on' : 'off'}`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
