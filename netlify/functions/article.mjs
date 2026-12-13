// Server-rendered article page: /article/<slug>
// Full HTML (title, text, share tags) is sent to Google, WhatsApp, Facebook etc.
import { sbGet, sbRpc, esc, SITE_URL, headHTML } from '../lib/common.mjs';

const SEL = 'id,title,slug,excerpt,content,cover_image,published_at,updated_at,view_count,source_name,source_url,category_id,category:categories(id,name,slug,color)';

export default async (req, context) => {
  const slug = decodeURIComponent(context.params.slug || '');
  let a;
  try {
    const rows = await sbGet(`articles?slug=eq.${encodeURIComponent(slug)}&select=${SEL}&limit=1`);
    a = rows[0];
  } catch (e) {
    console.error(e);
    return new Response('Temporary error loading article. Please refresh.', { status: 503 });
  }
  if (!a) {
    const nf = await fetch(new URL('/404.html', req.url));
    return new Response(await nf.text(), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  // count the view (don't wait for it)
  context.waitUntil?.(sbRpc('increment_view', { p_slug: a.slug }).catch(() => {}));

  let related = [];
  try {
    if (a.category_id) related = await sbGet(`articles?category_id=eq.${a.category_id}&id=neq.${a.id}&select=title,slug,cover_image,published_at&order=published_at.desc&limit=4`);
  } catch {}

  const pageUrl = `${SITE_URL}/article/${encodeURIComponent(a.slug)}`;
  const cat = a.category;
  const date = a.published_at ? new Date(a.published_at) : null;
  const dateStr = date ? date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' IST' : '';
  const image = a.cover_image || `${SITE_URL}/assets/img/og-default.jpg`;
  const enc = encodeURIComponent;

  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'NewsArticle',
    headline: a.title.slice(0, 110), description: a.excerpt || '',
    image: [image], datePublished: a.published_at, dateModified: a.updated_at || a.published_at,
    mainEntityOfPage: pageUrl, articleSection: cat?.name,
    publisher: { '@type': 'Organization', name: 'GlobalPulse', logo: { '@type': 'ImageObject', url: `${SITE_URL}/assets/img/icon-512.png` } },
    ...(a.source_url ? { isBasedOn: a.source_url } : {}),
  };

  const html = `${headHTML({
    title: `${a.title} — GlobalPulse`,
    description: a.excerpt || a.title,
    url: pageUrl, image, type: 'article',
    extra: `<meta property="article:published_time" content="${esc(a.published_at || '')}">
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  })}
<body>
  <main class="wrap">
    <article class="article">
      ${cat ? `<a href="${['world','india','business','technology','science','environment','sports','entertainment','health'].includes(cat.slug) ? '/' + esc(cat.slug) : '/category/' + esc(cat.slug)}"><span class="chip" style="background:${esc(cat.color || '#007bff')}">${esc(cat.name)}</span></a>` : ''}
      <h1>${esc(a.title)}</h1>
      ${a.excerpt ? `<p class="lede">${esc(a.excerpt)}</p>` : ''}
      <div class="meta" style="flex-wrap:wrap"><button class="save-btn" id="saveBtn" data-id="${a.id}">☆ Save story</button><span>${esc(dateStr)}</span><span>${(a.view_count || 0) + 1} views</span>${a.source_name ? `<span>Source: ${esc(a.source_name)}</span>` : ''}</div>
      ${a.cover_image ? `<figure class="cover"><img src="${esc(a.cover_image)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></figure>` : ''}
      <div class="ad-slot"><!-- AdSense in-article ad --></div>
      <div class="content">${a.content || ''}</div>
      ${a.source_url ? `<div class="source-box">This story is based on reporting by <strong>${esc(a.source_name || 'the original publisher')}</strong>. <a href="${esc(a.source_url)}" target="_blank" rel="noopener nofollow">Read the original report →</a></div>` : ''}
      <div class="share">
        <span>Share:</span>
        <a style="background:#25d366" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(a.title + ' ' + pageUrl)}">WhatsApp</a>
        <a style="background:#1877f2" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${enc(pageUrl)}">Facebook</a>
        <a style="background:#000" target="_blank" rel="noopener" href="https://x.com/intent/tweet?text=${enc(a.title)}&url=${enc(pageUrl)}">X</a>
        <a style="background:#229ed9" target="_blank" rel="noopener" href="https://t.me/share/url?url=${enc(pageUrl)}&text=${enc(a.title)}">Telegram</a>
        <a style="background:#0a66c2" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${enc(pageUrl)}">LinkedIn</a>
        <button style="background:#c13584" id="copyLink" data-url="${esc(pageUrl)}">Copy link (Instagram)</button>
      </div>
      <section class="comments" id="comments"></section>
      <div id="nlArticle"></div>
      ${related.length ? `<h2 style="font-size:24px;margin:30px 0 16px">More in ${esc(cat?.name || 'News')}</h2>
      <div class="side-list">${related.map(r => `<a class="mini" href="/article/${esc(encodeURIComponent(r.slug))}"><div class="thumb">${r.cover_image ? `<img src="${esc(r.cover_image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div><div><h3>${esc(r.title)}</h3></div></a>`).join('')}</div>` : ''}
    </article>
  </main>
  <script type="module">
    import { mountChrome, newsletterBox, mountNewsletter } from '/assets/js/ui.js';
    import { mountSaveButton } from '/assets/js/auth.js';
    import { mountComments } from '/assets/js/comments.js';
    mountComments(document.getElementById('comments'), ${a.id});
    const nl = document.getElementById('nlArticle'); nl.innerHTML = newsletterBox(true); mountNewsletter(nl.querySelector('form'));
    mountSaveButton(document.getElementById('saveBtn'));
    mountChrome({ active: ${JSON.stringify(cat?.slug || '')} });
    const b = document.getElementById('copyLink');
    b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.url); b.textContent = 'Copied! Paste in Instagram'; b.style.background = '#16a34a'; } catch { prompt('Copy this link:', b.dataset.url); } };
  </script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // browsers 1 min, Netlify CDN 5 min (keeps function usage low)
      'cache-control': 'public, max-age=60',
      'netlify-cdn-cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
};

export const config = { path: '/article/:slug' };
