// /sitemap.xml and /news-sitemap.xml for Google
import { sbGet, esc, SITE_URL } from '../lib/common.mjs';

export default async (req) => {
  const isNews = new URL(req.url).pathname.includes('news-sitemap');
  try {
    if (isNews) {
      // Google News sitemap: last 2 days only
      const since = new Date(Date.now() - 2 * 864e5).toISOString();
      const rows = await sbGet(`articles?select=title,slug,published_at&published_at=gte.${since}&order=published_at.desc&limit=1000`);
      const body = rows.map(r => `<url><loc>${SITE_URL}/article/${esc(encodeURIComponent(r.slug))}</loc><news:news><news:publication><news:name>GlobalPulse</news:name><news:language>en</news:language></news:publication><news:publication_date>${r.published_at}</news:publication_date><news:title>${esc(r.title)}</news:title></news:news></url>`).join('');
      return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${body}</urlset>`);
    }
    const [rows, cats] = await Promise.all([
      sbGet('articles?select=slug,updated_at,published_at&order=published_at.desc&limit=5000'),
      sbGet('categories?select=slug'),
    ]);
    const urls = [
      `<url><loc>${SITE_URL}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
      ...cats.map(c => `<url><loc>${SITE_URL}/${esc(c.slug)}</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>`),
      `<url><loc>${SITE_URL}/archive</loc><changefreq>daily</changefreq><priority>0.6</priority></url>`,
      ...['about', 'contact', 'privacy'].map(p => `<url><loc>${SITE_URL}/${p}</loc><priority>0.3</priority></url>`),
      ...rows.map(r => `<url><loc>${SITE_URL}/article/${esc(encodeURIComponent(r.slug))}</loc><lastmod>${r.updated_at || r.published_at}</lastmod></url>`),
    ];
    return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
  } catch (e) {
    console.error(e);
    return new Response('sitemap unavailable', { status: 503 });
  }
};

const xml = s => new Response(`<?xml version="1.0" encoding="UTF-8"?>${s}`, {
  headers: { 'content-type': 'application/xml; charset=utf-8', 'netlify-cdn-cache-control': 'public, s-maxage=900' },
});

export const config = { path: ['/sitemap.xml', '/news-sitemap.xml'] };
