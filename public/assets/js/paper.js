// Picks "today's newspaper": the top stories of a day, for the website's /newspaper page
// and for the daily Instagram newspaper post (scripts/newspaper.mjs) — both use this file.
//
// A story ranks higher when it is Breaking or Featured, about India, much read, and recent.
// Near-duplicate headlines (the same news from two sources) are dropped, and no section
// takes more than 4 places, so the page covers India, world, business, sports… together.
// The lead (No. 1) is the best-ranked story that has a photo.

const INDIA = /\b(India|Indian|Bharat|Modi|Lok Sabha|Rajya Sabha|RBI|ISRO|BCCI|IPL|Bengaluru|Bangalore|Karnataka|Mumbai|Delhi|Chennai|Kolkata|Hyderabad|Kerala|Tamil Nadu|Maharashtra|Gujarat|West Bengal|Telangana|Andhra|Odisha|Punjab|Assam|Goa|rupee|crore|lakh)\b|₹/i;
const STOP = new Set('a an the of to in on for and or with at by from as is are was were be after over into says said ahead new its it this that how why what who'.split(' '));
const words = t => new Set(String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
const names = t => new Set((String(t || '').match(/\b[A-Z][A-Za-z]{2,}\b/g) || []).map(w => w.toLowerCase()).filter(w => !STOP.has(w)));
// same news? half the key words shared, or 3+ shared words including a name (IndiGo, Modi…)
const same = (a, b) => {
  const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++;
  if (n / Math.max(1, Math.min(A.size, B.size)) >= 0.5) return true;
  const NA = names(a); let named = false; for (const w of names(b)) if (NA.has(w) && A.has(w)) named = true;
  return n >= 3 && named;
};
// a summary that only repeats the headline adds nothing
export const summaryOf = a => { const t = String(a.title || '').trim(), e = String(a.excerpt || '').trim(); return !e || e === t || e.startsWith(t) ? '' : e; };

export const PAPER_SIZE = 16;
export const isIndian = a => a.category?.slug === 'india' || INDIA.test(`${a.title} ${a.excerpt || ''}`);

export function score(a, now = Date.now()) {
  const ageH = Math.max(0, (now - new Date(a.published_at)) / 3.6e6);
  return (a.is_breaking ? 6 : 0) + (a.is_featured ? 4 : 0) + (isIndian(a) ? 3 : 0)
    + Math.log2(1 + (a.view_count || 0)) + (a.cover_image ? 1 : 0) - ageH / 8;
}

// items: articles of the day (newest first is fine) → [lead, ...rest] up to n
export function pickEdition(items, n = PAPER_SIZE, now = Date.now()) {
  const ranked = [...items].sort((x, y) => score(y, now) - score(x, now));
  const out = [], perCat = {};
  for (const a of ranked) {
    if (out.length >= n) break;
    const c = a.category?.slug || 'other';
    if ((perCat[c] || 0) >= 4) continue;
    if (out.some(b => same(a.title, b.title))) continue;
    out.push(a); perCat[c] = (perCat[c] || 0) + 1;
  }
  for (const a of ranked) {                       // fill up if the section limit left gaps
    if (out.length >= n) break;
    if (!out.includes(a) && !out.some(b => same(a.title, b.title))) out.push(a);
  }
  const li = out.findIndex(a => a.cover_image);   // lead = best story with a photo
  if (li > 0) out.unshift(out.splice(li, 1)[0]);
  return out;
}

// "Vol. I · No. 2" — No. 1 is the site's first day, 13 December 2026
export function editionNo(date = new Date()) {
  const start = Date.UTC(2026, 11, 13);
  const d = new Date(date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00Z');
  return Math.max(1, Math.round((d - start) / 864e5) + 1);
}

export const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…'; };

// ── editions (the website, Admin → Newspaper and the Instagram post all load them this way) ──
export const IST = 'Asia/Kolkata';
// One edition per day, like a printed paper: the edition dated D holds the stories from 6 AM (India time) the day
// before until 6 AM on D, and stays the same all day. Before 6 AM, yesterday's edition is still "today's".
export const EDITION_HOUR = 6;
export const todayKey = () => new Date(Date.now() - EDITION_HOUR * 36e5).toLocaleDateString('en-CA', { timeZone: IST });
export function dayWindow(key) {
  const end = new Date(`${key}T0${EDITION_HOUR}:00:00+05:30`);
  return [new Date(end.getTime() - 864e5), end];
}
export const PAPER_FIELDS = 'id,title,slug,excerpt,cover_image,source_url,source_name,published_at,view_count,is_featured,is_breaking,status,category:categories(name,slug)';

// candidates for a day: the live stories of that day
export async function dayStories(sb, key, limit = 200) {
  const [start, end] = dayWindow(key);
  const { data, error } = await sb.from('articles').select(PAPER_FIELDS)
    .in('status', ['published', 'scheduled']).gte('published_at', start.toISOString()).lte('published_at', end.toISOString())
    .order('published_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

// the saved (edited) edition if an editor saved one in Admin → Newspaper, else the automatic pick
export async function loadEdition(sb, key) {
  const { data: saved } = await sb.from('newspaper_editions').select('article_ids,updated_at,updated_by').eq('day', key).maybeSingle();
  if (saved?.article_ids?.length) {
    const { data } = await sb.from('articles').select(PAPER_FIELDS).in('id', saved.article_ids);
    const byId = new Map((data || []).map(a => [Number(a.id), a]));
    const items = saved.article_ids.map(id => byId.get(Number(id))).filter(Boolean);
    if (items.length) return { items, edited: !!saved.updated_by, frozen: true, updatedAt: saved.updated_at };
  }
  const pool = await dayStories(sb, key);
  return { items: pickEdition(pool, PAPER_SIZE, dayWindow(key)[1].getTime()), edited: false, pool };
}
