// "✨ Write with Claude" (Admin → Write with Claude).
// Claude researches a topic on the web and writes a GlobalPulse Explainer, saved as a DRAFT for the
// editor to review and publish. Runs on GitHub Actions (claude-write.yml) because research takes minutes.
//
// Steps: 1) research with Claude + web search  2) write the article (structured tool output)
//        3) find a cover photo online automatically  4) save as draft  5) report to the admin page
// Env: TOPIC, NOTES, REQUEST_ID, ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Result → app_settings 'cw_req_<REQUEST_ID>' = {"ok":true,"id":…,"slug":…,"title":…} or {"ok":false,"error":…}
import { createClient } from '@supabase/supabase-js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { findPhoto } from './lib/ig-photo.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, TOPIC = '', NOTES = '', REQUEST_ID = '',
  CLAUDE_WRITE_MODEL = 'claude-sonnet-5-5' } = process.env;
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const rid = REQUEST_ID.replace(/\W/g, '');
const report = async res => {
  if (rid) await db.from('app_settings').upsert({ key: `cw_req_${rid}`, value: JSON.stringify({ ...res, at: new Date().toISOString() }), updated_at: new Date().toISOString() });
  console.log(res.ok ? `✓ Draft saved: ${res.title} (id ${res.id})` : `✗ ${res.error}`);
  process.exit(0);
};
const progress = async step => {
  console.log('…', step);
  if (rid) await db.from('app_settings').upsert({ key: `cw_req_${rid}`, value: JSON.stringify({ done: false, step }), updated_at: new Date().toISOString() });
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = t => t.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 90).replace(/-+$/, '');
const UA = 'Mozilla/5.0 (compatible; GlobalPulseBot/1.0; +https://globalpulse.co.in)';

if (!TOPIC.trim()) await report({ ok: false, error: 'Topic is empty' });
if (!ANTHROPIC_API_KEY) await report({ ok: false, error: 'ANTHROPIC_API_KEY is not set in GitHub secrets' });

const { default: Anthropic } = await import('@anthropic-ai/sdk');
const claude = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
const cats = (await db.from('categories').select('id,name,slug').order('sort_order')).data || [];

try {
  // ── 1) research ───────────────────────────────────────────
  await progress('Researching the topic on the web…');
  const ask = `You are a researcher for GlobalPulse, an independent Indian news website (Bengaluru).
Research this topic for an explainer article for Indian readers:

TOPIC: ${TOPIC.trim()}
${NOTES.trim() ? `\nEDITOR'S OWN NOTES (first-hand knowledge — use them, they are the original part of the piece):\n${NOTES.trim()}\n` : ''}
Search the web for current, reliable facts (official government sites, established news outlets, reference works).
Then write detailed research notes: key facts with numbers and dates, how it works, background, what is new or
recently changed, what it means for ordinary people in India, and any open questions or disagreement.
Note which source each fact comes from. Never invent anything; if something could not be confirmed, say so.`;
  const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8, user_location: { type: 'approximate', city: 'Bengaluru', region: 'Karnataka', country: 'IN', timezone: 'Asia/Kolkata' } }];
  let messages = [{ role: 'user', content: ask }];
  const found = new Map();          // url → title (every search result and citation)
  let notes = '';
  for (let turn = 0; turn < 5; turn++) {
    const msg = await claude.messages.create({ model: CLAUDE_WRITE_MODEL, max_tokens: 6000, tools, messages });
    for (const b of msg.content) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(r => r.url && !found.has(r.url) && found.set(r.url, r.title || r.url));
      if (b.type === 'text') {
        notes += b.text;
        (b.citations || []).forEach(c => { if (c.url) { found.set(c.url, c.title || found.get(c.url) || c.url); notes += ` [${c.url}]`; } });
      }
    }
    if (msg.stop_reason !== 'pause_turn') break;
    messages = [...messages, { role: 'assistant', content: msg.content }];
  }
  if (notes.trim().length < 300) throw new Error('Research came back too thin — try a more specific topic');
  const srcList = [...found].slice(0, 40).map(([u, t], i) => `${i + 1}. ${t} — ${u}`).join('\n');

  // ── 2) write ──────────────────────────────────────────────
  await progress('Writing the explainer…');
  const writeReq = extra => claude.messages.create({
    model: CLAUDE_WRITE_MODEL, max_tokens: 6000,
    tools: [{
      name: 'save_article', description: 'Save the finished GlobalPulse Explainer.',
      input_schema: { type: 'object', required: ['title', 'excerpt', 'category_slug', 'sections', 'points', 'sources'], properties: {
        title: { type: 'string', description: 'Clear, factual headline, max 90 characters, no clickbait' },
        excerpt: { type: 'string', description: '2 sentences: what the reader will understand' },
        category_slug: { type: 'string', enum: cats.map(c => c.slug), description: 'Best matching category' },
        sections: { type: 'array', description: '4-6 sections, 650-950 words in total', items: { type: 'object', required: ['heading', 'paragraphs'], properties: {
          heading: { type: 'string', description: 'Short subheading (the first section may use an empty heading)' },
          paragraphs: { type: 'array', items: { type: 'string' } } } } },
        points: { type: 'array', items: { type: 'string' }, description: '4-6 key points, 5-14 words each' },
        sources: { type: 'array', description: '3-8 sources actually used, copied exactly from the list given', items: { type: 'object', required: ['title', 'url'], properties: { title: { type: 'string' }, url: { type: 'string' } } } },
        image_query: { type: 'string', description: '2-4 plain English words for a photo of the subject (a place, object or institution — never a person)' },
      } },
    }],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: `Write a GlobalPulse Explainer from the research notes below.

TOPIC: ${TOPIC.trim()}
${NOTES.trim() ? `EDITOR'S NOTES (weave these in — they are first-hand):\n${NOTES.trim()}\n` : ''}
RESEARCH NOTES:
${notes.slice(0, 30000)}

SOURCES FOUND (only cite from this list):
${srcList}

Rules:
- Use only facts from the notes. Never invent names, numbers, dates or quotes. Where facts are uncertain or disputed, say so plainly.
- Write entirely in your own words; never copy sentences from sources. Short quotes are not needed.
- Explain, don't just report: why it matters, how it works, what changes for readers in India.
- Neutral, clear, friendly tone for a general reader. No opinions on politics, no clickbait.
- 650-950 words across 4-6 sections.
You MUST reply by calling the save_article tool exactly once, with the complete article. Do not write anything else.${extra}` }],
  });
  let write = await writeReq('');
  let art = write.content.find(c => c.type === 'tool_use' && c.name === 'save_article')?.input;
  if (!art?.sections?.length) { write = await writeReq('\n\nIMPORTANT: call save_article now.'); art = write.content.find(c => c.type === 'tool_use' && c.name === 'save_article')?.input; }
  if (!art?.sections?.length) throw new Error('Claude did not return an article');

  const okUrl = u => /^https?:\/\//.test(u) && found.has(u);
  const sources = (art.sources || []).filter(s => okUrl(s.url));
  const fallbackSources = sources.length ? sources : [...found].slice(0, 5).map(([url, title]) => ({ url, title }));
  const content = art.sections.map(s => (s.heading?.trim() ? `<h2>${esc(s.heading.trim())}</h2>\n` : '') + (s.paragraphs || []).map(p => `<p>${esc(p)}</p>`).join('\n')).join('\n')
    + (art.points?.length ? `\n<h3>Key points</h3>\n<ul>${art.points.slice(0, 6).map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '')
    + `\n<h3>Sources</h3>\n<ul class="sources">${fallbackSources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.title || new URL(s.url).hostname)}</a></li>`).join('')}</ul>`
    + `\n<p class="exp-note"><em>This explainer was researched and drafted with AI assistance and reviewed by the GlobalPulse editor.</em></p>`;

  // ── 3) cover photo, found online automatically ────────────
  await progress('Finding a photo…');
  const title = String(art.title).trim().slice(0, 140);
  const slugBase = slugify(title) || `explainer-${Date.now().toString(36)}`;
  const cover = await coverFor({ title, slug: slugBase, sources: fallbackSources, query: art.image_query || TOPIC });

  // ── 4) save as draft ──────────────────────────────────────
  await progress('Saving the draft…');
  let slug = slugBase;
  const { data: clash } = await db.from('articles').select('id').eq('slug', slug).maybeSingle();
  if (clash) slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;
  const cat = cats.find(c => c.slug === art.category_slug) || cats[0];
  const { data: row, error } = await db.from('articles').insert({
    title, slug, excerpt: String(art.excerpt || '').slice(0, 500), content, cover_image: cover,
    status: 'draft', category_id: cat?.id ?? null, source_name: 'GlobalPulse Explainer', source_url: null,
  }).select('id,slug,title').single();
  if (error) throw new Error('Saving: ' + error.message);
  await report({ ok: true, ...row, cover: !!cover });
} catch (e) {
  await report({ ok: false, error: String(e?.message || e).slice(0, 300) });
}

// Photo: the main photo of each source page → a freely licensed Wikimedia Commons photo → AI picture (last resort)
async function coverFor({ title, slug, sources, query }) {
  for (const s of sources.slice(0, 6)) {
    const pic = await findPhoto({ title, slug, source_url: s.url }, { skipCover: true, noAI: true }).catch(() => null);
    if (pic?.url) return pic.url;
  }
  const wiki = await commonsPhoto(query).catch(() => null);
  if (wiki) return wiki;
  const ai = await findPhoto({ title, slug }, { skipCover: true }).catch(() => null);
  if (!ai) return null;
  if (ai.url) return ai.url;
  const img = ai.photo, w = Math.min(1280, img.width), h = Math.round(img.height * w / img.width);
  const c = createCanvas(w, h); c.getContext('2d').drawImage(img, 0, 0, w, h);
  const key = `auto/${slug.slice(0, 60)}-${Date.now().toString(36)}.jpg`;
  const up = await db.storage.from('covers').upload(key, await c.encode('jpeg', 82), { contentType: 'image/jpeg', upsert: true });
  return up.error ? null : db.storage.from('covers').getPublicUrl(key).data.publicUrl;
}
async function commonsPhoto(q) {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280`;
  const j = await (await fetch(u, { headers: { 'User-Agent': UA } })).json();
  const pages = Object.values(j?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || !/jpeg|png/.test(ii.mime) || ii.width < 800 || ii.height < 450) continue;
    const url = ii.thumburl || ii.url;
    try { const img = await loadImage(Buffer.from(await (await fetch(url, { headers: { 'User-Agent': UA } })).arrayBuffer())); if (img.width >= 640) return url; } catch {}
  }
  return null;
}
