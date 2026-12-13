// GET /api/img-proxy?url=…  (admins only)
// Lets the Instagram post maker draw news-site photos onto its canvas
// (browsers block reading pixels of images from other sites).
import { isAdminRequest, json } from '../lib/common.mjs';

const MAX_BYTES = 8 * 1024 * 1024;
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?|\[?f[cd]|\[?fe80)/i;

export default async (req) => {
  if (!(await isAdminRequest(req))) return json(403, { error: 'Admins only' });
  let target;
  try { target = new URL(new URL(req.url).searchParams.get('url') || ''); } catch { return json(400, { error: 'Bad url' }); }
  if (!/^https?:$/.test(target.protocol) || PRIVATE.test(target.hostname) || /^\d+$/.test(target.hostname)) return json(400, { error: 'URL not allowed' });

  const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GlobalPulseBot/1.0)', Accept: 'image/*' } });
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) return json(502, { error: `Could not fetch image (${r.status})` });
  const len = +(r.headers.get('content-length') || 0);
  if (len > MAX_BYTES) return json(413, { error: 'Image too large' });
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return json(413, { error: 'Image too large' });
  return new Response(buf, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' } });
};

export const config = { path: '/api/img-proxy' };
