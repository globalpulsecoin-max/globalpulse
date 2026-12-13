// Newsletter endpoints:
//   POST /api/subscribe            { email }  → saves (unconfirmed) + sends a confirm email
//   GET  /api/newsletter/confirm?token=…     → marks subscribed
//   GET|POST /api/newsletter/unsubscribe?token=… → removes the address
import { sbService, json, messagePage, SITE_URL } from '../lib/common.mjs';
import { sendEmail, emailFrame } from '../../scripts/lib/mail.mjs';

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const TOKEN_RE = /^[0-9a-f-]{36}$/i;

export default async (req) => {
  const u = new URL(req.url);
  const path = u.pathname;
  try {
    if (path === '/api/subscribe') {
      if (req.method !== 'POST') return json(405, { error: 'Use POST' });
      const { email = '', company = '' } = await req.json().catch(() => ({}));
      if (company) return json(200, { ok: true });                       // hidden "honeypot" field filled = bot
      const addr = String(email).trim().toLowerCase();
      if (addr.length > 200 || !EMAIL_RE.test(addr)) return json(400, { error: 'Please enter a valid email address.' });

      const found = await sbService(`subscribers?email=eq.${encodeURIComponent(addr)}&select=token,confirmed,created_at`);
      let row = found[0];
      if (row?.confirmed) return json(200, { ok: true, message: "You're already subscribed — see you in your inbox!" });
      if (row && Date.now() - new Date(row.created_at) < 10 * 60e3) return json(200, { ok: true, message: 'We already sent you a confirmation email — please check your inbox (and spam folder).' });
      if (row) row = (await sbService(`subscribers?email=eq.${encodeURIComponent(addr)}`, { method: 'PATCH', body: { created_at: new Date().toISOString() }, prefer: 'return=representation' }))[0];
      else row = (await sbService('subscribers', { method: 'POST', body: { email: addr }, prefer: 'return=representation' }))[0];

      const confirmUrl = `${SITE_URL}/api/newsletter/confirm?token=${row.token}`;
      await sendEmail({
        to: addr,
        subject: 'Confirm your GlobalPulse newsletter',
        html: emailFrame({
          siteUrl: SITE_URL, title: 'Confirm your subscription',
          body: `<h1 style="font-family:Georgia,serif;font-size:24px;margin:0 0 12px">One click to confirm</h1>
                 <p style="font-size:15px;line-height:1.6;margin:0 0 20px">Tap the button to get the day's top stories from GlobalPulse every morning.</p>
                 <p style="margin:0 0 20px"><a href="${confirmUrl}" style="background:#007bff;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Yes, subscribe me</a></p>
                 <p style="font-size:13px;color:#64748b;margin:0">Didn't ask for this? Just ignore this email — you won't be subscribed.</p>`,
        }),
      });
      return json(200, { ok: true, message: 'Almost there — check your email and tap the confirm button.' });
    }

    const token = u.searchParams.get('token') || '';
    if (!TOKEN_RE.test(token)) return messagePage('Link not valid', 'This link is incomplete or has expired.');

    if (path === '/api/newsletter/confirm') {
      const rows = await sbService(`subscribers?token=eq.${token}`, { method: 'PATCH', body: { confirmed: true, confirmed_at: new Date().toISOString() }, prefer: 'return=representation' });
      return rows.length
        ? messagePage("You're subscribed!", "You'll get GlobalPulse's top stories by email every morning. You can unsubscribe any time from the link in each email.")
        : messagePage('Link not valid', 'This link has expired. Please subscribe again from the website.');
    }
    if (path === '/api/newsletter/unsubscribe') {
      await sbService(`subscribers?token=eq.${token}`, { method: 'DELETE' });
      if (req.method === 'POST') return new Response('', { status: 200 });   // one-click unsubscribe from Gmail etc.
      return messagePage("You've been unsubscribed", "You won't get any more newsletter emails from GlobalPulse.");
    }
    return json(404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    return path === '/api/subscribe' ? json(500, { error: 'Something went wrong — please try again later.' }) : messagePage('Something went wrong', 'Please try the link again in a few minutes.');
  }
};

export const config = { path: ['/api/subscribe', '/api/newsletter/confirm', '/api/newsletter/unsubscribe'] };
