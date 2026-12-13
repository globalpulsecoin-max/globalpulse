// Daily newsletter: emails the top stories of the last 24 hours to confirmed subscribers.
// Runs every morning from .github/workflows/newsletter.yml
import { createClient } from '@supabase/supabase-js';
import { sendEmail, emailFrame, escHtml } from './lib/mail.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL = 'https://globalpulse.co.in', DAILY_LIMIT = '290', DRY_RUN = '' } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const site = SITE_URL.replace(/\/$/, '');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// 1) pick stories: most-read of the last 24h, topped up with the newest
const since = new Date(Date.now() - 864e5).toISOString();
const sel = 'id,title,slug,excerpt,cover_image,published_at,view_count,category:categories(name,color)';
const live = q => q.in('status', ['published', 'scheduled']).lte('published_at', new Date().toISOString());
const { data: top } = await live(db.from('articles').select(sel)).gte('published_at', since).order('view_count', { ascending: false }).limit(8);
let stories = top || [];
if (stories.length < 8) {
  const { data: more } = await live(db.from('articles').select(sel)).order('published_at', { ascending: false }).limit(16);
  for (const a of more || []) if (stories.length < 8 && !stories.some(s => s.id === a.id)) stories.push(a);
}
if (!stories.length) { console.log('No stories — nothing to send.'); process.exit(0); }

// 2) build the email
const date = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const link = a => `${site}/article/${encodeURIComponent(a.slug)}?utm_source=newsletter`;
const chip = c => c ? `<span style="display:inline-block;background:${escHtml(c.color || '#007bff')};color:#fff;font-size:11px;font-weight:bold;text-transform:uppercase;padding:2px 7px;border-radius:3px">${escHtml(c.name)}</span>` : '';
const [lead, ...rest] = stories;
const body = `
  <p style="font-size:13px;color:#64748b;margin:0 0 6px">${escHtml(date)}</p>
  <h1 style="font-family:Georgia,serif;font-size:26px;margin:0 0 18px">Today's top stories</h1>
  ${lead.cover_image ? `<a href="${link(lead)}"><img src="${escHtml(lead.cover_image)}" alt="" width="552" style="width:100%;max-width:552px;border-radius:8px;display:block;margin-bottom:12px"></a>` : ''}
  ${chip(lead.category)}
  <h2 style="font-family:Georgia,serif;font-size:22px;margin:8px 0"><a href="${link(lead)}" style="color:#0f172a;text-decoration:none">${escHtml(lead.title)}</a></h2>
  <p style="font-size:15px;line-height:1.6;color:#334155;margin:0 0 22px">${escHtml(lead.excerpt || '')}</p>
  ${rest.map(a => `<div style="border-top:1px solid #e2e8f0;padding:16px 0">${chip(a.category)}
    <h3 style="font-family:Georgia,serif;font-size:18px;margin:6px 0"><a href="${link(a)}" style="color:#0f172a;text-decoration:none">${escHtml(a.title)}</a></h3>
    <p style="font-size:14px;line-height:1.55;color:#475569;margin:0">${escHtml((a.excerpt || '').slice(0, 180))}${(a.excerpt || '').length > 180 ? '…' : ''}</p></div>`).join('')}
  <p style="margin:22px 0 0"><a href="${site}/?utm_source=newsletter" style="background:#007bff;color:#fff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">More news on GlobalPulse</a></p>`;
const subject = `GlobalPulse: ${lead.title}`.slice(0, 120);

// 3) send (skip anyone already sent today, so a re-run doesn't double-send)
const today = new Date(); today.setUTCHours(0, 0, 0, 0);
const { data: subs, error } = await db.from('subscribers').select('id,email,token,last_sent_at').eq('confirmed', true)
  .or(`last_sent_at.is.null,last_sent_at.lt.${today.toISOString()}`).order('id').limit(parseInt(DAILY_LIMIT));
if (error) { console.error(error.message); process.exit(1); }
console.log(`Sending "${subject}" to ${subs.length} subscriber(s)…`);

let sent = 0, failed = 0;
for (const s of subs) {
  const unsub = `${site}/api/newsletter/unsubscribe?token=${s.token}`;
  const html = emailFrame({ siteUrl: site, title: subject, body,
    footer: `You're getting this because you subscribed on globalpulse.co.in. <a href="${unsub}" style="color:#64748b">Unsubscribe</a><br>` });
  try {
    if (DRY_RUN) { console.log('[dry-run]', s.email); sent++; continue; }
    await sendEmail({ to: s.email, subject, html, unsubscribeUrl: unsub });
    await db.from('subscribers').update({ last_sent_at: new Date().toISOString() }).eq('id', s.id);
    sent++;
    await new Promise(r => setTimeout(r, 150));
  } catch (e) {
    failed++; console.warn(`✗ ${s.email}: ${String(e.message).slice(0, 150)}`);
    if (/40[13]|unauthori|limit/i.test(e.message)) { console.error('Stopping: Brevo key or daily limit problem.'); break; }
  }
}
console.log(`Done — sent ${sent}, failed ${failed}.`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
