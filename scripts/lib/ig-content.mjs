// Text for the Instagram carousel (server side). Uses the shared rules in public/assets/js/ig-text.js;
// with ANTHROPIC_API_KEY set and no stored key points, Claude writes sharper highlights.
import { ruleContent, storedPoints, buildCaption } from '../../public/assets/js/ig-text.js';
export { buildCaption };
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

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
  if (storedPoints(a.content).length >= 3) return ruleContent(a);   // article already has AI-written key points
  let c = null;
  try { c = await claudeContent(a, text); } catch (e) { console.warn('  (Claude text skipped:', String(e.message).slice(0, 80) + ')'); }
  const rule = ruleContent(a);
  if (!c) return rule;
  return { ...c, badge: rule.badge };
}

