import { getArticles, getCategories } from './api.js';
import { mountChrome, $, cardHTML, skeleton, catUrl } from './ui.js';

const PER = 12;
const slug = decodeURIComponent(location.pathname.replace(/^\/(category\/)?/, '').replace(/\/$/, '').replace(/\.html$/, '')).toLowerCase();
const page = Math.max(1, parseInt(new URLSearchParams(location.search).get('page')) || 1);

$('#list').innerHTML = skeleton(6);
await mountChrome({ active: slug });

const cat = (await getCategories()).find(c => c.slug === slug);
if (!cat) {
  $('#title').textContent = 'Section not found';
  $('#list').innerHTML = '<p class="empty">This section does not exist. <a href="/" style="color:#4da3ff">Go to the homepage</a>.</p>';
} else {
  document.title = `${cat.name} News — GlobalPulse`;
  $('#title').textContent = `${cat.name} News`;
  $('#title').style.cssText = `border-left:5px solid ${cat.color};padding-left:14px`;
  $('#desc').textContent = cat.description || `The latest ${cat.name.toLowerCase()} stories from GlobalPulse.`;
  const { items, total } = await getArticles({ limit: PER, offset: (page - 1) * PER, categoryId: cat.id });
  $('#list').innerHTML = items.map(cardHTML).join('') || '<p class="empty">No stories in this section yet.</p>';
  const pages = Math.ceil(total / PER);
  const link = (p, label) => `<a class="btn ghost" href="${catUrl(slug)}${p > 1 ? `?page=${p}` : ''}">${label}</a>`;
  $('#pager').innerHTML = (page > 1 ? link(page - 1, '← Newer') : '') + (page < pages ? link(page + 1, 'Older →') : '');
}
