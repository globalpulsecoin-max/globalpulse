// Shared helpers for Netlify functions
export const SITE_URL = (process.env.SITE_URL || 'https://globalpulse.co.in').replace(/\/$/, '');
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_ANON_KEY || '';

const headers = () => ({ apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' });

export async function sbGet(path) {
  if (!SB_URL || !SB_KEY) throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY are not set in Netlify environment variables');
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: headers() });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

export async function sbRpc(fn, body) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Supabase rpc ${r.status}`);
}

export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function headHTML({ title, description, url, image, type = 'website', extra = '' }) {
  const d = esc(String(description).slice(0, 300));
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${d}">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="GlobalPulse">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${d}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(image)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="robots" content="max-image-preview:large">
  ${extra}
  <link rel="icon" href="/assets/img/favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/style.css">
  <!-- Google AdSense -->
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5249043985200486" crossorigin="anonymous"></script>
</head>`;
}

// ── server-side (service key) access, for functions that must write private tables ──
const SB_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export async function sbService(path, { method = 'GET', body, prefer } = {}) {
  if (!SB_URL || !SB_SERVICE) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set in Netlify environment variables');
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

// Is the caller (Authorization: Bearer <reader token>) a GlobalPulse admin?
export async function isAdminRequest(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || !SB_URL) return false;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${token}` } });
  if (!u.ok) return false;
  const user = await u.json();
  const a = await fetch(`${SB_URL}/rest/v1/admins?user_id=eq.${user.id}&select=user_id`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${token}` } });
  return a.ok && (await a.json()).length > 0;
}

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Simple standalone message page (confirm / unsubscribe results)
export function messagePage(title, text) {
  return new Response(`${headHTML({ title: `${title} — GlobalPulse`, description: text, url: SITE_URL, image: `${SITE_URL}/assets/img/og-default.jpg` })}
<body><main class="wrap"><article class="prose" style="padding:40px 0;text-align:center"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a class="btn" href="/">Go to GlobalPulse</a></p></article></main>
<script type="module">import { mountChrome } from '/assets/js/ui.js'; mountChrome();</script></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
