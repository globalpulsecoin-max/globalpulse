// Text for the Instagram carousel: headline, summary (slide 1), brief (slide 2), 4 key highlights, location, caption.
// With ANTHROPIC_API_KEY set, Claude writes them from the story (sharper highlights). Without it, they are
// taken from the story text with simple rules — no invented facts either way.
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const words = s => s.split(/\s+/).filter(Boolean);
function clip(text, maxChars) {                       // cut at a sentence end if possible, else a word end
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const dot = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (dot > maxChars * 0.5) return cut.slice(0, dot + 1);
  return cut.replace(/[\s,;:–—-]*\S*$/, '') + '…';
}
const sentences = t => (t.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || []).map(s => s.trim()).filter(s => words(s).length >= 4);

// Places we look for (title first, then text). First match wins.
const PLACES = ['Bengaluru', 'Bangalore', 'Mysuru', 'Mangaluru', 'Hubballi', 'Mumbai', 'Delhi', 'New Delhi', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Ahmedabad', 'Jaipur', 'Lucknow', 'Kochi', 'Thiruvananthapuram', 'Goa', 'Chandigarh', 'Bhopal', 'Patna', 'Guwahati', 'Srinagar', 'Noida', 'Gurugram',
  'Karnataka', 'Kerala', 'Tamil Nadu', 'Maharashtra', 'Gujarat', 'Rajasthan', 'Uttar Pradesh', 'Bihar', 'West Bengal', 'Telangana', 'Andhra Pradesh', 'Odisha', 'Punjab', 'Haryana', 'Assam', 'Madhya Pradesh', 'Jammu and Kashmir', 'Manipur',
  'India', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal', 'China', 'Japan', 'South Korea', 'North Korea', 'Taiwan', 'Russia', 'Ukraine', 'Israel', 'Gaza', 'Iran', 'Iraq', 'Saudi Arabia', 'UAE', 'Dubai', 'Qatar', 'Turkey', 'Afghanistan',
  'United States', 'US', 'USA', 'Washington', 'New York', 'California', 'Canada', 'Mexico', 'Brazil', 'Argentina', 'UK', 'Britain', 'England', 'London', 'Scotland', 'France', 'Paris', 'Germany', 'Berlin', 'Italy', 'Spain', 'Netherlands', 'Australia', 'New Zealand', 'South Africa', 'Nigeria', 'Kenya', 'Egypt', 'Singapore', 'Indonesia', 'Malaysia', 'Thailand', 'Vietnam', 'Philippines', 'Europe', 'Africa'];
const NICE = { Bangalore: 'Bengaluru', US: 'United States', USA: 'United States', Britain: 'United Kingdom', UK: 'United Kingdom', 'New Delhi': 'New Delhi' };
export function findLocation(title, text, categorySlug) {
  for (const src of [title, text]) {
    let best = null;
    for (const p of PLACES) {
      const m = new RegExp(`\\b${p.replace(/ /g, '\\s+')}\\b`).exec(src || '');
      if (m && (!best || m.index < best.i)) best = { p, i: m.index };
    }
    if (best) return NICE[best.p] || best.p;
  }
  return categorySlug === 'india' ? 'India' : 'Global';
}

// Short highlight phrases from the story text (no AI): one per sentence, shortened at a natural break
const DANGLING = /\s+(?:a|an|the|of|to|in|on|at|for|and|or|up|by|with|from|as|is|are|was|were|be|that|this|its|their)$/i;
function trimEnd(t) { let p; do { p = t; t = t.replace(DANGLING, '').replace(/[,;:–—-]+$/, '').trim(); } while (t !== p); return t; }
function shorten(sentence) {
  let t = sentence.replace(/[.!?]+$/, '').replace(/,?\s*(?:officials|police|sources|experts|reports|analysts|he|she|they) (?:said|say|told [^,]+)$/i, '')
    .replace(/,?\s*according to [^,]+$/i, '').replace(/^(?:the|a|an)\s+/i, '').trim();
  const noAside = t.replace(/,\s[^,]{3,70},\s/, ' ');                 // drop ", one of the …, " side remarks
  if (noAside !== t && words(noAside).length >= 4) t = noAside;
  if (words(t).length <= 10) return { t, cut: false };
  for (const re of [/,(?!\d)/, /\s(?:and|while|but|as|after|amid|which|who|including)\s/i]) {
    const m = re.exec(t); if (!m) continue;
    const head = trimEnd(t.slice(0, m.index)), k = words(head).length;
    if (k >= 4 && k <= 10) return { t: head, cut: false };
  }
  return { t: trimEnd(words(t).slice(0, 9).join(' ')) + '…', cut: true };
}
function ruleHighlights(a, location, text) {
  const titleKey = words(a.title.toLowerCase()).slice(0, 5).join(' ');
  const cands = sentences(text).map(shorten).filter(x => words(x.t).length >= 3 && x.t.toLowerCase().slice(0, 30) !== titleKey.slice(0, 30));
  const seen = new Set(), picked = [];
  for (const x of [...cands.filter(c => !c.cut), ...cands.filter(c => c.cut)]) {
    const key = words(x.t.toLowerCase()).slice(0, 3).join(' ');
    if (seen.has(key)) continue; seen.add(key); picked.push(x);
    if (picked.length === 3) break;
  }
  picked.sort((p, q) => cands.indexOf(p) - cands.indexOf(q));          // keep story order
  const out = picked.map(x => x.t[0].toUpperCase() + x.t.slice(1));
  if (out.length < 3) {                                                  // short story: use the parts of its sentences too
    for (const sen of sentences(text)) for (const part of sen.replace(/[.!?]+$/, '').split(/,(?!\d)|\s(?:after|while|and|but|as|amid|following|despite)\s/i)) {
      let t = trimEnd(part.replace(/^(?:the|a|an)\s+/i, '').trim()); const n = words(t).length;
      if (n < 3) continue; if (n > 10) t = trimEnd(words(t).slice(0, 9).join(' ')) + '…';
      t = t[0].toUpperCase() + t.slice(1);
      if (out.length < 3 && !out.some(o => o.slice(0, 18).toLowerCase() === t.slice(0, 18).toLowerCase())) out.push(t);
    }
  }
  out.push(location !== 'Global' ? `Location: ${location}` : `Source: ${a.source_name || 'GlobalPulse'}`);
  if (out.length < 4 && a.source_name && !out.some(o => o.startsWith('Source'))) out.push(`Source: ${a.source_name}`);
  if (out.length < 4) out.push(`Category: ${a.category?.name || 'News'}`);
  while (out.length < 4) out.push('Read the full story · link in bio');
  return out.slice(0, 4);
}

// Headline for the image: long titles are cut at a natural break (the caption keeps the full title)
function headlineOf(title) {
  const t = strip(title);
  if (words(t).length <= 11) return t;
  const m = /,(?!\d)|:|\s[–—|-]\s|;/.exec(t);
  if (m && words(t.slice(0, m.index)).length >= 5) return trimEnd(t.slice(0, m.index));
  return t;
}

// One sentence for the Brief slide, max ~24 words (cut at a natural break)
function briefOf(sen) {
  const t = sen.trim();
  if (words(t).length <= 24) return t;
  const m = /,(?!\d)|\s(?:after|while|but|amid|following|which|who)\s/i.exec(t);
  if (m && words(t.slice(0, m.index)).length >= 8) return trimEnd(t.slice(0, m.index)) + '.';
  return trimEnd(words(t).slice(0, 22).join(' ')) + '…';
}

let anthropic;
async function claudeContent(a, text) {
  if (anthropic === undefined) {
    anthropic = null;
    if (process.env.ANTHROPIC_API_KEY) { const { default: Anthropic } = await import('@anthropic-ai/sdk'); anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }); }
  }
  if (!anthropic) return null;
  const prompt = `You prepare Instagram carousel text for GlobalPulse, an Indian news page. Use ONLY facts in the story below — never invent names, numbers or places.

Title: ${a.title}
Category: ${a.category?.name || ''}
Story: ${text.slice(0, 3500)}

Return JSON only:
{"headline": "punchy headline, max 9 words",
 "summary": "2 sentences, 30-45 words, the key facts",
 "brief": "1 sentence, 15-22 words",
 "highlights": ["4 short points, 2-5 words each, each a different fact"],
 "location": "main city/state/country of the story, or 'Global'"}`;
  const msg = await anthropic.messages.create({ model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 600, messages: [{ role: 'user', content: prompt }] });
  const j = JSON.parse((msg.content.find(c => c.type === 'text')?.text || '').match(/\{[\s\S]*\}/)?.[0] || 'null');
  if (!j?.headline || !Array.isArray(j.highlights) || j.highlights.length < 3) return null;
  return { headline: strip(j.headline), summary: strip(j.summary), brief: strip(j.brief), highlights: j.highlights.slice(0, 4).map(strip), location: strip(j.location) || 'Global' };
}

// a: article row { title, excerpt, content, source_name, category:{name,slug} }
export async function buildContent(a) {
  const text = strip(`${a.excerpt || ''} ${a.content || ''}`) || a.title;
  let c = null;
  try { c = await claudeContent(a, text); } catch (e) { console.warn('  (Claude text skipped:', String(e.message).slice(0, 80) + ')'); }
  if (!c) {
    const location = findLocation(a.title, text, a.category?.slug);
    const ex = strip(a.excerpt) || text;
    c = { headline: headlineOf(a.title), summary: clip(ex, 260), brief: briefOf(sentences(ex)[0] || ex), highlights: ruleHighlights(a, location, text), location };
  }
  c.badge = `${(a.category?.name || 'Top').toUpperCase()} NEWS`;
  return c;
}

// Caption in the @globalpulse.in_ house format
export function buildCaption(a, c) {
  const cat = (a.category?.name || 'news').replace(/\W/g, '').toLowerCase();
  const tags = ['#globalpulse', a.is_breaking ? '#breakingnews' : `#${cat}news`, '#worldnews', '#dailyupdates', '#trendingnews', '#india', '#viralnews', `#${cat}`];
  if (/bengaluru|bangalore|karnataka/i.test(`${a.title} ${c.location}`)) tags.push('#bengaluru', '#karnataka');
  return [
    a.is_breaking ? '🚨 BREAKING NEWS' : `📰 ${c.badge}`,
    '',
    (a.title || c.headline).toUpperCase(),
    '',
    `📍 Location: ${c.location}`,
    `📝 Quick Summary: ${c.summary}`,
    '',
    '💬 What do you think about this update?',
    '',
    `🔗 Full story: link in bio · globalpulse.co.in${a.source_name ? `\nSource: ${a.source_name}` : ''}${c.photoIsAI && process.env.IG_AI_NOTE !== '0' ? '\n🖼️ Image: AI illustration' : ''}`,
    '',
    [...new Set(tags)].join(' '),
  ].join('\n').slice(0, 2200);
}
