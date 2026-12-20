// Finds a real photo for an Instagram post — never a blank one. Tries, in order:
//   1. the story's own cover photo (from the RSS feed)
//   2. the main photo of the original news page (og:image / twitter:image)
//   3. an AI-generated photo (Pollinations — free; add POLLINATIONS_KEY for no watermark / faster)
// Each candidate must load, be at least 480×300 px and not be a plain/blank image. Returns null if all fail
// (the story is then skipped, not posted without a photo).
import { createCanvas, loadImage } from '@napi-rs/canvas';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

async function get(url, ms, accept) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': UA, Accept: accept } }); }
  finally { clearTimeout(t); }
}

// true if the image is basically one colour (blank, white placeholder, logo on flat background…)
function looksBlank(img) {
  const n = 24, c = createCanvas(n, n), ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, n, n);
  const d = ctx.getImageData(0, 0, n, n).data; let sum = 0, sq = 0, k = 0;
  for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += l; sq += l * l; k++; }
  const mean = sum / k, sd = Math.sqrt(Math.max(0, sq / k - mean * mean));
  return sd < 16 || mean < 10 || mean > 245;
}

async function tryImage(url, ms = 15000) {
  if (!url || !/^https?:/i.test(url)) return null;
  try {
    const r = await get(url, ms, 'image/avif,image/webp,image/*,*/*;q=0.8');
    if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    const img = await loadImage(buf);
    if (img.width < 480 || img.height < 300) return null;
    if (looksBlank(img)) return null;
    img._buf = buf; img._url = url;
    return img;
  } catch { return null; }
}

async function pageImage(pageUrl) {
  if (!pageUrl) return null;
  try {
    const r = await get(pageUrl, 12000, 'text/html,*/*');
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 400000);
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
    const pick = names => {
      for (const tag of metas) {
        const key = (tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1]?.toLowerCase();
        if (names.includes(key)) { const v = (tag.match(/content\s*=\s*["']([^"']+)["']/i) || [])[1]; if (v) return v.replace(/&amp;/g, '&'); }
      }
      return null;
    };
    const u = pick(['og:image:secure_url', 'og:image', 'og:image:url']) || pick(['twitter:image', 'twitter:image:src']);
    return u ? new URL(u, pageUrl).href : null;
  } catch { return null; }
}

let lastAi = 0;
async function aiImage(a, seed) {
  const prompt = `Photorealistic editorial news photograph illustrating: ${a.title}. ${a.category?.name || ''} news. Realistic scene, natural light, high detail, no text, no words, no letters, no logos, no watermark`;
  const key = process.env.POLLINATIONS_KEY;
  const q = `width=1344&height=896&seed=${seed}&model=flux&nologo=true&safe=true`;
  const url = key
    ? `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${q}&key=${encodeURIComponent(key)}`
    : `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = 16000 - (Date.now() - lastAi);        // free tier: one request per 15 seconds
    if (!key && wait > 0) await new Promise(r => setTimeout(r, wait));
    lastAi = Date.now();
    const img = await tryImage(url, 120000);
    if (img) return img;
  }
  return null;
}

// a: { id, title, cover_image, source_url, category }
//  →  { photo (Image), isAI, from, url (web address for news photos), jpeg (Buffer, for AI photos to store) } | null
export async function findPhoto(a, { skipCover = false, noAI = false } = {}) {
  let img = skipCover ? null : await tryImage(a.cover_image);
  if (img) return { photo: img, isAI: false, from: 'story photo', url: a.cover_image };
  const og = await pageImage(a.source_url);
  if (og && og !== a.cover_image) { img = await tryImage(og); if (img) return { photo: img, isAI: false, from: 'news page photo', url: og }; }
  if (process.env.IG_AI_IMAGES !== '0' && !noAI) {
    img = await aiImage(a, a.id || Date.now() % 100000);
    if (img) return { photo: img, isAI: true, from: 'AI image', jpeg: img._buf };
  }
  return null;
}
