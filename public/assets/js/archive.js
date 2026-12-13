// News archive: months list (with counts) → stories grouped by day
import { sb, getCategories } from './api.js';
import { mountChrome, $, esc, url, catChip } from './ui.js';

const PER = 60;
const IST = 'Asia/Kolkata';
const qs = new URLSearchParams(location.search);
const st = { month: qs.get('month') || '', day: qs.get('day') || '', cat: qs.get('section') || '', page: Math.max(1, +qs.get('page') || 1) };

await mountChrome();
const cats = await getCategories();
$('#fCat').innerHTML += cats.map(c => `<option value="${esc(c.slug)}" ${c.slug === st.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
const catId = () => cats.find(c => c.slug === st.cat)?.id || null;

const monthName = ym => new Date(`${ym}-01T00:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: IST });
const dayKey = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: IST }); // YYYY-MM-DD in India time
const dayLabel = key => new Date(`${key}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: IST });
const timeOf = iso => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: IST });
const nextMonth = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

function go(patch) {
  Object.assign(st, patch);
  const p = new URLSearchParams();
  if (st.day) p.set('day', st.day); else if (st.month) p.set('month', st.month);
  if (st.cat) p.set('section', st.cat);
  if (st.page > 1) p.set('page', st.page);
  history.replaceState(null, '', `/archive${p.toString() ? '?' + p : ''}`);
  render();
}

async function render() {
  // months with counts
  const { data: months, error } = await sb.rpc('archive_months', { p_category: catId() });
  if (error) { $('#days').innerHTML = '<p class="empty">Could not load the archive. Please refresh.</p>'; return; }
  const list = (months || []).map(m => ({ ym: m.month.slice(0, 7), n: m.stories }));
  if (!st.month && !st.day && list.length) st.month = list[0].ym;
  const activeYm = st.day ? st.day.slice(0, 7) : st.month;

  let lastYear = '';
  $('#months').innerHTML = list.map(m => {
    const y = m.ym.slice(0, 4); const head = y !== lastYear ? `<h3>${y}</h3>` : ''; lastYear = y;
    return `${head}<button class="${m.ym === activeYm ? 'on' : ''}" data-ym="${m.ym}">${esc(monthName(m.ym).split(' ')[0])}<em> ${y}</em><span>${m.n}</span></button>`;
  }).join('') || '<p class="muted">No stories yet.</p>';
  $('#months').querySelectorAll('button').forEach(b => (b.onclick = () => go({ month: b.dataset.ym, day: '', page: 1 })));

  if (!activeYm) { $('#days').innerHTML = '<p class="empty">No stories yet.</p>'; return; }

  // stories in the chosen month or day (India time boundaries)
  const from = st.day ? `${st.day}T00:00:00+05:30` : `${activeYm}-01T00:00:00+05:30`;
  const to = st.day ? new Date(new Date(from).getTime() + 864e5).toISOString() : `${nextMonth(activeYm)}-01T00:00:00+05:30`;
  let q = sb.from('articles').select('title,slug,published_at,source_name,category:categories(name,slug,color)', { count: 'exact' })
    .gte('published_at', from).lt('published_at', to).order('published_at', { ascending: false })
    .range((st.page - 1) * PER, st.page * PER - 1);
  if (catId()) q = q.eq('category_id', catId());
  const { data, count, error: e2 } = await q;
  if (e2) { $('#days').innerHTML = '<p class="empty">Could not load stories. Please refresh.</p>'; return; }

  const groups = new Map();
  for (const a of data) { const k = dayKey(a.published_at); (groups.get(k) || groups.set(k, []).get(k)).push(a); }
  const title = st.day ? dayLabel(st.day) : monthName(activeYm);
  const pages = Math.ceil((count || 0) / PER);
  $('#days').innerHTML = `
    <h2 class="arch-title">${esc(title)} <span>${count || 0} ${count === 1 ? 'story' : 'stories'}${st.cat ? ' in ' + esc(cats.find(c => c.slug === st.cat)?.name || '') : ''}</span></h2>
    ${st.day ? `<button class="btn ghost sm" id="wholeMonth">← All of ${esc(monthName(activeYm))}</button>` : ''}
    ${[...groups].map(([k, items]) => `
      <div class="arch-day"><h3>${esc(dayLabel(k))}</h3>
        <ul>${items.map(a => `<li><time>${timeOf(a.published_at)}</time><a href="${url(a)}">${esc(a.title)}</a>${catChip(a.category)}</li>`).join('')}</ul>
      </div>`).join('') || '<p class="empty">No stories for this date.</p>'}
    <div class="pager">${st.page > 1 ? '<button class="btn ghost" id="pPrev">← Newer</button>' : ''}${st.page < pages ? '<button class="btn ghost" id="pNext">Older →</button>' : ''}</div>`;
  $('#wholeMonth') && ($('#wholeMonth').onclick = () => go({ month: activeYm, day: '', page: 1 }));
  $('#pPrev') && ($('#pPrev').onclick = () => { go({ page: st.page - 1 }); scrollTo(0, 0); });
  $('#pNext') && ($('#pNext').onclick = () => { go({ page: st.page + 1 }); scrollTo(0, 0); });
}

$('#fCat').onchange = () => go({ cat: $('#fCat').value, page: 1, month: st.day ? st.month : '' , day: st.day });
$('#fDay').value = st.day;
$('#fDay').max = new Date().toLocaleDateString('en-CA', { timeZone: IST });
$('#fDay').onchange = () => go({ day: $('#fDay').value, month: '', page: 1 });
render();
