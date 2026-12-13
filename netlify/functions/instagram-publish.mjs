// POST /api/instagram-publish  { image_url, caption, article_id }   (admins only)
// The "Post to Instagram" button in Admin → Instagram. The image is made in the browser,
// uploaded to your Supabase storage, then published here.
import { isAdminRequest, sbService, json } from '../lib/common.mjs';
import { getToken, publishImage } from '../../scripts/lib/instagram-api.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!(await isAdminRequest(req))) return json(403, { error: 'Admins only' });
  const { image_url = '', caption = '', article_id } = await req.json().catch(() => ({}));
  const ownStorage = `${(process.env.SUPABASE_URL || '').replace(/\/$/, '')}/storage/v1/object/public/covers/`;
  if (!image_url.startsWith(ownStorage)) return json(400, { error: 'Image must be uploaded to GlobalPulse storage first' });
  if (!caption.trim()) return json(400, { error: 'Caption is empty' });
  try {
    const token = await getToken();
    const res = await publishImage({ token, imageUrl: image_url, caption, maxWaitMs: 7000 });
    if (article_id) await sbService(`articles?id=eq.${Number(article_id)}`, { method: 'PATCH', body: { ig_posted_at: new Date().toISOString() } });
    return json(200, { ok: true, permalink: res.permalink });
  } catch (e) {
    console.error(e);
    return json(502, { error: String(e.message || e).slice(0, 300) });
  }
};

export const config = { path: '/api/instagram-publish' };
