// Posts a carousel made in Admin → Instagram ("Post to Instagram" button).
// The admin page uploads the slides to Supabase storage and starts the "Post to Instagram (from admin)"
// workflow; this runs there because Instagram can take longer to fetch images than a website request may wait.
// Env: IMAGE_URLS (JSON array), CAPTION, ARTICLE_ID, REQUEST_ID. The result is written to
// app_settings 'ig_req_<REQUEST_ID>' = {"ok":true,"permalink":…} or {"ok":false,"error":…} for the admin page.
import { createClient } from '@supabase/supabase-js';
import { getToken, publishCarousel } from './lib/instagram-api.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IMAGE_URLS = '[]', CAPTION = '', ARTICLE_ID = '', REQUEST_ID = '' } = process.env;
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const report = async res => {
  if (REQUEST_ID) await db.from('app_settings').upsert({ key: `ig_req_${REQUEST_ID.replace(/\W/g, '')}`, value: JSON.stringify({ ...res, at: new Date().toISOString() }), updated_at: new Date().toISOString() });
  console.log(res.ok ? `✓ Posted ${res.permalink || ''}` : `✗ ${res.error}`);
  process.exit(0);
};

let urls = [];
try { urls = JSON.parse(IMAGE_URLS); } catch {}
const own = `${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/covers/`;
if (!Array.isArray(urls) || urls.length < 1 || urls.length > 10 || urls.some(u => !String(u).startsWith(own))) await report({ ok: false, error: 'Images must be uploaded to GlobalPulse storage first' });
if (!CAPTION.trim()) await report({ ok: false, error: 'Caption is empty' });

const transient = e => /unknown error|unexpected error|try again|temporar|timeout|took too long|is_transient|process an image/i.test(String(e?.message || e));
const token = await getToken();
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    const res = urls.length === 1
      ? await (await import('./lib/instagram-api.mjs')).publishImage({ token, imageUrl: urls[0], caption: CAPTION, maxWaitMs: 180000 })
      : await publishCarousel({ token, imageUrls: urls, caption: CAPTION, maxWaitMs: 180000 });
    if (ARTICLE_ID) await db.from('articles').update({ ig_posted_at: new Date().toISOString() }).eq('id', Number(ARTICLE_ID));
    await report({ ok: true, permalink: res.permalink || '' });
  } catch (e) {
    console.warn(`attempt ${attempt}: ${e.message}`);
    if (attempt === 3 || !transient(e)) await report({ ok: false, error: String(e.message).slice(0, 300) });
    await new Promise(r => setTimeout(r, 20000));
  }
}
