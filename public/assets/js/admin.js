import { sb } from './api.js';
import { instaView as instaMaker } from './insta.js';
import { loadEdition, dayStories, pickEdition, todayKey, PAPER_FIELDS, PAPER_SIZE } from './paper.js?v=4';

const $ = s => document.querySelector(s);
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
let cats = [], user = null, tab = 'dash';

function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.style.display = 'block';
  clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), err ? 7000 : 3500);
}
const slugify = t => t.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 90).replace(/-+$/, '');
const fmt = d => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const toLocalInput = d => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

// ── auth ────────────────────────────────────────────────────
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  user = session.user;
  const { data: adm } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!adm) {
    app.innerHTML = `<div class="wrap login panel"><h2>Editors only</h2>
      <p class="muted">You're signed in as <b>${esc(user.email)}</b>. This area is only for GlobalPulse editors.</p>
      <p class="muted">Site owner? Add this account to the admin list (README, Step 1).</p>
      <div class="row" style="margin-top:14px"><a class="btn" href="/">Back to GlobalPulse</a><button class="btn ghost" id="out">Sign out</button></div></div>`;
    $('#out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
    return;
  }
  cats = (await sb.from('categories').select('*').order('sort_order')).data || [];
  shell();
}

function showLogin() {
  app.innerHTML = `<div class="wrap login"><div class="panel">
    <img src="/assets/img/logo-light.png" alt="GlobalPulse" style="height:38px;margin-bottom:18px">
    <h2 style="margin-bottom:6px">Admin sign in</h2>
    <form id="lf">
      <label>Email</label><input type="email" name="email" required autocomplete="username">
      <label>Password</label><input type="password" name="password" required autocomplete="current-password">
      <button class="btn" style="margin-top:18px;width:100%;justify-content:center">Sign in</button>
    </form></div></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) return toast(error.message, true);
    boot();
  };
}

// ── shell ───────────────────────────────────────────────────
function shell() {
  app.innerHTML = `
  <div class="abar"><div class="wrap">
    <a href="/" target="_blank"><img src="/assets/img/logo-light.png" alt="GlobalPulse"></a>
    <div class="tabs">
      <button data-t="dash">Dashboard</button><button data-t="list">Articles</button>
      <button data-t="new">+ New article</button><button data-t="write">✨ Write with Claude</button><button data-t="cats">Categories</button>
      <button data-t="paper">Newspaper</button><button data-t="comments">Comments</button><button data-t="insta">Instagram</button><button data-t="reels">🎬 Reels</button><button data-t="subs">Subscribers</button>
    </div>
    <div class="who"><span>${esc(user.email)}</span><button class="btn ghost sm" id="out" style="color:#fff;border-color:#3b5b8a">Sign out</button></div>
  </div></div>
  <main class="wrap" id="view" style="padding-top:26px"></main>`;
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => go(b.dataset.t));
  $('#out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  go(tab);
}
function go(t, arg) {
  tab = t;
  const v = $('#view'); v.onclick = null; v.onchange = null; // drop handlers from the previous tab
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t || (t === 'edit' && b.dataset.t === 'new')));
  ({ dash, list, new: () => editor(), edit: () => editor(arg), cats: catsView, comments: commentsView, subs: subsView, insta: () => instaView(arg), paper: () => paperView(arg), write: writeView, reels: reelsView })[t]();
}

// ── dashboard ───────────────────────────────────────────────
async function dash() {
  const v = $('#view'); v.innerHTML = '<p class="muted">Loading…</p>';
  const count = async q => (await q).count || 0;
  const base = () => sb.from('articles').select('id', { count: 'exact', head: true });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [all, pub, draft, td] = await Promise.all([
    count(base()), count(base().eq('status', 'published')), count(base().eq('status', 'draft')), count(base().gte('created_at', today.toISOString())),
  ]);
  const { data: top } = await sb.from('articles').select('title,slug,view_count').order('view_count', { ascending: false }).limit(5);
  v.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${all}</b><span>Total articles</span></div>
      <div class="stat"><b>${pub}</b><span>Published</span></div>
      <div class="stat"><b>${draft}</b><span>Drafts</span></div>
      <div class="stat"><b>${td}</b><span>Added today</span></div>
    </div>
    <div class="grid2">
      <div class="panel"><h3 style="margin-bottom:12px">Most read</h3>
        <table>${(top || []).map(a => `<tr><td><a href="/article/${encodeURIComponent(a.slug)}" target="_blank">${esc(a.title)}</a></td><td style="text-align:right">${a.view_count} views</td></tr>`).join('') || '<tr><td class="muted">No articles yet</td></tr>'}</table>
      </div>
      <div class="panel"><h3 style="margin-bottom:8px">Auto-publish</h3>
        <p class="muted">New stories are pulled from RSS feeds automatically every hour. Click to run it right now.</p>
        <button class="btn" id="runAP" style="margin-top:8px">⚡ Run auto-publish now</button>
        <p class="muted" id="apMsg" style="margin-top:10px"></p>
      </div>
    </div>`;
  $('#runAP').onclick = async () => {
    const b = $('#runAP'); b.disabled = true; b.textContent = 'Starting…';
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch('/api/run-autopublish', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      $('#apMsg').textContent = j.message; toast('Auto-publish started');
    } catch (e) { toast('Could not start: ' + e.message, true); }
    b.disabled = false; b.textContent = '⚡ Run auto-publish now';
  };
}

// ── article list ────────────────────────────────────────────
const LS = { page: 0, q: '', status: '', cat: '', day: '' };
const istRange = d => [new Date(`${d}T00:00:00+05:30`).toISOString(), new Date(`${d}T23:59:59.999+05:30`).toISOString()];
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
async function list() {
  const v = $('#view');
  v.innerHTML = `<div class="panel">
    <div class="row" style="margin-bottom:14px">
      <input type="text" id="fq" placeholder="Search titles…" value="${esc(LS.q)}" style="max-width:320px">
      <select id="fs" style="max-width:160px"><option value="">All statuses</option>${['published', 'draft', 'scheduled'].map(s => `<option ${LS.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select id="fc" style="max-width:180px"><option value="">All categories</option>${cats.map(c => `<option value="${c.id}" ${String(LS.cat) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <input type="date" id="fd" value="${esc(LS.day)}" max="${istToday()}" title="Published on this day" style="max-width:170px">
      <button class="btn" id="fgo">Filter</button>${LS.day ? ' <button class="btn ghost sm" id="fdx">✕ All dates</button>' : ''}
    </div>
    <div id="tbl"><p class="muted">Loading…</p></div>
    <div class="row" style="justify-content:center;margin-top:16px" id="pg"></div></div>`;
  $('#fgo').onclick = () => { LS.q = $('#fq').value.trim(); LS.status = $('#fs').value; LS.cat = $('#fc').value; LS.day = $('#fd').value; LS.page = 0; list(); };
  $('#fd').onchange = () => $('#fgo').click();
  $('#fdx') && ($('#fdx').onclick = () => { LS.day = ''; list(); });
  // (an onkeydown that returns false blocks typing — so no return value here)
  $('#fq').onkeydown = e => { if (e.key === 'Enter') $('#fgo').click(); };
  let fqT; $('#fq').oninput = () => { clearTimeout(fqT); fqT = setTimeout(() => { LS.q = $('#fq').value.trim(); LS.page = 0; listRows(); }, 400); };

  listRows();
}
async function listRows() {
  const PER = 25;
  let q = sb.from('articles').select('id,title,slug,status,is_featured,is_breaking,published_at,created_at,view_count,source_name,category:categories(name)', { count: 'exact' })
    .order('created_at', { ascending: false }).range(LS.page * PER, LS.page * PER + PER - 1);
  if (LS.q) q = q.ilike('title', `%${LS.q.replace(/[%,]/g, ' ')}%`);
  if (LS.status) q = q.eq('status', LS.status);
  if (LS.cat) q = q.eq('category_id', LS.cat);
  if (LS.day) { const [a, b] = istRange(LS.day); q = q.gte('published_at', a).lte('published_at', b); }
  const { data, count, error } = await q;
  if (error) return toast(error.message, true);

  $('#tbl').innerHTML = `<table><thead><tr><th>Title</th><th>Category</th><th>Status</th><th>Featured</th><th>Breaking</th><th>Published</th><th>Views</th><th></th></tr></thead><tbody>
    ${data.map(a => `<tr data-id="${a.id}">
      <td><div class="t">${esc(a.title)}</div><span class="muted">${esc(a.source_name || 'Original')}</span></td>
      <td>${esc(a.category?.name || '—')}</td>
      <td><span class="pill p-${a.status}">${a.status}</span></td>
      <td><input type="checkbox" data-f="is_featured" ${a.is_featured ? 'checked' : ''}></td>
      <td><input type="checkbox" data-f="is_breaking" ${a.is_breaking ? 'checked' : ''}></td>
      <td class="muted">${fmt(a.published_at)}</td><td>${a.view_count}</td>
      <td style="white-space:nowrap"><a class="btn ghost sm" href="/article/${encodeURIComponent(a.slug)}" target="_blank">View</a>
        <button class="btn sm" data-act="edit">Edit</button> <button class="btn ghost sm" data-act="ig" title="Make Instagram post">IG</button> <button class="btn danger sm" data-act="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No articles found.</td></tr>'}
    </tbody></table>`;
  const pages = Math.ceil(count / PER);
  $('#pg').innerHTML = `${LS.page > 0 ? '<button class="btn ghost sm" id="pp">← Prev</button>' : ''}<span class="muted">Page ${LS.page + 1} of ${Math.max(1, pages)} · ${count} articles</span>${LS.page + 1 < pages ? '<button class="btn ghost sm" id="np">Next →</button>' : ''}`;
  $('#pp') && ($('#pp').onclick = () => { LS.page--; listRows(); });
  $('#np') && ($('#np').onclick = () => { LS.page++; listRows(); });

  $('#tbl').onclick = async e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const id = +tr.dataset.id;
    if (e.target.dataset.act === 'edit') return go('edit', id);
    if (e.target.dataset.act === 'ig') return go('insta', id);
    if (e.target.dataset.act === 'del') {
      if (!confirm('Delete this article permanently? This cannot be undone.')) return;
      const { error } = await sb.from('articles').delete().eq('id', id);
      if (error) return toast(error.message, true);
      tr.remove(); toast('Deleted');
    }
  };
  $('#tbl').onchange = async e => {
    const f = e.target.dataset.f; if (!f) return;
    const id = +e.target.closest('tr').dataset.id;
    const { error } = await sb.from('articles').update({ [f]: e.target.checked }).eq('id', id);
    error ? toast(error.message, true) : toast('Saved');
  };
}

// ── editor ──────────────────────────────────────────────────
async function editor(id) {
  const v = $('#view');
  let a = { title: '', slug: '', excerpt: '', content: '', cover_image: '', status: 'published', category_id: cats[0]?.id, is_featured: false, is_breaking: false, source_name: '', source_url: '', scheduled_at: null };
  if (id) {
    const { data, error } = await sb.from('articles').select('*').eq('id', id).single();
    if (error) return toast(error.message, true);
    a = data;
  }
  v.innerHTML = `<form id="ef" class="grid2">
    <div class="panel">
      <h2 style="margin-bottom:6px">${id ? 'Edit article' : 'New article'}</h2>
      <label>Headline</label><input type="text" name="title" required value="${esc(a.title)}">
      <label>URL slug <span class="muted">(globalpulse.co.in/article/…)</span></label><input type="text" name="slug" value="${esc(a.slug)}" placeholder="auto from headline">
      <label>Summary (shown under the headline and on cards)</label><textarea name="excerpt">${esc(a.excerpt || '')}</textarea>
      <label>Article</label>
      <div class="tb">
        <button type="button" data-c="bold"><b>B</b></button><button type="button" data-c="italic"><i>I</i></button>
        <button type="button" data-c="formatBlock" data-v="H2">H2</button><button type="button" data-c="formatBlock" data-v="H3">H3</button>
        <button type="button" data-c="formatBlock" data-v="P">¶</button><button type="button" data-c="formatBlock" data-v="BLOCKQUOTE">❝ Quote</button>
        <button type="button" data-c="insertUnorderedList">• List</button><button type="button" data-c="createLink">🔗 Link</button>
        <button type="button" data-c="insertImage">🖼 Image link</button><button type="button" id="bodyUpl">⬆ Upload image</button><button type="button" data-c="removeFormat">Clear</button>
        <button type="button" id="htmlToggle" style="margin-left:auto">&lt;/&gt; HTML</button>
      </div>
      <div class="editor" id="ed" contenteditable="true">${a.content || ''}</div>
      <input type="file" id="bodyFile" accept="image/*" hidden>
      <textarea id="edHtml" style="display:none;min-height:380px;font-family:ui-monospace,monospace;font-size:13px;border-radius:0 0 8px 8px"></textarea>
    </div>
    <div>
      <div class="panel">
        <label style="margin-top:0">Status</label>
        <select name="status">${['published', 'draft', 'scheduled'].map(s => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <div id="schedWrap" style="display:${a.status === 'scheduled' ? 'block' : 'none'}"><label>Publish at</label><input type="datetime-local" name="scheduled_at" value="${toLocalInput(a.scheduled_at)}"></div>
        <label>Category</label>
        <select name="category_id">${cats.map(c => `<option value="${c.id}" ${a.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" name="is_featured" ${a.is_featured ? 'checked' : ''}> Featured (top of homepage)</label>
        <label class="chk"><input type="checkbox" name="is_breaking" ${a.is_breaking ? 'checked' : ''}> Breaking (red ticker)</label>
        <div class="row" style="margin-top:20px"><button class="btn" type="submit">${id ? 'Save changes' : 'Publish / Save'}</button>
          ${id ? `<a class="btn ghost" href="/article/${encodeURIComponent(a.slug)}" target="_blank">View</a>` : ''}</div>
      </div>
      <div class="panel">
        <label style="margin-top:0">Cover image</label>
        <input type="url" name="cover_image" placeholder="Paste image link…" value="${esc(a.cover_image || '')}">
        <p class="muted" style="margin:8px 0">or upload (auto-compressed to save storage):</p>
        <div class="row"><input type="file" id="upl" accept="image/*" style="flex:1"><button type="button" class="btn ghost sm" id="rmCover">Remove image</button></div>
        <div class="cover-prev" id="cp">${a.cover_image ? `<img src="${esc(a.cover_image)}" referrerpolicy="no-referrer">` : 'No image'}</div>
      </div>
      <div class="panel">
        <label style="margin-top:0">Source name <span class="muted">(if based on another outlet)</span></label><input type="text" name="source_name" value="${esc(a.source_name || '')}" placeholder="e.g. The Hindu">
        <label>Source link</label><input type="url" name="source_url" value="${esc(a.source_url || '')}">
      </div>
    </div></form>`;

  const f = $('#ef'), ed = $('#ed'), html = $('#edHtml');
  let htmlMode = false;
  f.title.oninput = () => { if (!id && !f.slug.dataset.touched) f.slug.value = slugify(f.title.value); };
  f.slug.oninput = () => (f.slug.dataset.touched = 1);
  f.status.onchange = () => ($('#schedWrap').style.display = f.status.value === 'scheduled' ? 'block' : 'none');
  f.cover_image.oninput = () => ($('#cp').innerHTML = f.cover_image.value ? `<img src="${esc(f.cover_image.value)}" referrerpolicy="no-referrer">` : 'No image');
  document.querySelectorAll('.tb button[data-c]').forEach(b => b.onclick = () => {
    let val = b.dataset.v || null;
    if (b.dataset.c === 'createLink') { val = prompt('Link address (https://…)'); if (!val) return; }
    if (b.dataset.c === 'insertImage') { val = prompt('Image address (https://…)'); if (!val) return; }
    ed.focus(); document.execCommand(b.dataset.c, false, val);
  });
  $('#htmlToggle').onclick = () => {
    htmlMode = !htmlMode;
    if (htmlMode) { html.value = ed.innerHTML; ed.style.display = 'none'; html.style.display = 'block'; }
    else { ed.innerHTML = html.value; html.style.display = 'none'; ed.style.display = 'block'; }
  };
  // paste as plain paragraphs (avoids messy formatting from other sites)
  ed.addEventListener('paste', e => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    const htmlText = text.split(/\n{2,}/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
    document.execCommand('insertHTML', false, htmlText);
  });

  $('#upl').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      $('#cp').textContent = 'Compressing & uploading…';
      f.cover_image.value = await uploadImage(file);
      f.cover_image.oninput();
    } catch (err) { toast('Upload failed: ' + err.message, true); $('#cp').textContent = 'Upload failed'; }
    e.target.value = '';
  };
  $('#rmCover').onclick = () => { f.cover_image.value = ''; f.cover_image.oninput(); };

  // upload a photo straight into the article text, where the cursor is
  let savedRange = null;
  ed.addEventListener('blur', () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) savedRange = s.getRangeAt(0); });
  $('#bodyUpl').onclick = () => $('#bodyFile').click();
  $('#bodyFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      toast('Uploading image…');
      const src = await uploadImage(file);
      if (htmlMode) $('#htmlToggle').click();
      ed.focus();
      if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
      document.execCommand('insertHTML', false, `<p><img src="${esc(src)}" alt=""></p>`);
    } catch (err) { toast('Upload failed: ' + err.message, true); }
    e.target.value = '';
  };

  f.onsubmit = async e => {
    e.preventDefault();
    const content = htmlMode ? html.value : ed.innerHTML;
    const row = {
      title: f.title.value.trim(),
      slug: slugify(f.slug.value || f.title.value) || `story-${Date.now()}`,
      excerpt: f.excerpt.value.trim(),
      content: content.replace(/<p><br><\/p>/g, '').trim(),
      cover_image: f.cover_image.value.trim() || null,
      status: f.status.value,
      category_id: +f.category_id.value || null,
      is_featured: f.is_featured.checked, is_breaking: f.is_breaking.checked,
      source_name: f.source_name.value.trim() || null, source_url: f.source_url.value.trim() || null,
      scheduled_at: f.status.value === 'scheduled' && f.scheduled_at.value ? new Date(f.scheduled_at.value).toISOString() : null,
    };
    if (row.status === 'published' && !a.published_at) row.published_at = new Date().toISOString();
    if (row.status === 'scheduled') row.published_at = row.scheduled_at;
    if (!id) row.author_id = user.id;
    const res = id ? await sb.from('articles').update(row).eq('id', id) : await sb.from('articles').insert(row).select('id').single();
    if (res.error) return toast(res.error.code === '23505' ? 'That URL slug (or source link) is already used by another article — change it.' : res.error.message, true);
    toast(id ? 'Saved' : 'Article created');
    go('edit', id || res.data.id);
  };
}

// compress to WebP (max 1280px wide) and upload to Supabase Storage → public link
async function uploadImage(file) {
  const blob = await compress(file, 1280, 0.8);
  const path = `${new Date().toISOString().slice(0, 7)}/${Date.now()}-${slugify(file.name.replace(/\.\w+$/, '')) || 'img'}.webp`;
  const { error } = await sb.storage.from('covers').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' });
  if (error) throw error;
  toast(`Uploaded (${Math.round(blob.size / 1024)} KB)`);
  return sb.storage.from('covers').getPublicUrl(path).data.publicUrl;
}

function compress(file, maxW, q) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.width);
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => (b ? res(b) : rej(new Error('Could not compress'))), 'image/webp', q);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('Not an image'));
    img.src = URL.createObjectURL(file);
  });
}

// ── categories ──────────────────────────────────────────────
async function catsView() {
  cats = (await sb.from('categories').select('*').order('sort_order')).data || [];
  const v = $('#view');
  v.innerHTML = `<div class="panel"><h2 style="margin-bottom:14px">Categories</h2>
    <table><thead><tr><th>Order</th><th>Name</th><th>Slug</th><th>Colour</th><th></th></tr></thead><tbody>
    ${cats.map(c => `<tr data-id="${c.id}">
      <td><input type="text" value="${c.sort_order}" data-k="sort_order" style="width:60px"></td>
      <td><input type="text" value="${esc(c.name)}" data-k="name"></td>
      <td><input type="text" value="${esc(c.slug)}" data-k="slug"></td>
      <td><input type="color" value="${esc(c.color || '#007bff')}" data-k="color"></td>
      <td style="white-space:nowrap"><button class="btn sm" data-act="save">Save</button> <button class="btn danger sm" data-act="del">Delete</button></td></tr>`).join('')}
    <tr><td><input type="text" id="nOrder" value="${cats.length + 1}" style="width:60px"></td><td><input type="text" id="nName" placeholder="New category"></td>
      <td><input type="text" id="nSlug" placeholder="auto"></td><td><input type="color" id="nColor" value="#007bff"></td><td><button class="btn sm" id="nAdd">Add</button></td></tr>
    </tbody></table>
    <p class="muted" style="margin-top:12px">Auto-publish uses the slugs world, india, business, technology, science, environment, sports, entertainment, health — keep those if you want RSS stories in them.</p></div>`;
  v.onclick = async e => {
    if (e.target.id === 'nAdd') {
      const name = $('#nName').value.trim(); if (!name) return;
      const { error } = await sb.from('categories').insert({ name, slug: $('#nSlug').value.trim() || slugify(name), color: $('#nColor').value, sort_order: +$('#nOrder').value || 0 });
      if (error) return toast(error.message, true);
      toast('Category added'); return catsView();
    }
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const id = +tr.dataset.id;
    if (e.target.dataset.act === 'save') {
      const row = {}; tr.querySelectorAll('[data-k]').forEach(i => (row[i.dataset.k] = i.dataset.k === 'sort_order' ? +i.value : i.value.trim()));
      const { error } = await sb.from('categories').update(row).eq('id', id);
      error ? toast(error.message, true) : toast('Saved');
    }
    if (e.target.dataset.act === 'del') {
      if (!confirm('Delete this category? Its articles will remain but have no category.')) return;
      const { error } = await sb.from('categories').delete().eq('id', id);
      if (error) return toast(error.message, true);
      toast('Deleted'); catsView();
    }
  };
}

const instaView = id => instaMaker($('#view'), id, { sb, toast, esc });

// ── comments moderation ─────────────────────────────────────
async function commentsView() {
  const v = $('#view'); v.innerHTML = '<p class="muted">Loading…</p>';
  const { data, error } = await sb.from('comments').select('id,author_name,body,status,created_at,article:articles(title,slug)').order('created_at', { ascending: false }).limit(200);
  if (error) return toast(error.message, true);
  v.innerHTML = `<div class="panel"><h2 style="margin-bottom:6px">Comments</h2>
    <p class="muted">Newest first. <b>Hide</b> keeps it out of public view (the writer still sees it); <b>Delete</b> removes it for good.</p>
    <table><thead><tr><th>Comment</th><th>On article</th><th>When</th><th>Status</th><th></th></tr></thead><tbody>
    ${data.map(c => `<tr data-id="${c.id}"><td><b>${esc(c.author_name)}</b><div style="max-width:440px;white-space:pre-wrap">${esc(c.body)}</div></td>
      <td>${c.article ? `<a href="/article/${encodeURIComponent(c.article.slug)}#comments" target="_blank">${esc(c.article.title)}</a>` : '—'}</td>
      <td class="muted">${fmt(c.created_at)}</td><td><span class="pill ${c.status === 'visible' ? 'p-published' : 'p-draft'}">${c.status}</span></td>
      <td style="white-space:nowrap"><button class="btn ghost sm" data-act="toggle">${c.status === 'visible' ? 'Hide' : 'Show'}</button> <button class="btn danger sm" data-act="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No comments yet.</td></tr>'}
    </tbody></table></div>`;
  v.onclick = async e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return; const id = +tr.dataset.id;
    if (e.target.dataset.act === 'toggle') {
      const hide = e.target.textContent === 'Hide';
      const { error } = await sb.from('comments').update({ status: hide ? 'hidden' : 'visible' }).eq('id', id);
      if (error) return toast(error.message, true);
      commentsView();
    }
    if (e.target.dataset.act === 'del') {
      if (!confirm('Delete this comment permanently?')) return;
      const { error } = await sb.from('comments').delete().eq('id', id);
      if (error) return toast(error.message, true);
      tr.remove(); toast('Deleted');
    }
  };
}

// ── newsletter subscribers ──────────────────────────────────
async function subsView() {
  const v = $('#view'); v.innerHTML = '<p class="muted">Loading…</p>';
  const { data, error, count } = await sb.from('subscribers').select('id,email,confirmed,created_at,last_sent_at', { count: 'exact' }).order('created_at', { ascending: false }).limit(500);
  if (error) return toast(error.message, true);
  const confirmed = data.filter(s => s.confirmed).length;
  v.innerHTML = `<div class="stats"><div class="stat"><b>${confirmed}</b><span>Confirmed subscribers</span></div><div class="stat"><b>${(count || 0) - confirmed}</b><span>Waiting to confirm</span></div></div>
    <div class="panel"><h2 style="margin-bottom:6px">Newsletter subscribers</h2>
    <p class="muted">The top-stories email goes out every morning at about 6:50 am IST to confirmed subscribers. Free Brevo plan: 300 emails a day.</p>
    <table><thead><tr><th>Email</th><th>Status</th><th>Joined</th><th>Last email</th><th></th></tr></thead><tbody>
    ${data.map(s => `<tr data-id="${s.id}"><td>${esc(s.email)}</td><td><span class="pill ${s.confirmed ? 'p-published' : 'p-draft'}">${s.confirmed ? 'confirmed' : 'pending'}</span></td>
      <td class="muted">${fmt(s.created_at)}</td><td class="muted">${fmt(s.last_sent_at)}</td><td><button class="btn danger sm" data-act="del">Remove</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No subscribers yet.</td></tr>'}
    </tbody></table></div>`;
  v.onclick = async e => {
    if (e.target.dataset.act !== 'del') return;
    const tr = e.target.closest('tr');
    if (!confirm('Remove this subscriber?')) return;
    const { error } = await sb.from('subscribers').delete().eq('id', +tr.dataset.id);
    if (error) return toast(error.message, true);
    tr.remove(); toast('Removed');
  };
}

boot().catch(e => { console.error(e); app.innerHTML = `<p class="empty">Admin could not load: ${esc(e.message)}. Check SUPABASE_URL and key in /assets/js/config.js.</p>`; });

// ── newspaper editor ────────────────────────────────────────
// The newspaper (globalpulse.co.in/newspaper + the morning Instagram post) is picked automatically.
// Here an editor can remove, add or reorder stories and choose the lead (No. 1), then save.
// A saved edition replaces the automatic pick for that day; "Back to automatic" deletes it.
async function paperView(day) {
  const v = $('#view');
  const key = day || todayKey();
  v.innerHTML = '<p class="muted">Loading the newspaper…</p>';
  let ed, pool;
  try {
    ed = await loadEdition(sb, key);
    pool = ed.pool || await dayStories(sb, key);
  } catch (e) { return toast(e.message, true); }
  let list = [...ed.items];
  const auto = () => pickEdition(pool, PAPER_SIZE);

  const render = () => {
    const inIds = new Set(list.map(a => a.id));
    const q = ($('#npq')?.value || '').trim().toLowerCase();
    const extra = pool.filter(a => !inIds.has(a.id) && (!q || a.title.toLowerCase().includes(q))).slice(0, 40);
    v.innerHTML = `
    <div class="panel">
      <div class="row" style="justify-content:space-between">
        <div><h2 style="margin:0 0 4px">Newspaper</h2>
          <span class="muted">${ed.edited ? `✏️ Edited version saved ${fmt(ed.updatedAt)}` : '⚙️ Picked automatically — change anything and press Save'}</span></div>
        <div class="row">
          <label style="margin:0">Edition <input type="date" id="npday" value="${key}" max="${todayKey()}" min="2026-12-13" style="width:auto"></label>
          <a class="btn ghost" href="/newspaper${key === todayKey() ? '' : '?date=' + key}" target="_blank">Preview ↗</a>
          <button class="btn ghost" id="npauto">Back to automatic</button>
          <button class="btn" id="npsave">💾 Save edition</button>
        </div>
      </div>
      <p class="muted" style="margin:10px 0 0">No. 1 is the lead story (shown big with its photo). The website shows the saved edition at once.
        The Instagram newspaper post goes out every morning at about 8:23 — edit today's edition before then for Instagram to use it.</p>
    </div>
    <div class="grid2">
      <div class="panel">
        <h3 style="margin:0 0 10px">In the newspaper (${list.length}/${PAPER_SIZE})</h3>
        <table id="nplist"><tbody>${list.map((a, i) => `
          <tr data-i="${i}">
            <td style="width:34px;font:700 20px var(--serif);color:${i ? 'var(--muted)' : '#f59e0b'}">${i + 1}</td>
            <td><div class="t">${esc(a.title)}</div><span class="muted">${esc(a.category?.name || '—')} · ${fmt(a.published_at)}${i === 0 && !a.cover_image ? ' · <b style="color:#fca5a5">no photo — pick a lead with a photo</b>' : ''}</span></td>
            <td style="white-space:nowrap;text-align:right">
              ${i ? '<button class="btn ghost sm" data-act="lead" title="Make this the lead story">★ Lead</button>' : '<span class="muted" style="margin-right:6px">Lead</span>'}
              <button class="btn ghost sm" data-act="up" ${i ? '' : 'disabled'} title="Move up">↑</button>
              <button class="btn ghost sm" data-act="down" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button>
              <button class="btn danger sm" data-act="rm" title="Remove from the newspaper">✕</button>
            </td></tr>`).join('') || '<tr><td class="muted">No stories — add some from the right.</td></tr>'}</tbody></table>
      </div>
      <div class="panel">
        <h3 style="margin:0 0 10px">Add a story</h3>
        <input type="text" id="npq" placeholder="Search this day's stories…" value="${esc(q)}">
        <table id="nppool" style="margin-top:10px"><tbody>${extra.map(a => `
          <tr data-id="${a.id}"><td><div class="t">${esc(a.title)}</div><span class="muted">${esc(a.category?.name || '—')} · ${fmt(a.published_at)}${a.cover_image ? '' : ' · no photo'}</span></td>
          <td style="text-align:right"><button class="btn sm" data-act="add" ${list.length >= 20 ? 'disabled' : ''}>+ Add</button></td></tr>`).join('') || '<tr><td class="muted">No more stories for this day.</td></tr>'}</tbody></table>
      </div>
    </div>`;
    const qi = $('#npq'); if (paperView.typing) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
    qi.oninput = () => { paperView.typing = true; render(); };
    qi.onblur = () => { paperView.typing = false; };
    $('#npday').onchange = e => go('paper', e.target.value);
    $('#nplist').onclick = e => {
      const act = e.target.dataset.act, tr = e.target.closest('tr[data-i]'); if (!act || !tr) return;
      const i = +tr.dataset.i;
      if (act === 'rm') list.splice(i, 1);
      if (act === 'up') [list[i - 1], list[i]] = [list[i], list[i - 1]];
      if (act === 'down') [list[i + 1], list[i]] = [list[i], list[i + 1]];
      if (act === 'lead') list.unshift(list.splice(i, 1)[0]);
      render();
    };
    $('#nppool').onclick = e => {
      if (e.target.dataset.act !== 'add') return;
      const a = pool.find(x => String(x.id) === e.target.closest('tr').dataset.id);
      if (a) { list.push(a); render(); }
    };
    $('#npsave').onclick = async () => {
      if (list.length < 4) return toast('Keep at least 4 stories in the newspaper.', true);
      const { error } = await sb.from('newspaper_editions').upsert({ day: key, article_ids: list.map(a => a.id), updated_at: new Date().toISOString(), updated_by: user.id });
      if (error) return toast(error.message, true);
      toast('Newspaper saved — the website shows it now');
      ed = { ...ed, edited: true, updatedAt: new Date().toISOString() }; render();
    };
    $('#npauto').onclick = async () => {
      if (!confirm('Go back to the automatic newspaper for this day? Your edits for this day will be removed.')) return;
      const { error } = await sb.from('newspaper_editions').delete().eq('day', key);
      if (error) return toast(error.message, true);
      list = auto(); ed = { ...ed, edited: false }; render(); toast('Back to automatic');
    };
  };
  render();
}

// ── ✨ Write with Claude ────────────────────────────────────
// Claude researches the topic on the web (GitHub Actions, 1–4 min) and saves an Explainer as a DRAFT with a photo.
async function writeView() {
  const v = $('#view');
  const { data: recent } = await sb.from('articles').select('id,title,status,created_at').eq('source_name', 'GlobalPulse Explainer').order('created_at', { ascending: false }).limit(8);
  v.innerHTML = `<div class="grid2">
    <div class="panel">
      <h2 style="margin-bottom:6px">✨ Write with Claude</h2>
      <p class="muted">Claude researches the topic on the web, writes an explainer (650–950 words, key points, sources) and finds a cover photo online.
      It is saved as a <b>draft</b>: read it, edit, then click Publish. Auto-publish keeps running every hour as normal.</p>
      <label>Topic</label><input type="text" id="cwTopic" placeholder="e.g. How forest clearance works on PARIVESH, explained" maxlength="500">
      <label>Your own notes <span class="muted">(optional — your first-hand knowledge makes it truly original)</span></label>
      <textarea id="cwNotes" rows="6" placeholder="Points you know from experience, what readers usually get wrong, local details…"></textarea>
      <button class="btn" id="cwGo" style="margin-top:10px">✨ Write</button>
      <p class="muted" id="cwMsg" style="margin-top:12px"></p>
    </div>
    <div class="panel"><h3 style="margin-bottom:10px">Recent explainers</h3>
      <table>${(recent || []).map(a => `<tr><td><a href="#" data-edit="${a.id}">${esc(a.title)}</a></td><td style="text-align:right"><span class="muted">${a.status}</span></td></tr>`).join('') || '<tr><td class="muted">None yet</td></tr>'}</table>
    </div></div>`;
  v.onclick = e => { const id = e.target.closest('[data-edit]')?.dataset.edit; if (id) { e.preventDefault(); go('edit', +id); } };
  const call = async body => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch('/api/claude-write', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { throw new Error(`Server error ${r.status}`); }
    if (!r.ok) throw new Error(j.error || r.status); return j;
  };
  $('#cwGo').onclick = async () => {
    const b = $('#cwGo'), msg = $('#cwMsg'), topic = $('#cwTopic').value.trim();
    if (topic.length < 5) return toast('Write a topic first', true);
    b.disabled = true; b.textContent = 'Working…';
    const request_id = `w${Date.now()}`;
    try {
      await call({ step: 'queue', topic, notes: $('#cwNotes').value, request_id });
      for (let i = 0; i < 100; i++) {
        await new Promise(r => setTimeout(r, 6000));
        const s = await call({ step: 'status', request_id }).catch(() => ({ done: false }));
        if (!s.done) { msg.textContent = `${s.step || 'Working…'} (${Math.round((i + 1) * 6 / 60 * 10) / 10} min)`; continue; }
        if (!s.ok) throw new Error(s.error || 'Failed');
        msg.innerHTML = `✓ Draft ready: <b>${esc(s.title)}</b>${s.cover ? '' : ' (no photo found — add one in the editor)'} <button class="btn sm" id="cwOpen">Open draft to review</button>`;
        $('#cwOpen').onclick = () => go('edit', s.id); toast('Explainer draft ready');
        b.disabled = false; b.textContent = '✨ Write'; return;
      }
      throw new Error('Still running after 10 minutes — check Articles → Drafts later');
    } catch (e) { msg.textContent = ''; toast('Write with Claude: ' + e.message, true); }
    b.disabled = false; b.textContent = '✨ Write';
  };
}

// ── 🎬 Reels ───────────────────────────────────────────────
// The daily "Top 5 News Today" Reel (GitHub workflow reel.yml, about 1 PM). Make a preview or post one now.
async function reelsView() {
  const v = $('#view');
  const call = async body => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch('/api/reel', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { throw new Error(`Server error ${r.status}`); }
    if (!r.ok) throw new Error(j.error || r.status); return j;
  };
  v.innerHTML = `<div class="grid2">
    <div class="panel">
      <h2 style="margin-bottom:6px">🎬 Instagram Reels</h2>
      <p class="muted">A ~38-second <b>"Top 5 News Today"</b> video (today's 5 biggest stories with photos, headlines and music) is made and
      posted to @globalpulse.in_ automatically <b>every day at about 1:07 PM</b>. You can also make one yourself:</p>
      <div class="row" style="gap:10px;margin-top:12px;flex-wrap:wrap">
        <button class="btn ghost" id="rvPrev">👁 Make preview (not posted)</button>
        <button class="btn" id="rvPost">📤 Post a Reel now</button>
      </div>
      <p class="muted" id="rvMsg" style="margin-top:12px"></p>
      <div id="rvVideo" style="margin-top:12px"></div>
    </div>
    <div class="panel"><h3 style="margin-bottom:10px">Recent Reels</h3><div id="rvHist" class="muted">Loading…</div></div>
  </div>
  <div class="panel" style="margin-top:20px">
    <h2 style="margin-bottom:6px">🎵 Sound — music & AI news voice</h2>
    <p class="muted">Choose before you preview or post. Press ▶ to listen. "Save as daily default" sets the sound of the automatic 1 PM Reel.</p>
    <div class="grid2" style="margin-top:12px;align-items:start">
      <div><label>Music</label><div id="sMusic"></div></div>
      <div><label>AI voice (reads the headlines)</label><div id="sVoice"></div></div>
    </div>
    <div class="row" style="gap:10px;margin-top:12px;align-items:center"><button class="btn ghost" id="sSave">💾 Save as daily default</button><span class="muted" id="sNow"></span></div>
  </div>
  <div class="panel" style="margin-top:20px">
    <h2 style="margin-bottom:6px">✂️ Make your own Reel</h2>
    <p class="muted">Pick 2–8 stories, put them in order, edit the words shown on each slide, then preview and post. (A manual Reel doesn't stop the daily 1 PM Reel.)</p>
    <div class="grid2" style="margin-top:12px;align-items:start">
      <div>
        <label>Opening title <span class="muted">(shown under "TOP n")</span></label>
        <input type="text" id="mrHead" maxlength="28" value="NEWS TODAY" placeholder="NEWS TODAY">
        <label style="margin-top:12px">Your Reel <span class="muted" id="mrCount">(0 stories)</span></label>
        <div id="mrSel" class="muted">No stories picked yet — tick stories on the right.</div>
        <div class="row" style="gap:10px;margin-top:14px;flex-wrap:wrap">
          <button class="btn ghost" id="mrPrev">👁 Preview my Reel</button>
          <button class="btn" id="mrPost">📤 Post my Reel</button>
        </div>
        <p class="muted" id="mrMsg" style="margin-top:12px"></p>
        <div id="mrVideo" style="margin-top:12px"></div>
      </div>
      <div>
        <label>Pick stories <span class="muted">(with photos)</span></label>
        <div class="row" style="gap:8px"><input type="date" id="mrDay" value="${istToday()}" max="${istToday()}" style="max-width:170px;margin:0">
        <input type="text" id="mrQ" placeholder="Search headlines…" style="flex:1;margin:0"></div>
        <div id="mrList" style="max-height:520px;overflow:auto;margin-top:8px"></div>
      </div>
    </div>
  </div>`;
  // ── sound picker ──
  const MUSICS = [['breaking', 'Breaking', 'urgent news-channel beat'], ['calm', 'Calm', 'soft pad, gentle tick'], ['upbeat', 'Upbeat', 'bright, positive beat'], ['dramatic', 'Dramatic', 'slow heavy drums, deep strings'], ['none', 'No music', '']];
  const VOICES = [['off', 'No voice', ''], ['af_heart', 'Female — American', ''], ['am_michael', 'Male — American', ''], ['bf_emma', 'Female — British', ''], ['bm_george', 'Male — British', ''], ['hf_alpha', 'Female — Indian accent', ''], ['hm_omega', 'Male — Indian accent', '']];
  const sound = { music: 'breaking', voice: 'off' };
  let player = null;
  const opts = (list, name, srcOf) => list.map(([id, label, note]) => `<label style="display:flex;align-items:center;gap:10px;padding:7px 4px;border-bottom:1px solid #1e2a44;margin:0;cursor:pointer">
      <input type="radio" name="${name}" value="${id}" style="width:auto">
      <span style="flex:1">${label}${note ? ` <span class="muted">· ${note}</span>` : ''}</span>
      ${srcOf(id) ? `<button type="button" class="btn ghost sm" data-play="${srcOf(id)}">▶</button>` : ''}</label>`).join('');
  $('#sMusic').innerHTML = opts(MUSICS, 'smusic', id => id === 'none' ? '' : `/assets/audio/music-${id}.mp3`);
  $('#sVoice').innerHTML = opts(VOICES, 'svoice', id => id === 'off' ? '' : `/assets/audio/voice-${id}.mp3`);
  const pick = () => { document.querySelectorAll('[name=smusic]').forEach(r => r.checked = r.value === sound.music); document.querySelectorAll('[name=svoice]').forEach(r => r.checked = r.value === sound.voice); };
  const sel = () => ({ music: document.querySelector('[name=smusic]:checked')?.value || 'breaking', voice: document.querySelector('[name=svoice]:checked')?.value || 'off' });
  v.addEventListener('click', e => {
    const b = e.target.closest('[data-play]'); if (!b) return; e.preventDefault();
    if (player && player.dataset.src === b.dataset.play && !player.paused) { player.pause(); b.textContent = '▶'; return; }
    if (player) { player.pause(); document.querySelectorAll('[data-play]').forEach(x => x.textContent = '▶'); }
    player = new Audio(b.dataset.play); player.dataset.src = b.dataset.play; player.play(); b.textContent = '⏸';
    player.onended = () => b.textContent = '▶';
  });
  $('#sSave').onclick = async () => {
    try { const r = await call({ step: 'sound', ...sel() }); Object.assign(sound, r.saved); $('#sNow').textContent = `Daily Reel: ${r.saved.music} music · ${r.saved.voice === 'off' ? 'no voice' : 'voice ' + r.saved.voice}`; toast('Saved as the daily default'); }
    catch (e) { toast(e.message, true); }
  };
  pick();
  const showHist = async () => {
    try {
      const { items, lastPosted, sound: saved } = await call({ step: 'history' });
      if (saved && !showHist.loaded) { Object.assign(sound, saved); pick(); showHist.loaded = true; $('#sNow').textContent = `Daily Reel: ${saved.music} music · ${saved.voice === 'off' ? 'no voice' : 'voice ' + saved.voice}`; }
      $('#rvHist').innerHTML = (lastPosted ? `<p style="margin-bottom:8px">Last posted: <b>${esc(lastPosted)}</b></p>` : '') + (items.length ? `<table>${items.map(x => `<tr><td>${esc(x.date)}</td>
        <td>${esc((x.titles || [])[0] || '')}${x.titles?.length > 1 ? ` <span class="muted">+${x.titles.length - 1} more</span>` : ''}</td>
        <td style="text-align:right;white-space:nowrap"><a href="${esc(x.url)}" target="_blank">Video</a>${x.permalink ? ` · <a href="${esc(x.permalink)}" target="_blank">Instagram ↗</a>` : ''}</td></tr>`).join('')}</table>` : 'No Reels posted yet.');
    } catch (e) { $('#rvHist').textContent = e.message; }
  };
  showHist();
  const run = async preview => {
    if (!preview && !confirm('Make today\'s Top 5 Reel and post it to Instagram @globalpulse.in_ now?')) return;
    const btns = [$('#rvPrev'), $('#rvPost')]; btns.forEach(b => b.disabled = true);
    const msg = $('#rvMsg'); $('#rvVideo').innerHTML = '';
    const request_id = `r${Date.now()}`;
    try {
      await call({ step: 'queue', preview, request_id, ...sel() });
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 6000));
        const s = await call({ step: 'status', request_id }).catch(() => ({ done: false }));
        if (!s.done) { msg.textContent = `${s.step || 'Working…'} (${(Math.round((i + 1) * 6 / 6) / 10).toFixed(1)} min)`; continue; }
        if (!s.ok) throw new Error(s.error || 'Failed');
        msg.innerHTML = s.permalink ? `✓ Posted! <a href="${esc(s.permalink)}" target="_blank">Open on Instagram ↗</a>` : `✓ ${esc(s.message || 'Done')}`;
        if (s.url) $('#rvVideo').innerHTML = `<video src="${esc(s.url)}" controls playsinline style="width:100%;max-width:300px;border-radius:12px;background:#000"></video>`;
        toast(s.permalink ? 'Reel posted' : 'Preview ready'); showHist(); break;
      }
    } catch (e) { msg.textContent = ''; toast('Reel: ' + e.message, true); }
    btns.forEach(b => b.disabled = false);
  };
  $('#rvPrev').onclick = () => run(true);
  $('#rvPost').onclick = () => run(false);

  // ── manual Reel builder ──
  let pool = [];
  const loadDay = async () => {
    const [a, b] = istRange($('#mrDay').value || istToday());
    $('#mrList').innerHTML = '<p class="muted">Loading…</p>';
    const { data } = await sb.from('articles').select('id,title,excerpt,cover_image,published_at,category:categories(name)')
      .eq('status', 'published').gte('published_at', a).lte('published_at', b).not('cover_image', 'is', null).order('published_at', { ascending: false }).limit(200);
    pool = [...picked.map(p => p.a), ...(data || []).filter(x => !picked.some(p => p.id === x.id))];   // keep picks from other days visible
    drawList();
  };
  const picked = [];
  const short = t => String(t || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0].slice(0, 160);
  const drawList = () => {
    const q = $('#mrQ').value.trim().toLowerCase();
    const rows = (pool || []).filter(a => !q || a.title.toLowerCase().includes(q)).slice(0, 80);
    $('#mrList').innerHTML = rows.map(a => `<label style="display:flex;gap:10px;align-items:center;padding:8px 4px;border-bottom:1px solid #1e2a44;margin:0;cursor:pointer">
      <input type="checkbox" data-pick="${a.id}" ${picked.some(p => p.id === a.id) ? 'checked' : ''} style="width:auto">
      <img src="${esc(a.cover_image)}" alt="" style="width:64px;height:40px;object-fit:cover;border-radius:4px;flex:none">
      <span style="font-size:14px">${esc(a.title)} <span class="muted">· ${esc(a.category?.name || '')}</span></span></label>`).join('') || '<p class="muted">No stories found.</p>';
  };
  const drawSel = () => {
    $('#mrCount').textContent = `(${picked.length} stor${picked.length === 1 ? 'y' : 'ies'}${picked.length > 8 ? ' — max 8' : ''})`;
    $('#mrSel').innerHTML = picked.length ? picked.map((p, i) => `<div style="border:1px solid #1e2a44;border-radius:8px;padding:10px;margin-bottom:8px">
      <div class="row" style="gap:6px;align-items:center"><b style="min-width:26px">#${i + 1}</b>
        <input type="text" data-f="title" data-i="${i}" value="${esc(p.title)}" maxlength="160" style="flex:1;margin:0">
        <button class="btn ghost sm" data-mv="-1" data-i="${i}" title="Move up">↑</button><button class="btn ghost sm" data-mv="1" data-i="${i}" title="Move down">↓</button><button class="btn ghost sm" data-rm="${i}" title="Remove">✕</button></div>
      <input type="text" data-f="line" data-i="${i}" value="${esc(p.line)}" maxlength="220" placeholder="One-line summary" style="margin:6px 0 0">
    </div>`).join('') : 'No stories picked yet — tick stories on the right.';
  };
  drawSel(); loadDay();
  $('#mrDay').onchange = loadDay;
  $('#mrQ').oninput = drawList;
  $('#mrList').onchange = e => {
    const id = Number(e.target.dataset.pick); if (!id) return;
    if (e.target.checked) {
      if (picked.length >= 8) { e.target.checked = false; return toast('A Reel can have up to 8 stories', true); }
      const a = pool.find(x => x.id === id); picked.push({ id, title: a.title, line: short(a.excerpt), a });
    } else picked.splice(picked.findIndex(p => p.id === id), 1);
    drawSel();
  };
  $('#mrSel').oninput = e => { const i = e.target.dataset.i, f = e.target.dataset.f; if (f) picked[i][f] = e.target.value; };
  $('#mrSel').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = Number(b.dataset.i ?? b.dataset.rm);
    if (b.dataset.rm !== undefined) picked.splice(i, 1);
    else { const j = i + Number(b.dataset.mv); if (j >= 0 && j < picked.length) [picked[i], picked[j]] = [picked[j], picked[i]]; }
    drawSel(); drawList();
  };
  const runManual = async preview => {
    if (picked.length < 2) return toast('Pick at least 2 stories', true);
    if (!preview && !confirm(`Post your ${picked.length}-story Reel to Instagram @globalpulse.in_ now?`)) return;
    const btns = [$('#mrPrev'), $('#mrPost')]; btns.forEach(b => b.disabled = true);
    const msg = $('#mrMsg'); $('#mrVideo').innerHTML = '';
    const request_id = `m${Date.now()}`;
    try {
      await call({ step: 'queue', preview, request_id, stories: picked.map(({ id, title, line }) => ({ id, title, line })), heading: $('#mrHead').value.trim(), ...sel() });
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 6000));
        const s = await call({ step: 'status', request_id }).catch(() => ({ done: false }));
        if (!s.done) { msg.textContent = `${s.step || 'Working…'} (${((i + 1) / 10).toFixed(1)} min)`; continue; }
        if (!s.ok) throw new Error(s.error || 'Failed');
        msg.innerHTML = s.permalink ? `✓ Posted! <a href="${esc(s.permalink)}" target="_blank">Open on Instagram ↗</a>` : `✓ ${esc(s.message || 'Done')}`;
        if (s.url) $('#mrVideo').innerHTML = `<video src="${esc(s.url)}" controls playsinline style="width:100%;max-width:300px;border-radius:12px;background:#000"></video>`;
        toast(s.permalink ? 'Reel posted' : 'Preview ready'); showHist(); break;
      }
    } catch (e) { msg.textContent = ''; toast('Reel: ' + e.message, true); }
    btns.forEach(b => b.disabled = false);
  };
  $('#mrPrev').onclick = () => runManual(true);
  $('#mrPost').onclick = () => runManual(false);
}
