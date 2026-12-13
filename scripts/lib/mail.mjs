// Send one email through Brevo (free plan: 300 emails/day). Used by the newsletter
// job and the subscribe function. Needs BREVO_API_KEY and NEWSLETTER_FROM.
export async function sendEmail({ to, subject, html, unsubscribeUrl }) {
  const key = process.env.BREVO_API_KEY;
  const from = process.env.NEWSLETTER_FROM;            // e.g. news@globalpulse.co.in (verified in Brevo)
  if (!key || !from) throw new Error('BREVO_API_KEY / NEWSLETTER_FROM not set');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'GlobalPulse', email: from },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      ...(unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    }),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export const escHtml = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Shared email frame (table layout so it works in Gmail/Outlook)
export function emailFrame({ siteUrl, title, body, footer = '' }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escHtml(title)}</title></head>
<body style="margin:0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="background:#0b1f3a;padding:18px 24px;border-bottom:3px solid #007bff"><a href="${siteUrl}"><img src="${siteUrl}/assets/img/logo-light.png" alt="GlobalPulse" height="34" style="display:block;height:34px;border:0"></a></td></tr>
<tr><td style="padding:24px">${body}</td></tr>
<tr><td style="padding:16px 24px;background:#f8fafc;color:#64748b;font-size:12px;line-height:1.6">${footer}GlobalPulse · <a href="${siteUrl}" style="color:#64748b">globalpulse.co.in</a></td></tr>
</table></td></tr></table></body></html>`;
}
