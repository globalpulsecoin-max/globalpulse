// POST /api/instagram-publish   (admins only) — the "Post to Instagram" button in Admin → Instagram.
// The two slides (Brief + In detail) are drawn in the browser and uploaded to your Supabase storage,
// then published here as one carousel post, in short steps so no call hits Netlify's time limit:
//   { step: 'queue',   image_urls, caption, article_id, request_id } → starts the GitHub workflow that posts
//                      (Instagram can be slower than a website request may wait) → { queued: true }
//   { step: 'status',  request_id }  → { done: false } or { done: true, ok, permalink | error }
//   { step: 'item',    image_url }   (one slide per call — the admin page calls it for each slide) → { id }
//   { step: 'items',   image_urls: [brief, detail] }                       → { children }
//   { step: 'publish', children, caption, article_id, carousel? }          → { wait: true, carousel } … then { ok, permalink }
// (Old single-image calls { image_url, caption } still work.)
import { isAdminRequest, sbService, json } from '../lib/common.mjs';
import { getToken, publishImage, igAccountId, igCreateItem, igStatus, igCreateCarousel, igPublish } from '../../scripts/lib/instagram-api.mjs';

// Instagram downloads the image while we wait; if that is slow, answer before Netlify's ~30 s limit
// (otherwise the browser gets an HTML error page) and let the admin page try again.
const SLOW = Symbol('slow');
const withTimeout = (p, ms = 22000) => Promise.race([p, new Promise(r => setTimeout(() => r(SLOW), ms))]);
const transient = e => /unknown error|unexpected error|try again|temporar|timeout|Please retry|is_transient/i.test(String(e?.message || e));

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!(await isAdminRequest(req))) return json(403, { error: 'Admins only' });
  const body = await req.json().catch(() => ({}));
  const ownStorage = `${(process.env.SUPABASE_URL || '').replace(/\/$/, '')}/storage/v1/object/public/covers/`;
  try {
    if (body.step === 'queue') {
      const urls = (body.image_urls || []).slice(0, 10);
      if (!urls.length || urls.some(u => !String(u).startsWith(ownStorage))) return json(400, { error: 'Images must be uploaded to GlobalPulse storage first' });
      if (!String(body.caption || '').trim()) return json(400, { error: 'Caption is empty' });
      const GH_TOKEN = process.env.GITHUB_TOKEN, GH_REPO = process.env.GITHUB_REPO;
      if (!GH_TOKEN || !GH_REPO) return json(500, { error: 'GITHUB_TOKEN / GITHUB_REPO not set in Netlify environment variables' });
      const r = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/instagram-post.yml/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'GlobalPulse' },
        body: JSON.stringify({ ref: process.env.GITHUB_BRANCH || 'main', inputs: {
          image_urls: JSON.stringify(urls), caption: String(body.caption).slice(0, 2200),
          article_id: String(body.article_id || ''), request_id: String(body.request_id || '').replace(/\W/g, '').slice(0, 40) } }),
      });
      if (r.status !== 204) return json(502, { error: `Could not start the Instagram post (GitHub ${r.status}: ${(await r.text()).slice(0, 200)})` });
      return json(200, { queued: true });
    }
    if (body.step === 'status') {
      const id = String(body.request_id || '').replace(/\W/g, '');
      const rows = await sbService(`app_settings?key=eq.ig_req_${id}&select=value`);
      if (!rows?.length) return json(200, { done: false });
      return json(200, { done: true, ...JSON.parse(rows[0].value) });
    }

    const token = await getToken();
    const markPosted = async () => { if (body.article_id) await sbService(`articles?id=eq.${Number(body.article_id)}`, { method: 'PATCH', body: { ig_posted_at: new Date().toISOString() } }); };

    if (body.step === 'item') {
      const u = String(body.image_url || '');
      if (!u.startsWith(ownStorage)) return json(400, { error: 'Image must be uploaded to GlobalPulse storage first' });
      const igId = await igAccountId(token);
      const id = await withTimeout(igCreateItem(token, igId, u)).catch(e => { if (transient(e)) return SLOW; throw e; });
      if (id === SLOW) return json(503, { error: 'Instagram was slow to fetch the image', retry: true });
      return json(200, { id });
    }

    if (body.step === 'items') {
      const urls = (body.image_urls || []).slice(0, 10);
      if (urls.length < 2 || urls.some(u => !String(u).startsWith(ownStorage))) return json(400, { error: 'Need 2+ images uploaded to GlobalPulse storage' });
      const igId = await igAccountId(token);
      const children = [];
      for (const u of urls) children.push(await igCreateItem(token, igId, u));
      return json(200, { children });
    }

    if (body.step === 'publish') {
      const igId = await igAccountId(token);
      if (!body.carousel) {
        if (!String(body.caption || '').trim()) return json(400, { error: 'Caption is empty' });
        for (const id of body.children || []) {
          const s = await igStatus(token, id);
          if (s === 'ERROR' || s === 'EXPIRED') return json(502, { error: `Instagram could not process an image (${s})` });
          if (s !== 'FINISHED') return json(200, { wait: true });
        }
        return json(200, { wait: true, carousel: await igCreateCarousel(token, igId, body.children, body.caption) });
      }
      const s = await igStatus(token, body.carousel);
      if (s === 'ERROR' || s === 'EXPIRED') return json(502, { error: `Instagram could not process the post (${s})` });
      if (s !== 'FINISHED') return json(200, { wait: true, carousel: body.carousel });
      const res = await igPublish(token, igId, body.carousel);
      await markPosted();
      return json(200, { ok: true, permalink: res.permalink });
    }

    // single image (older admin pages)
    const { image_url = '', caption = '' } = body;
    if (!image_url.startsWith(ownStorage)) return json(400, { error: 'Image must be uploaded to GlobalPulse storage first' });
    if (!caption.trim()) return json(400, { error: 'Caption is empty' });
    const res = await publishImage({ token, imageUrl: image_url, caption, maxWaitMs: 7000 });
    await markPosted();
    return json(200, { ok: true, permalink: res.permalink });
  } catch (e) {
    console.error(e);
    return json(502, { error: String(e.message || e).slice(0, 300), retry: transient(e) });
  }
};

export const config = { path: '/api/instagram-publish' };
