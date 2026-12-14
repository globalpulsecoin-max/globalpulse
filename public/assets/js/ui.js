import { SITE } from './config.js';
import { getCategories, getArticles } from './api.js';
import { mountAuthButtons } from './auth.js';

// ── tiny helpers ────────────────────────────────────────────
export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);

export function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  const m = s / 60; if (m < 60) return `${Math.floor(m)} min ago`;
  const h = m / 60; if (h < 24) return `${Math.floor(h)} hr ago`;
  const d = h / 24; if (d < 30) return `${Math.floor(d)} day${d >= 2 ? 's' : ''} ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const ICON = {
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
};

export const catChip = c => c ? `<span class="chip" style="background:${esc(c.color || '#007bff')}">${esc(c.name)}</span>` : '';
export const SHORT = new Set(['world','india','business','technology','science','environment','sports','entertainment','health']);
export const catUrl = slug => SHORT.has(slug) ? `/${slug}` : `/category/${slug}`;
export const url = a => `/article/${encodeURIComponent(a.slug)}`;
const img = (a, cls = '') => a.cover_image
  ? `<img class="${cls}" src="${esc(a.cover_image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
  : '';
export const metaLine = (a, views = true) =>
  `<div class="meta"><span>${ICON.clock}${timeAgo(a.published_at)}</span>${views ? `<span>${ICON.eye}${a.view_count || 0}</span>` : ''}</div>`;

export const cardHTML = a => `
  <a class="card" href="${url(a)}">
    <div class="thumb">${img(a)}</div>
    <div class="body">${catChip(a.category)}<h3>${esc(a.title)}</h3><p>${esc(a.excerpt || '')}</p>${metaLine(a)}</div>
  </a>`;

export const miniHTML = a => `
  <a class="mini" href="${url(a)}">
    <div class="thumb">${img(a)}</div>
    <div>${catChip(a.category)}<h3>${esc(a.title)}</h3>${metaLine(a, false)}</div>
  </a>`;

export const bigHTML = (a, cls = 'hero', tag = 'h1') => `
  <a class="${cls}" href="${url(a)}">${img(a)}
    <div class="body">${catChip(a.category)}<${tag}>${esc(a.title)}</${tag}><p>${esc(a.excerpt || '')}</p>${metaLine(a)}</div>
  </a>`;

export const skeleton = (n = 6, h = 260) => Array.from({ length: n }, () => `<div class="skel" style="height:${h}px"></div>`).join('');

// ── theme ───────────────────────────────────────────────────
function applyTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('gp-theme', t); } catch {} }
try { const t = localStorage.getItem('gp-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}

// ── header / footer ─────────────────────────────────────────
export async function mountChrome({ active = '' } = {}) {
  let cats = [];
  try { cats = await getCategories(); } catch (e) { console.warn('categories', e); }

  const nav = [`<a href="/" class="${active === 'home' ? 'active' : ''}">Home</a>`,
    `<a href="/newspaper" class="${active === 'newspaper' ? 'active' : ''}">📰 Newspaper</a>`]
    .concat(cats.map(c => `<a href="${esc(catUrl(c.slug))}" class="${active === c.slug ? 'active' : ''}">${esc(c.name)}</a>`)).join('');

  const header = document.createElement('div');
  header.innerHTML = `
  <header class="site-header">
    <div class="wrap">
      <div class="hdr">
        <a class="logo" href="/" aria-label="${esc(SITE.name)} home">
          <img src="/assets/img/logo-light.png" alt="GlobalPulse" width="190" height="43">
        </a>
        <nav class="nav" id="nav">${nav}</nav>
        <div class="hdr-tools">
          <button class="icon-btn" id="searchBtn" aria-label="Search">${ICON.search}</button>
          <button class="icon-btn" id="themeBtn" aria-label="Toggle light/dark">${ICON.sun}</button>
          <span class="auth-slot" id="authSlot"></span>
          <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">${ICON.menu}</button>
        </div>
      </div>
      <div class="searchbar" id="searchbar">
        <form action="/search" method="get" role="search">
          <input name="q" type="search" placeholder="Search news…" aria-label="Search news">
          <button class="btn" type="submit">Search</button>
        </form>
      </div>
    </div>
  </header>
  <div class="datebar"><div class="wrap">
    <span class="date-long">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
    <span class="clock" id="clock"></span>
  </div></div>
  <div class="breaking" id="breaking" hidden><div class="wrap"><span class="tag">BREAKING</span><div class="ticker"><div class="ticker-inner" id="tickerInner"></div></div></div></div>`;
  document.body.prepend(...header.children);

  const band = document.createElement('section');
  band.className = 'nl-band';
  band.innerHTML = newsletterBox();
  document.body.append(band);
  mountNewsletter(band.querySelector('form'));

  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.innerHTML = `
    <div class="wrap">
      <div class="ft">
        <div>
          <div class="logo" style="margin-bottom:12px"><img src="/assets/img/logo-light.png" alt="GlobalPulse" width="170" height="38" style="height:38px"></div>
          <p>${esc(SITE.tagline)}. India, world, business, tech, sports and more — updated through the day.</p>
          <a href="${esc(SITE.instagram)}" target="_blank" rel="noopener">Instagram @globalpulse.in_</a>
        </div>
        <div><h4>Sections</h4>${cats.slice(0, 5).map(c => `<a href="${esc(catUrl(c.slug))}">${esc(c.name)}</a>`).join('')}</div>
        <div><h4>More</h4>${cats.slice(5).map(c => `<a href="${esc(catUrl(c.slug))}">${esc(c.name)}</a>`).join('')}</div>
        <div><h4>Company</h4><a href="/newspaper">Today\'s Newspaper</a><a href="/archive">News Archive</a><a href="/about">About</a><a href="/contact">Contact</a><a href="/advertise">Advertise</a><a href="/privacy">Privacy Policy</a></div>
      </div>
      <div class="copy"><span>© ${new Date().getFullYear()} ${esc(SITE.name)}. All rights reserved.</span><span>globalpulse.co.in</span></div>
    </div>`;
  document.body.append(footer);

  // interactions
  $('#searchBtn').onclick = () => { $('#searchbar').classList.toggle('open'); $('#searchbar input').focus(); };
  $('#menuBtn').onclick = () => $('#nav').classList.toggle('open');
  $('#themeBtn').onclick = () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  tick(); setInterval(tick, 1000);
  mountAuthButtons($('#authSlot')).catch(e => console.warn('auth', e));

  // breaking ticker: breaking articles, else latest headlines
  try {
    let { items } = await getArticles({ limit: 8, breaking: true });
    if (!items.length) ({ items } = await getArticles({ limit: 6 }));
    if (items.length) {
      const t = items.map(a => `<a href="${url(a)}">${esc(a.title)}</a>`).join('');
      $('#tickerInner').innerHTML = t + t; // doubled for a seamless loop
      $('#breaking').hidden = false;
    }
  } catch (e) { console.warn('ticker', e); }

  return cats;
}

// ── newsletter sign-up ──────────────────────────────────────
export const newsletterBox = (compact = false) => `
  <div class="${compact ? 'nl-box' : 'wrap nl-wrap'}">
    <div><h2>Get the top stories every morning</h2><p>One short email a day with GlobalPulse's most-read news. Free. Unsubscribe any time.</p></div>
    <form class="nl-form" novalidate>
      <label class="sr-only" for="nl-${compact ? 'a' : 'f'}">Email address</label>
      <input id="nl-${compact ? 'a' : 'f'}" type="email" name="email" placeholder="Your email address" autocomplete="email" required>
      <input type="text" name="company" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
      <button class="btn" type="submit">Subscribe</button>
      <p class="nl-msg" role="status"></p>
    </form>
  </div>`;

export function mountNewsletter(form) {
  if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault();
    const msg = form.querySelector('.nl-msg'), btn = form.querySelector('button');
    const email = form.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'Please enter a valid email address.'; return; }
    btn.disabled = true; msg.textContent = 'Sending…';
    try {
      const r = await fetch('/api/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, company: form.company.value }) });
      const j = await r.json();
      msg.textContent = j.message || j.error || 'Done.';
      if (r.ok) form.email.value = '';
    } catch { msg.textContent = 'Could not subscribe right now — please try again later.'; }
    btn.disabled = false;
  };
}
