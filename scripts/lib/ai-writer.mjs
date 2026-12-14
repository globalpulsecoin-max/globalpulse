// AI writer: turns an RSS item into an original GlobalPulse story —
//   excerpt (2 sentences), 3–4 paragraphs (~10–11 lines on the page), and 4–5 key points.
// Uses Claude if ANTHROPIC_API_KEY is set, otherwise Google Gemini if GEMINI_API_KEY is set (free tier).
// With neither key it returns null and the story is published as a short summary.
//
// Facts come from the RSS text plus the paragraphs of the original news page (read only as source
// material — the story is written fresh in our own words, nothing is copied).
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const strip = s => String(s || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/\s+/g, ' ').trim();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const aiProvider = () => process.env.ANTHROPIC_API_KEY ? 'claude' : process.env.GEMINI_API_KEY ? 'gemini' : null;

// Paragraph text of the original page (source material only)
export async function pageText(url, max = 5000) {
  if (!url) return '';
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'text/html' } }).finally(() => clearTimeout(t));
    if (!r.ok) return '';
    const html = (await r.text()).slice(0, 600000);
    const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m => strip(m[1])).filter(p => p.length > 60 && !/cookie|subscribe|sign up|newsletter|all rights reserved|advertisement/i.test(p));
    return paras.join('\n').slice(0, max);
  } catch { return ''; }
}

function prompt({ title, raw, page, source, category }) {
  return `You are a senior news editor at GlobalPulse, an Indian digital news website. Write an ORIGINAL news story for Indian readers from the source material below.

Category: ${category}
Original headline: ${title}
Source: ${source}
RSS summary: ${raw.slice(0, 1500)}
Article text (source material): ${page.slice(0, 5000) || '(not available)'}

Rules:
- Use only facts found in the source material. Never invent names, numbers, dates, quotes or events. You may add one or two sentences of widely known, uncontroversial background that helps readers understand.
- Write in your own words. Do not copy sentences from the source.
- Neutral, clear, professional tone. No opinions, no clickbait.
- "excerpt": 2 sentences with the most important facts.
- "paragraphs": 3 or 4 paragraphs, 170–230 words in total (about 10–11 lines on a web page). Don't repeat the headline. No headings, no bullet points.
- "points": 4 or 5 key points, each 4–10 words, each a different fact, for quick understanding.
If the source material is too thin for 170 words, write as much as the facts honestly support.

Reply with JSON only: {"excerpt": "...", "paragraphs": ["...", "..."], "points": ["...", "..."]}`;
}

let claude, geminiModel;
async function askClaude(text) {
  if (!claude) { const { default: Anthropic } = await import('@anthropic-ai/sdk'); claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }); }
  // Structured output via a forced tool call — always valid data, no JSON quoting problems
  const msg = await claude.messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 2500,
    tools: [{
      name: 'save_story', description: 'Save the finished GlobalPulse news story.',
      input_schema: { type: 'object', required: ['excerpt', 'paragraphs', 'points'], properties: {
        excerpt: { type: 'string', description: '2 sentences with the most important facts' },
        paragraphs: { type: 'array', items: { type: 'string' }, description: '3 or 4 paragraphs, 170-230 words in total' },
        points: { type: 'array', items: { type: 'string' }, description: '4 or 5 key points, 4-10 words each' },
      } },
    }],
    tool_choice: { type: 'tool', name: 'save_story' },
    messages: [{ role: 'user', content: text.replace(/Reply with JSON only:[^\n]*$/, 'Save the story with the save_story tool.') }],
  });
  const use = msg.content.find(c => c.type === 'tool_use');
  if (use?.input) return JSON.stringify(use.input);
  return msg.content.find(c => c.type === 'text')?.text || '';
}
async function pickGeminiModel(key) {
  if (process.env.GEMINI_MODEL) return process.env.GEMINI_MODEL;
  // Model names change often — ask Google which Flash-Lite model is available (it has the biggest free quota)
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(key)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gemini: ${j.error?.message || r.status}`);
  const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const stable = n => !/preview|exp|tts|image|live|audio|thinking/i.test(n);
  const pick = ok.filter(n => /flash-lite/.test(n) && stable(n)).sort((a, b) => ver(b) - ver(a))[0]
    || ok.filter(n => /flash/.test(n) && stable(n)).sort((a, b) => ver(b) - ver(a))[0];
  if (!pick) throw new Error('Gemini: no Flash model available for this key');
  return pick;
}
let lastGemini = 0;
async function askGemini(text) {
  const key = process.env.GEMINI_API_KEY;
  geminiModel ||= await pickGeminiModel(key);
  const wait = 6500 - (Date.now() - lastGemini);            // free tier: ~10 requests a minute
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastGemini = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { temperature: 0.4, responseMimeType: 'application/json' } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gemini (${geminiModel}): ${j.error?.message || r.status}`);
  return j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
}

// → { excerpt, content (HTML: paragraphs + Key points list), points } or null
export async function writeStory({ title, raw = '', url, source = '', category = '' }) {
  const provider = aiProvider();
  if (!provider) return null;
  const page = await pageText(url);
  if ((raw + page).length < 80) return null;                 // nothing to write from
  const text = prompt({ title, raw, page, source, category });
  const ask = t => provider === 'claude' ? askClaude(t) : askGemini(t);
  const asList = v => Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : (x?.text || x?.paragraph || x?.point || ''))
    : typeof v === 'string' ? v.split(/\n\s*\n|\n/) : [];
  const parse = out => {
    const s = String(out || '').replace(/```(?:json)?/gi, '');
    let j = null;
    try { j = JSON.parse(s.match(/\{[\s\S]*\}/)?.[0] || 'null'); } catch { j = null; }
    if (j && typeof j === 'object' && !Array.isArray(j)) j = j.story || j.article || j.result || j;
    const paras = asList(j?.paragraphs ?? j?.body ?? j?.content ?? j?.story ?? j?.text).map(strip).filter(p => p.length > 20);
    const points = asList(j?.points ?? j?.key_points ?? j?.keyPoints ?? j?.highlights).map(strip).filter(Boolean).slice(0, 5);
    return { j: j || {}, paras, points };
  };
  let out = await ask(text);
  let { j, paras, points } = parse(out);
  if (!paras.length) {                                        // one retry with a stricter reminder
    out = await ask(text + '\n\nIMPORTANT: reply with ONE valid JSON object only, no other text. "paragraphs" must be an array of strings.');
    ({ j, paras, points } = parse(out));
  }
  if (!paras.length) throw new Error('AI returned no story: ' + String(out || '(empty reply)').replace(/\s+/g, ' ').slice(0, 140));
  const content = paras.map(p => `<p>${esc(p)}</p>`).join('\n') + (points.length ? `\n<h3>Key points</h3>\n<ul>${points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '');
  return { excerpt: strip(j.excerpt || paras[0]).slice(0, 500), content, points, provider };
}
