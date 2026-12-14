import { ruleContent, buildCaption } from './ig-text.js';
// Instagram post maker: turns a story into a GlobalPulse-style image (post 4:5, square, or story 9:16)
// plus a ready caption. Used by the admin panel (and the Claude preview).
export const FORMATS = { post: [1080, 1350, 'Post 4:5'], square: [1080, 1080, 'Square 1:1'], story: [1080, 1920, 'Story 9:16'] };

const NAVY = '#0b1f3a', BLUE = '#007bff', RED = '#e53935';

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('image failed')); i.src = src; });
}

// Wrap text into lines that fit maxW; shrink the font until it fits maxLines
function fitText(ctx, text, maxW, maxLines, start, min, font) {
  for (let size = start; size >= min; size -= 2) {
    ctx.font = font(size);
    const words = text.split(/\s+/); const lines = []; let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW) line = t; else { if (line) lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) return { size, lines };
  }
  ctx.font = font(min);
  const words = text.split(/\s+/); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width <= maxW) line = t; else { lines.push(line); line = w; } }
  lines.push(line);
  const cut = lines.slice(0, maxLines); cut[maxLines - 1] = cut[maxLines - 1].replace(/\s*\S*$/, '') + '…';
  return { size: min, lines: cut };
}

// opts: { title, excerpt, category:{name,color}, breaking, showSummary, format, photo (Image|null), logo (Image|null),
//         mode: 'brief' | 'detail' (Instagram carousel slides), points: [..] (detail slide), slideNote }
export function drawPost(canvas, o) {
  const [W, H] = FORMATS[o.format] || FORMATS.post;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const detail = o.mode === 'detail';
  const photoH = Math.round(H * (detail ? 0.36 : o.mode === 'brief' ? 0.56 : o.format === 'story' ? 0.52 : o.format === 'square' ? 0.5 : 0.56));

  // background + photo (cover-fit)
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, H);
  if (o.photo) {
    const r = Math.max(W / o.photo.width, photoH / o.photo.height);
    const w = o.photo.width * r, h = o.photo.height * r;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, photoH); ctx.clip();          // keep tall photos inside the photo area
    ctx.drawImage(o.photo, (W - w) / 2, (photoH - h) * 0.4, w, h);
    ctx.restore();
  } else {
    const g = ctx.createLinearGradient(0, 0, W, photoH);
    g.addColorStop(0, o.category?.color || BLUE); g.addColorStop(1, NAVY);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, photoH);
  }
  // fade photo into navy
  const fade = ctx.createLinearGradient(0, photoH * 0.8, 0, photoH + 2);
  fade.addColorStop(0, 'rgba(11,31,58,0)'); fade.addColorStop(1, NAVY);
  ctx.fillStyle = fade; ctx.fillRect(0, 0, W, photoH + 2);
  // top shade for the logo
  const top = ctx.createLinearGradient(0, 0, 0, 160);
  top.addColorStop(0, 'rgba(6,14,30,.5)'); top.addColorStop(1, 'rgba(6,14,30,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 160);

  const pad = 72;
  if (o.logo) { const lh = 64, lw = o.logo.width * lh / o.logo.height; ctx.drawImage(o.logo, pad, 56, lw, lh); }
  else { ctx.fillStyle = '#fff'; ctx.font = '800 54px Inter8, Inter, sans-serif'; ctx.textBaseline = 'top'; ctx.fillText('GlobalPulse', pad, 60); }

  // banner top-right: BREAKING NEWS, or BRIEF / IN DETAIL on carousel slides
  const banner = o.breaking && !detail ? ['BREAKING NEWS', RED] : o.mode === 'brief' ? ['BRIEF', BLUE] : detail ? ['IN DETAIL', BLUE] : null;
  if (banner) {
    ctx.font = '800 34px Inter8, Inter, sans-serif'; ctx.textBaseline = 'middle';
    const t = banner[0], tw = ctx.measureText(t).width + 56;
    ctx.fillStyle = banner[1]; ctx.fillRect(W - pad - tw, 60, tw, 60);
    ctx.fillStyle = '#fff'; ctx.fillText(t, W - pad - tw + 28, 91);
  }
  // text block
  let y = photoH + (o.format === 'story' ? 10 : 0);
  if (o.category) {
    ctx.font = '800 30px Inter8, Inter, sans-serif'; ctx.textBaseline = 'middle';
    const label = o.category.name.toUpperCase(), cw = ctx.measureText(label).width + 40;
    ctx.fillStyle = o.category.color || BLUE; ctx.fillRect(pad, y - 30, cw, 56);
    ctx.fillStyle = '#fff'; ctx.fillText(label, pad + 20, y - 1);
    y += 60;
  }
  const textW = W - pad * 2;
  const bottomReserve = 156;

  if (detail) {
    // headline (smaller), summary, key points
    const head = fitText(ctx, o.title || '', textW, 3, 54, 40, s => `700 ${s}px "Playfair Display", Georgia, serif`);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'top'; ctx.font = `700 ${head.size}px "Playfair Display", Georgia, serif`;
    const lh = Math.round(head.size * 1.18);
    head.lines.forEach((l, i) => ctx.fillText(l, pad, y + i * lh));
    y += head.lines.length * lh + 24;
    const points = (o.points || []).filter(Boolean).slice(0, 4);
    const pointsH = points.length ? 50 + points.length * 72 : 0;
    const sumRoom = H - bottomReserve - y - pointsH - 20;
    if (o.excerpt && sumRoom > 60) {
      const sum = fitText(ctx, o.excerpt, textW, Math.max(1, Math.floor(sumRoom / 44)), 32, 28, s => `400 ${s}px Inter4, Inter, sans-serif`);
      ctx.fillStyle = '#c7d3e3'; ctx.font = `400 ${sum.size}px Inter4, Inter, sans-serif`;
      sum.lines.forEach((l, i) => ctx.fillText(l, pad, y + i * sum.size * 1.4));
      y += sum.lines.length * sum.size * 1.4 + 26;
    }
    if (points.length) {
      ctx.fillStyle = '#4da3ff'; ctx.font = '800 28px Inter8, Inter, sans-serif'; ctx.textBaseline = 'top';
      ctx.fillText('KEY POINTS', pad, y); y += 50;
      const step = Math.min(96, (H - bottomReserve - y) / points.length);
      points.forEach((p, i) => {
        const py = y + i * step;
        ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(pad + 10, py + 18, 9, 0, Math.PI * 2); ctx.fill();
        const f = fitText(ctx, p, textW - 40, 2, 31, 25, s => `600 ${s}px Inter6, Inter, sans-serif`);
        ctx.fillStyle = '#fff'; ctx.font = `600 ${f.size}px Inter6, Inter, sans-serif`; ctx.textBaseline = 'top';
        f.lines.forEach((l, k) => ctx.fillText(l, pad + 36, py + k * f.size * 1.2));
      });
    }
  } else {
    const showSum = (o.showSummary || o.mode === 'brief') && o.excerpt;
    const room = H - y - bottomReserve - (showSum ? 150 : 0);
    const maxLines = Math.max(o.mode === 'brief' ? 3 : 2, Math.floor(room / 84));
    const head = fitText(ctx, o.title || '', textW, Math.min(maxLines, 6), o.format === 'story' ? 92 : 80, 50, s => `700 ${s}px "Playfair Display", Georgia, serif`);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
    ctx.font = `700 ${head.size}px "Playfair Display", Georgia, serif`;
    const lh = Math.round(head.size * 1.18);
    head.lines.forEach((l, i) => ctx.fillText(l, pad, y + i * lh));
    y += head.lines.length * lh + 26;
    if (showSum) {
      const fitLines = Math.max(1, Math.min(3, Math.floor((H - bottomReserve - 14 - y) / (30 * 1.4))));   // never run into the footer
      const sum = fitText(ctx, o.excerpt, textW, fitLines, 36, 30, s => `400 ${s}px Inter4, Inter, sans-serif`);
      ctx.fillStyle = '#c7d3e3'; ctx.font = `400 ${sum.size}px Inter4, Inter, sans-serif`;
      sum.lines.forEach((l, i) => ctx.fillText(l, pad, y + i * sum.size * 1.4));
    }
  }

  // footer bar: round profile logo + handle + website (left), slide note (right)
  const fy = H - 116, cy = fy + 58;
  ctx.fillStyle = BLUE; ctx.fillRect(0, H - 8, W, 8);
  ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad, fy); ctx.lineTo(W - pad, fy); ctx.stroke();
  let tx = pad;
  if (o.footLogo) {
    const r = 36;
    ctx.save(); ctx.beginPath(); ctx.arc(pad + r, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(o.footLogo, pad, cy - r, r * 2, r * 2); ctx.restore();
    ctx.strokeStyle = 'rgba(77,163,255,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pad + r, cy, r + 1, 0, Math.PI * 2); ctx.stroke();
    tx = pad + r * 2 + 18;
  }
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = '700 30px Inter7, Inter, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText('@globalpulse.in_', tx, cy - 16);
  ctx.font = '600 24px Inter6, Inter, sans-serif'; ctx.fillStyle = '#4da3ff'; ctx.fillText('globalpulse.co.in', tx, cy + 18);
  const note = o.slideNote || (o.format === 'story' ? 'Full story: link in bio' : 'Full story · link in bio');
  ctx.font = '700 28px Inter7, Inter, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
  ctx.fillText(note, W - pad, cy); ctx.textAlign = 'left';
}

export function caption(a) {
  const cat = a.category?.name || 'News';
  const tags = ['#GlobalPulse', `#${cat.replace(/\W/g, '')}`, '#IndiaNews', '#News', '#NewsUpdate', '#Trending'];
  if (/bengaluru|bangalore|karnataka/i.test(a.title + ' ' + (a.excerpt || ''))) tags.push('#Bengaluru', '#Karnataka');
  if (a.breaking) tags.unshift('#BreakingNews');
  return `${a.breaking ? '🔴 BREAKING\n' : ''}${a.title}\n\n${(a.excerpt || '').trim()}\n\n🔗 Full story: link in bio · globalpulse.co.in${a.source ? `\nSource: ${a.source}` : ''}\n\n${[...new Set(tags)].join(' ')}`;
}

// ── admin tab: Instagram post maker (Brief + In detail carousel, same as the automatic posts) ──
export async function instaView(view, articleId, { sb, toast, esc }) {
  view.innerHTML = '<p class="muted">Loading…</p>';
  const SEL = 'id,title,excerpt,content,cover_image,is_breaking,source_name,source_url,category:categories(name,slug,color)';
  const { data: list, error } = await sb.from('articles').select(SEL).eq('status', 'published').order('published_at', { ascending: false }).limit(60);
  if (error) return toast(error.message, true);
  let a = list.find(x => x.id === articleId) || list[0];
  if (articleId && !list.find(x => x.id === articleId)) {
    const { data } = await sb.from('articles').select(SEL).eq('id', articleId).maybeSingle();
    if (data) { list.unshift(data); a = data; }
  }
  if (!a) { view.innerHTML = '<div class="panel">No published stories yet.</div>'; return; }

  view.innerHTML = `<div class="grid2">
    <div class="panel" style="background:#060a14">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div><p class="muted" style="margin:0 0 6px">1 · Brief</p><canvas id="igBrief" style="width:100%;height:auto;border-radius:6px"></canvas></div>
        <div><p class="muted" style="margin:0 0 6px">2 · In detail</p><canvas id="igDetail" style="width:100%;height:auto;border-radius:6px"></canvas></div>
      </div>
    </div>
    <div>
      <div class="panel">
        <h2 style="margin-bottom:6px">Instagram post (Brief + In detail)</h2>
        <label for="igStory" style="margin-top:6px">Story</label>
        <select id="igStory">${list.map(x => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.title.slice(0, 90))}</option>`).join('')}</select>
        <label for="igTitle">Headline on the images (edit to shorten)</label>
        <textarea id="igTitle" style="min-height:60px"></textarea>
        <label for="igBriefText">Brief line (image 1)</label>
        <textarea id="igBriefText" style="min-height:60px"></textarea>
        <label for="igSummaryText">Summary (image 2)</label>
        <textarea id="igSummaryText" style="min-height:80px"></textarea>
        <label for="igPoints">Key points (image 2) — one per line, up to 4</label>
        <textarea id="igPoints" style="min-height:90px"></textarea>
        <label class="chk"><input type="checkbox" id="igBreaking"> "Breaking news" banner</label>
        <label for="igPhoto">Different photo (optional)</label>
        <input type="file" id="igPhoto" accept="image/*">
        <p class="muted" id="igNote" style="margin-top:8px"></p>
        <div class="row" style="margin-top:16px"><button class="btn" id="igPost">📤 Post to Instagram</button><button class="btn ghost" id="igDownload">⬇ Download images</button></div>
        <p class="muted" id="igStatus" style="margin-top:8px"></p>
      </div>
      <div class="panel">
        <label for="igCaption" style="margin-top:0">Caption</label>
        <textarea id="igCaption" style="min-height:190px"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn ghost" id="igCopy">Copy caption</button></div>
      </div>
    </div></div>`;

  const $ = s => view.querySelector(s);
  const cBrief = $('#igBrief'), cDetail = $('#igDetail');
  let photo = null, logo = null, footLogo = null;
  try { logo = await loadImg('/assets/img/logo-light.png'); } catch {}
  try { footLogo = await loadImg('/assets/img/ig-logo-round.png'); } catch {}
  try { await Promise.all([document.fonts.load('700 80px "Playfair Display"'), document.fonts.load('800 30px Inter'), document.fonts.load('400 30px Inter')]); } catch {}

  async function loadPhoto(url) {
    photo = null; $('#igNote').textContent = '';
    if (url) {
      try {
        if (url.includes('/storage/v1/object/public/')) photo = await loadImg(url);         // your own uploads / saved AI photos
        else {                                                                              // news-site photo → fetched through our server
          const { data: { session } } = await sb.auth.getSession();
          const r = await fetch(`/api/img-proxy?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
          if (!r.ok) throw new Error(r.status);
          photo = await loadImg(URL.createObjectURL(await r.blob()));
        }
      } catch {}
    }
    if (!photo) $('#igNote').textContent = "⚠ This story's photo couldn't be loaded — upload a photo above before posting (posts never go out without one).";
  }
  const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 4);
  const draw = () => {
    const base = { category: a.category, breaking: $('#igBreaking').checked, photo, logo, footLogo, format: 'post', title: $('#igTitle').value.trim() };
    drawPost(cBrief, { ...base, mode: 'brief', excerpt: $('#igBriefText').value.trim(), slideNote: 'Swipe for details  →' });
    drawPost(cDetail, { ...base, mode: 'detail', excerpt: $('#igSummaryText').value.trim(), points: lines($('#igPoints').value) });
  };
  const fill = async () => {
    const c = ruleContent(a);
    $('#igTitle').value = c.headline; $('#igBriefText').value = c.brief; $('#igSummaryText').value = c.summary;
    $('#igPoints').value = c.highlights.join('\n'); $('#igBreaking').checked = !!a.is_breaking;
    $('#igCaption').value = buildCaption(a, c);
    await loadPhoto(a.cover_image); draw();
  };
  $('#igStory').onchange = async () => { a = list.find(x => x.id === +$('#igStory').value); await fill(); };
  ['#igTitle', '#igBriefText', '#igSummaryText', '#igPoints', '#igBreaking'].forEach(s => $(s).addEventListener('input', draw));
  $('#igPhoto').onchange = async e => { const f = e.target.files[0]; if (!f) return; photo = await loadImg(URL.createObjectURL(f)); $('#igNote').textContent = ''; draw(); };
  const blobOf = (cv, type = 'image/jpeg') => new Promise(r => cv.toBlob(r, type, 0.92));
  $('#igDownload').onclick = async () => {
    for (const [cv, n] of [[cBrief, 1], [cDetail, 2]]) {
      const b = await blobOf(cv, 'image/png');
      if (!b) return toast('Could not create the images — try uploading the photo instead.', true);
      const link = document.createElement('a'); link.href = URL.createObjectURL(b); link.download = `globalpulse-${a.id}-${n}.png`; link.click();
    }
    toast('2 images downloaded');
  };
  $('#igPost').onclick = async () => {
    if (!photo) return toast('Add a photo first — posts never go out without one.', true);
    if (!confirm('Publish these 2 images (Brief + In detail) and the caption to Instagram @globalpulse.in_ now?')) return;
    const btn = $('#igPost'); btn.disabled = true; const status = t => { $('#igStatus').textContent = t; };
    try {
      status('Uploading images…');
      const urls = [];
      for (const [cv, n] of [[cBrief, 1], [cDetail, 2]]) {
        const blob = await blobOf(cv);
        if (!blob) throw new Error('Could not create the images — try uploading the photo instead.');
        const key = `ig/${a.id}-${Date.now()}-${n}.jpg`;
        const up = await sb.storage.from('covers').upload(key, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        urls.push(sb.storage.from('covers').getPublicUrl(key).data.publicUrl);
      }
      const { data: { session } } = await sb.auth.getSession();
      const call = async body => {
        const r = await fetch('/api/instagram-publish', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
        const txt = await r.text(); let j;
        try { j = JSON.parse(txt); } catch { j = { error: 'The server took too long to answer', retry: true }; }   // Netlify's time-limit page
        if (!r.ok) { const e = new Error(j.error || r.status); e.retry = !!j.retry; throw e; }
        return j;
      };
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const children = [];
      for (const [i, u] of urls.entries()) {                 // one slide per request, retried if Instagram is slow
        for (let t = 1; ; t++) {
          status(`Sending image ${i + 1} of ${urls.length} to Instagram${t > 1 ? ` (try ${t})` : ''}…`);
          try { children.push((await call({ step: 'item', image_url: u })).id); break; }
          catch (e) { if (!e.retry || t >= 4) throw new Error(e.retry ? 'Instagram is having trouble fetching the images right now — please try again in a few minutes.' : e.message); await wait(5000); }
        }
      }
      let carousel = null, res = null;
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 2000));
        res = await call({ step: 'publish', children, carousel, caption: $('#igCaption').value, article_id: a.id }).catch(e => { if (e.retry) return { wait: true, carousel }; throw e; });
        if (res.ok) break;
        carousel = res.carousel || carousel; status('Instagram is processing the images…');
      }
      if (!res?.ok) throw new Error('Instagram took too long — check the account in a minute before trying again.');
      $('#igStatus').innerHTML = res.permalink ? `Posted! <a href="${esc(res.permalink)}" target="_blank" style="color:#4da3ff">Open on Instagram</a>` : 'Posted to Instagram!';
      toast('Posted to Instagram');
    } catch (e) { status('Not posted: ' + e.message); toast('Instagram post failed', true); }
    btn.disabled = false;
  };
  $('#igCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#igCaption').value); toast('Caption copied'); }
    catch { $('#igCaption').select(); toast('Select-all done — press Ctrl+C / long-press to copy'); }
  };
  await fill();
}
