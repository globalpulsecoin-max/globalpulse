// Posts new GlobalPulse stories to Telegram and/or a Facebook Page.
// Runs right after auto-publish every hour. Each story is posted once (articles.social_posted_at).
// Only stories published in the last few hours are posted, so old ones never flood your channel.
//
// Telegram:  TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID  (e.g. @globalpulse_news)
// Facebook:  FB_PAGE_ID + FB_PAGE_TOKEN             (a long-lived Page access token)
import { createClient } from '@supabase/supabase-js';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL = 'https://globalpulse.co.in',
  TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, FB_PAGE_ID, FB_PAGE_TOKEN,
  SOCIAL_MAX = '4',            // max stories posted per run (hourly → up to ~4 posts an hour)
  SOCIAL_WINDOW_HOURS = '6',   // only stories newer than this
  SOCIAL_ONLY_FEATURED = '',   // "1" = only Featured/Breaking stories
  DRY_RUN = '',
} = process.env;

const tg = TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID;
const fb = FB_PAGE_ID && FB_PAGE_TOKEN;
if (!tg && !fb) { console.log('No Telegram or Facebook settings — skipping social posting.'); process.exit(0); }
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const site = SITE_URL.replace(/\/$/, '');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const esc = (s = '') => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = new Date().toISOString();
const since = new Date(Date.now() - parseFloat(SOCIAL_WINDOW_HOURS) * 3.6e6).toISOString();

let q = db.from('articles').select('id,title,slug,excerpt,cover_image,is_breaking,category:categories(name)')
  .in('status', ['published', 'scheduled']).is('social_posted_at', null).gte('published_at', since).lte('published_at', now)
  .order('published_at', { ascending: true }).limit(parseInt(SOCIAL_MAX));
if (SOCIAL_ONLY_FEATURED) q = q.or('is_featured.eq.true,is_breaking.eq.true');
const { data: items, error } = await q;
if (error) { console.error(error.message); process.exit(1); }
console.log(`${items.length} new stor${items.length === 1 ? 'y' : 'ies'} to post (Telegram: ${tg ? 'on' : 'off'}, Facebook: ${fb ? 'on' : 'off'})`);

async function telegram(a, link) {
  const tags = a.category ? ` #${a.category.name.replace(/\W/g, '')}` : '';
  const text = `${a.is_breaking ? '🔴 <b>BREAKING</b>\n' : ''}<b>${esc(a.title)}</b>\n\n${esc((a.excerpt || '').slice(0, 600))}\n\n<a href="${link}">Read on GlobalPulse →</a>${tags}`;
  const api = m => `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${m}`;
  const send = async (method, body) => {
    const r = await fetch(api(method), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  };
  if (a.cover_image && text.length <= 1024) {
    try { return await send('sendPhoto', { chat_id: TELEGRAM_CHAT_ID, photo: a.cover_image, caption: text, parse_mode: 'HTML' }); }
    catch (e) { console.warn(`  photo failed (${e.message.slice(0, 80)}), sending as text`); }
  }
  await send('sendMessage', { chat_id: TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', link_preview_options: { url: link, prefer_large_media: true } });
}

async function facebook(a, link) {
  const body = new URLSearchParams({ message: `${a.is_breaking ? 'BREAKING: ' : ''}${a.title}\n\n${(a.excerpt || '').slice(0, 400)}`, link, access_token: FB_PAGE_TOKEN });
  const r = await fetch(`https://graph.facebook.com/${encodeURIComponent(FB_PAGE_ID)}/feed`, { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Facebook: ${j.error?.message || r.status}`);
}

let posted = 0;
for (const a of items) {
  const link = `${site}/article/${encodeURIComponent(a.slug)}`;
  const errs = [];
  if (DRY_RUN) { console.log('[dry-run]', a.title); continue; }
  if (tg) { try { await telegram(a, link); } catch (e) { errs.push(e.message); } }
  if (fb) { try { await facebook(a, link); } catch (e) { errs.push(e.message); } }
  const anyOk = errs.length < (tg ? 1 : 0) + (fb ? 1 : 0);
  if (anyOk) { await db.from('articles').update({ social_posted_at: new Date().toISOString() }).eq('id', a.id); posted++; console.log(`✓ ${a.title.slice(0, 80)}`); }
  errs.forEach(m => console.warn(`  ✗ ${m.slice(0, 160)}`));
  if (errs.some(m => /401|403|invalid|expired|Unauthorized|chat not found/i.test(m)) && !anyOk) { console.error('Stopping: check the bot/page token and channel settings.'); break; }
  await sleep(3500); // stay well under Telegram/Facebook rate limits
}
console.log(`Done — posted ${posted} of ${items.length}.`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
