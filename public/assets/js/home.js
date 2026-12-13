import { getArticles } from './api.js';
import { mountChrome, $, esc, url, catUrl, cardHTML, miniHTML, bigHTML, skeleton, catChip } from './ui.js';

$('#latest').innerHTML = skeleton(6);
const cats = await mountChrome({ active: 'home' });

try {
  // Top stories: featured first, otherwise newest
  let { items: featured } = await getArticles({ limit: 4, featured: true });
  const { items: latest } = await getArticles({ limit: 14 });
  const used = new Set();
  const heroPool = featured.length ? featured : latest;
  const hero = heroPool[0];
  if (!hero) {
    $('#main').innerHTML = '<p class="empty">No articles yet. Add one from the admin panel or wait for auto-publish to run.</p>';
  } else {
    used.add(hero.id);
    const side = [];
    for (const a of [...featured.slice(1), ...latest]) {
      if (side.length === 3) break;
      if (!used.has(a.id)) { used.add(a.id); side.push(a); }
    }
    $('#top').innerHTML = bigHTML(hero) + `<div class="side-list">${side.map(miniHTML).join('')}</div>`;

    const grid = latest.filter(a => !used.has(a.id)).slice(0, 6);
    grid.forEach(a => used.add(a.id));
    $('#latest').innerHTML = grid.map(cardHTML).join('') || '<p class="empty">More stories coming soon.</p>';

    // Trending: most viewed in last 7 days
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { items: trend } = await getArticles({ limit: 5, order: 'view_count', since });
    $('#trending').innerHTML = (trend.length ? trend : latest.slice(0, 5)).map(a =>
      `<li><a href="${url(a)}"><h3>${esc(a.title)}</h3>${catChip(a.category)}</a></li>`).join('');

    const pick = trend[0] || hero;
    $('#pick').insertAdjacentHTML('beforeend', `<p style="margin-top:12px"><a class="more" href="${url(pick)}">Read: ${esc(pick.title)} →</a></p>`);
  }

  // One block per category (only if it has articles)
  const blocks = await Promise.all(cats.map(async c => ({ c, items: (await getArticles({ limit: 4, categoryId: c.id })).items })));
  $('#sections').innerHTML = blocks.filter(b => b.items.length).map(({ c, items }) => `
    <div class="sec-head"><h2 style="border-color:${esc(c.color)}">${esc(c.name)} News</h2><a href="${esc(catUrl(c.slug))}">View All ›</a></div>
    <section class="cat-block">
      ${bigHTML(items[0], 'big', 'h3')}
      <div class="list">${items.slice(1).map(miniHTML).join('')}</div>
    </section>`).join('');
} catch (e) {
  console.error(e);
  $('#main').insertAdjacentHTML('afterbegin', '<p class="empty">Could not load news right now. Please refresh in a moment.</p>');
}
