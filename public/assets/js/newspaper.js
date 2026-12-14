// /newspaper — today's top stories as a newspaper front page (layout: "Classic broadsheet").
// ?date=YYYY-MM-DD shows an earlier day's edition.
import { sb } from './api.js';
import { mountChrome, $, esc, url } from './ui.js';
import { pickEdition, editionNo, clip, summaryOf, PAPER_SIZE } from './paper.js?v=2';

const IST = 'Asia/Kolkata';
const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: IST });
const qs = new URLSearchParams(location.search);
const key = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('date') || '') ? qs.get('date') : todayKey();
const isToday = key === todayKey();

await mountChrome({ active: 'newspaper' });

const dayInput = $('#day');
dayInput.value = key; dayInput.max = todayKey(); dayInput.min = '2026-12-13';
dayInput.onchange = () => { location.href = dayInput.value && dayInput.value !== todayKey() ? `/newspaper?date=${dayInput.value}` : '/newspaper'; };
$('#printBtn').onclick = () => window.print();

const dateObj = new Date(`${key}T12:00:00+05:30`);
const longDate = dateObj.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: IST });
document.title = `${isToday ? "Today's" : longDate} Newspaper — GlobalPulse`;

// Stories of that day (India time). Early in the morning "today" has few stories,
// so today's edition looks back 24 hours instead.
const start = isToday ? new Date(Date.now() - 864e5) : new Date(`${key}T00:00:00+05:30`);
const end = isToday ? new Date() : new Date(`${key}T23:59:59+05:30`);
const { data, error } = await sb.from('articles')
  .select('id,title,slug,excerpt,cover_image,published_at,view_count,is_featured,is_breaking,source_name,category:categories(name,slug)')
  .gte('published_at', start.toISOString()).lte('published_at', end.toISOString())
  .order('published_at', { ascending: false }).limit(200);

const paper = $('#paper');
if (error || !data?.length) {
  paper.innerHTML = `<div class="np-empty">${error ? 'Could not load the newspaper. Please refresh.' : 'No edition for this day yet.'}</div>`;
} else {
  const ed = pickEdition(data, PAPER_SIZE, end.getTime());
  const [lead, ...rest] = ed;
  const cat = a => esc(a.category?.name || 'News');
  const paras = String(summaryOf(lead) || '').match(/[^.!?]+[.!?]+["”’']?\s*/g) || [''];
  const half = Math.ceil(paras.length / 2);
  paper.innerHTML = `
    <div class="np-top"><span>Vol. I · No. ${editionNo(dateObj)}</span><span>Bengaluru Edition</span><span>globalpulse.co.in</span></div>
    <div class="np-mast"><img src="/assets/img/logo-mark.png" alt="GlobalPulse logo"><h2 class="t">GLOBAL PULSE</h2></div>
    <div class="np-bar"><span>${esc(longDate)}</span><span>Today's Top ${ed.length}</span><span>Daily updates across the globe</span></div>
    <section class="np-lead">
      <a href="${url(lead)}">
        <div class="np-kick">1 · ${cat(lead)}</div>
        <h2>${esc(lead.title)}</h2>
        <div class="cols"><p>${esc(paras.slice(0, half).join(''))}</p><p>${esc(paras.slice(half).join(''))} <span class="more">Read the full story →</span></p></div>
      </a>
      <a class="photo" href="${url(lead)}" aria-hidden="true" tabindex="-1">
        ${lead.cover_image ? `<img class="np-photo" src="${esc(lead.cover_image)}" alt="" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : ''}
        ${lead.source_name ? `<div class="np-cap">Photo: ${esc(lead.source_name)}</div>` : ''}
      </a>
    </section>
    <section class="np-grid">
      ${rest.map((a, i) => `
        <a class="np-item" href="${url(a)}">
          <div class="h"><span class="n">${i + 2}</span><span class="c">${cat(a)}</span></div>
          <h3>${esc(a.title)}</h3>
          ${summaryOf(a) ? `<p>${esc(clip(summaryOf(a), 150))}</p>` : ''}
        </a>`).join('')}
    </section>
    <div class="np-foot"><span>Read every story in full at globalpulse.co.in</span><span>Instagram @globalpulse.in_</span></div>`;
}
