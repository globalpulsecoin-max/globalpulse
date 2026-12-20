// Daily news Reel — "Top 5 News Today" as a ~35 second vertical video (1080×1920, 30 fps) for Instagram Reels.
// Scenes: intro → 5 stories (photo with slow zoom, rank, headline, one-line summary) → follow card.
// Each scene is drawn frame by frame with canvas and encoded with ffmpeg; scenes are joined and a soft
// generated music bed is added (REEL_MUSIC=0 for a silent video).
// Runs on GitHub Actions (reel.yml). Posts once a day (app_settings 'ig_reel_date'); REEL_FORCE=1 posts again.
// REEL_DRY_RUN=1 → renders and uploads the video to storage for preview only (not posted).
// REEL_LOCAL=sample.json → render from a local sample file (design check, no database or internet).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IG_ACCESS_TOKEN, REEL_DRY_RUN = '', REEL_FORCE = '', REEL_LOCAL = '', REEL_MUSIC = '1', REEL_OUT = '', REQUEST_ID = '' } = process.env;
const W = 1080, H = 1920, FPS = 30;
// Manual Reels (Admin → Reels → "Make your own Reel"): REEL_STORIES = JSON [{id, title, line}] in order, REEL_HEADING = opening title
let manual = []; try { manual = JSON.parse(process.env.REEL_STORIES || '[]'); } catch {}
manual = Array.isArray(manual) ? manual.filter(x => x && x.id).slice(0, 8) : [];
const IS_MANUAL = manual.length > 0;
let N = IS_MANUAL ? manual.length : 5;
const HEADING = String(process.env.REEL_HEADING || '').trim().toUpperCase().slice(0, 28) || 'NEWS TODAY';
const NAVY = '#0b1f3a', RED = '#d62828', BLUE = '#1f6feb';
const IST = 'Asia/Kolkata';
let db;
const rid = REQUEST_ID.replace(/\W/g, '');
const setting = (key, value) => db?.from('app_settings').upsert({ key, value: JSON.stringify(value), updated_at: new Date().toISOString() });
const step = async msg => { console.log('…', msg); if (rid) await setting(`reel_req_${rid}`, { done: false, step: msg }); };
// ends the run; the admin page (Admin → Reels) reads the result from app_settings 'reel_req_<id>'
const finish = async res => {
  console.log(res.ok ? (res.permalink ? `✓ Reel posted: ${res.permalink}` : `✓ ${res.message || 'Done'}`) : res.error);
  if (rid) await setting(`reel_req_${rid}`, { done: true, ...res, at: new Date().toISOString() });
  process.exit(0);
};
const stop = m => finish({ ok: false, error: m });
process.on('unhandledRejection', e => finish({ ok: false, error: String(e?.message || e).slice(0, 300) }));
process.on('uncaughtException', e => finish({ ok: false, error: String(e?.message || e).slice(0, 300) }));
const here = path.dirname(fileURLToPath(import.meta.url));
const F = f => path.join(here, 'fonts', f);
GlobalFonts.registerFromPath(F('Anton-Regular.ttf'), 'Anton');
GlobalFonts.registerFromPath(F('PlayfairDisplay_700Bold.ttf'), 'PF7');
for (const [f, fam] of [['Inter_400Regular.ttf', 'IN4'], ['Inter_600SemiBold.ttf', 'IN6'], ['Inter_800ExtraBold.ttf', 'IN8']]) GlobalFonts.registerFromPath(F(f), fam);
const logo = await loadImage(fs.readFileSync(path.join(here, '..', 'public', 'assets', 'img', 'logo-light.png')));
const today = new Date().toLocaleDateString('en-CA', { timeZone: IST });
const shortDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }).toUpperCase();

// ── stories ─────────────────────────────────────────────────
let stories;
if (REEL_LOCAL) {
  stories = JSON.parse(fs.readFileSync(REEL_LOCAL, 'utf8'));
  for (const s of stories) s.photo = await loadImage(fs.readFileSync(s.photoFile));
  N = stories.length;
} else {
  const { createClient } = await import('@supabase/supabase-js');
  const { pickEdition, PAPER_FIELDS } = await import('../public/assets/js/paper.js');
  const { findPhoto } = await import('./lib/ig-photo.mjs');
  const { buildContent } = await import('./lib/ig-content.mjs');
  db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: last } = await db.from('app_settings').select('value').eq('key', 'ig_reel_date').maybeSingle();
  await step('Picking today\'s top stories…');
  if (!IS_MANUAL && !REEL_FORCE && !REEL_DRY_RUN && last?.value === today) stop(`Today's Reel (${today}) is already on Instagram.`);
  if (IS_MANUAL) {
    // the editor's own picks, in their order, with their own headline and line
    const { data: rows, error } = await db.from('articles').select(PAPER_FIELDS.replace('category:categories(name,slug)', 'category:categories(name,slug,color)') + ',content').in('id', manual.map(m => Number(m.id)));
    if (error) stop('DB: ' + error.message);
    const byId = new Map((rows || []).map(r => [Number(r.id), r]));
    stories = [];
    for (const m of manual) {
      const a = byId.get(Number(m.id)); if (!a) continue;
      const pic = await findPhoto(a).catch(() => null);
      if (!pic) stop(`No usable photo for "${a.title.slice(0, 60)}" — pick another story or add a photo to it.`);
      stories.push({ title: String(m.title || a.title).trim(), line: String(m.line || a.excerpt || '').trim(), category: a.category?.name || 'News', color: a.category?.color || BLUE, photo: pic.photo, rawTitle: a.title });
    }
    N = stories.length;
    if (N < 2) stop('Pick at least 2 stories.');
  } else {
  const since = new Date(Date.now() - 864e5).toISOString();
  const { data: pool, error } = await db.from('articles').select(PAPER_FIELDS.replace('category:categories(name,slug)', 'category:categories(name,slug,color)') + ',content')
    .eq('status', 'published').gte('published_at', since).order('published_at', { ascending: false }).limit(250);
  if (error) stop('DB: ' + error.message);
  stories = [];
  for (const a of pickEdition(pool || [], 15)) {
    if (stories.length >= N) break;
    const pic = await findPhoto(a).catch(() => null);
    if (!pic) continue;
    const c = await buildContent(a).catch(() => null);
    stories.push({ title: c?.headline || a.title, line: c?.brief || a.excerpt || '', category: a.category?.name || 'News', color: a.category?.color || BLUE, photo: pic.photo, rawTitle: a.title });
  }
  if (stories.length < N) stop(`Only ${stories.length} stories with photos — no Reel today.`);
  }
}

// ── drawing helpers ─────────────────────────────────────────
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = x => 1 - Math.pow(1 - clamp(x), 3);
function wrap(ctx, text, maxW, maxLines) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+\S*$/, '') + '…'; }
  return lines;
}
function fit(ctx, text, maxW, maxLines, big, small, font) {
  for (let s = big; s >= small; s -= 4) { ctx.font = font(s); const l = wrap(ctx, text, maxW, 99); if (l.length <= maxLines) return { size: s, lines: l }; }
  ctx.font = font(small); return { size: small, lines: wrap(ctx, text, maxW, maxLines) };
}
function drawLogo(ctx, x, y, h) { const w = logo.width * h / logo.height; ctx.drawImage(logo, x, y, w, h); }
function progress(ctx, idx, p) {   // story-style bar: 5 segments at the top
  const pad = 60, gap = 10, sw = (W - pad * 2 - gap * (N - 1)) / N;
  for (let i = 0; i < N; i++) {
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(pad + i * (sw + gap), 170, sw, 8);
    const f = i < idx ? 1 : i === idx ? p : 0;
    if (f > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(pad + i * (sw + gap), 170, sw * f, 8); }
  }
}

// ── scenes (t = seconds into the scene) ─────────────────────
let INTRO = 2.6, STORY = 6.2;   // INTRO and each story's length grow to fit the voice when it is on
const OUTRO = 3.4;
let SDUR = [];
function intro(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#13315c'); g.addColorStop(1, '#060e1e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = ease(t / 0.4); drawLogo(ctx, (W - 420) / 2, 360, 96); ctx.globalAlpha = 1;
  const s = 0.6 + 0.4 * ease((t - 0.15) / 0.5);
  ctx.save(); ctx.translate(W / 2, 960); ctx.scale(s, s); ctx.globalAlpha = clamp((t - 0.15) / 0.3);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '400 330px Anton'; ctx.fillText(`TOP ${N}`, 0, 0);
  ctx.restore(); ctx.globalAlpha = 1;
  const a = ease((t - 0.6) / 0.4); ctx.globalAlpha = a; ctx.textAlign = 'center';
  ctx.font = '400 84px Anton'; let hs = 84; while (ctx.measureText(HEADING).width > W - 200 && hs > 50) { hs -= 4; ctx.font = `400 ${hs}px Anton`; }
  ctx.fillStyle = RED; const bw = Math.max(620, ctx.measureText(HEADING).width + 100); ctx.fillRect((W - bw) / 2, 1030 + (1 - a) * 30, bw, 110);
  ctx.fillStyle = '#fff'; ctx.fillText(HEADING, W / 2, 1085 + hs * 0.36 + (1 - a) * 30);
  ctx.globalAlpha = ease((t - 0.9) / 0.4); ctx.fillStyle = '#cfe0ff'; ctx.font = '600 46px IN6'; ctx.fillText(shortDate, W / 2, 1250);
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
  if (t > INTRO - 0.25) { ctx.fillStyle = `rgba(6,14,30,${clamp((t - (INTRO - 0.25)) / 0.25)})`; ctx.fillRect(0, 0, W, H); }
}
function story(ctx, t, s, i) {
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, H);
  // photo with a slow zoom (Ken Burns), top part of the frame
  const D = SDUR[i] || STORY;
  const PH = 1000, z = 1.04 + 0.1 * (t / D), img = s.photo;
  const r = Math.max(W / img.width, PH / img.height) * z, w = img.width * r, h = img.height * r;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, PH); ctx.clip();
  ctx.drawImage(img, (W - w) / 2 - (i % 2 ? 1 : -1) * 20 * (t / D), (PH - h) * 0.4, w, h); ctx.restore();
  const fade = ctx.createLinearGradient(0, PH - 420, 0, PH + 2); fade.addColorStop(0, 'rgba(11,31,58,0)'); fade.addColorStop(1, NAVY);
  ctx.fillStyle = fade; ctx.fillRect(0, PH - 420, W, 424);
  const top = ctx.createLinearGradient(0, 0, 0, 380); top.addColorStop(0, 'rgba(6,14,30,.65)'); top.addColorStop(1, 'rgba(6,14,30,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 380);
  progress(ctx, i, clamp(t / D)); drawLogo(ctx, 60, 210, 66);
  // rank badge pops in
  const pop = ease(t / 0.35), R = 92 * (0.5 + 0.5 * pop), cx = W - 60 - 92, cy = PH - 190;
  ctx.globalAlpha = pop; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = RED; ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `400 ${Math.round(120 * (0.5 + 0.5 * pop))}px Anton`;
  ctx.fillText(String(i + 1), cx, cy + 6); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  // category chip, headline, summary slide up
  const pad = 70; let y = PH + 20;
  let a = ease((t - 0.25) / 0.35); ctx.globalAlpha = a;
  ctx.font = '800 38px IN8'; const label = s.category.toUpperCase(), cw = ctx.measureText(label).width + 48;
  ctx.fillStyle = s.color || BLUE; ctx.fillRect(pad, y - 50 + (1 - a) * 30, cw, 66); ctx.fillStyle = '#fff'; ctx.fillText(label, pad + 24, y - 4 + (1 - a) * 30);
  y += 70;
  a = ease((t - 0.45) / 0.45); ctx.globalAlpha = a;
  const TW = W - pad - 190;   // keep clear of Instagram's buttons on the right
  const head = fit(ctx, s.title, TW, 3, 84, 58, n => `700 ${n}px PF7`);
  ctx.font = `700 ${head.size}px PF7`; ctx.fillStyle = '#fff'; const lh = Math.round(head.size * 1.16);
  head.lines.forEach((l, k) => ctx.fillText(l, pad, y + head.size + k * lh + (1 - a) * 40));
  y += head.lines.length * lh + 50;
  a = ease((t - 1.1) / 0.5); ctx.globalAlpha = a;
  ctx.font = '400 44px IN4'; ctx.fillStyle = '#c9d6ea';
  wrap(ctx, s.line, TW, 2).forEach((l, k) => ctx.fillText(l, pad, y + 44 + k * 60 + (1 - a) * 20));
  ctx.globalAlpha = 1;
  // short fades in/out through navy
  const fi = 1 - clamp(t / 0.2), fo = clamp((t - (D - 0.2)) / 0.2), k = Math.max(fi, fo);
  if (k > 0) { ctx.fillStyle = `rgba(6,14,30,${k})`; ctx.fillRect(0, 0, W, H); }
}
function outro(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#13315c'); g.addColorStop(1, '#060e1e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = ease(t / 0.4); drawLogo(ctx, (W - 480) / 2, 640, 110);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '400 110px Anton'; ctx.fillText('FOLLOW FOR', W / 2, 960); ctx.fillText('DAILY NEWS', W / 2, 1080);
  ctx.globalAlpha = ease((t - 0.4) / 0.4); ctx.fillStyle = RED; ctx.fillRect((W - 640) / 2, 1140, 640, 96);
  ctx.fillStyle = '#fff'; ctx.font = '800 52px IN8'; ctx.fillText('@globalpulse.in_', W / 2, 1206);
  ctx.globalAlpha = ease((t - 0.8) / 0.4); ctx.fillStyle = '#cfe0ff'; ctx.font = '600 44px IN6';
  ctx.fillText('Full stories at globalpulse.co.in', W / 2, 1330); ctx.fillText('Save  ·  Share  ·  Follow', W / 2, 1410);
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
  if (t < 0.2) { ctx.fillStyle = `rgba(6,14,30,${1 - t / 0.2})`; ctx.fillRect(0, 0, W, H); }
}

// ── render ──────────────────────────────────────────────────
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
const ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS)];
function renderScene(name, dur, draw) {
  return new Promise((resolve, reject) => {
    const tmp = path.join(work, `${name}.part.mp4`), out = path.join(work, `${name}.mp4`);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', ...ENC, tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    ff.on('exit', code => code === 0 ? (fs.renameSync(tmp, out), resolve(out)) : reject(new Error(`ffmpeg ${name} exited ${code}`)));
    const c = createCanvas(W, H), ctx = c.getContext('2d'), frames = Math.round(dur * FPS);
    (async () => {
      for (let f = 0; f < frames; f++) {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; draw(ctx, f / FPS);
        if (!ff.stdin.write(c.data())) await new Promise(r => ff.stdin.once('drain', r));
      }
      ff.stdin.end();
    })().catch(reject);
  });
}
// ── sound settings: music style + AI voice (Admin → Reels; the daily Reel uses the saved default) ──
let sound = { music: 'breaking', voice: 'off' };
if (db) { try { const { data } = await db.from('app_settings').select('value').eq('key', 'reel_sound').maybeSingle(); if (data?.value) sound = { ...sound, ...JSON.parse(data.value) }; } catch {} }
const MUSIC = (process.env.REEL_MUSIC_STYLE || (REEL_MUSIC === '0' ? 'none' : sound.music) || 'breaking').toLowerCase();
const VOICE = (process.env.REEL_VOICE || sound.voice || 'off').trim();
console.log(`Sound: music=${MUSIC}, voice=${VOICE}`);
SDUR = stories.slice(0, N).map(() => STORY);
let voiceWav = null;
if (VOICE && VOICE !== 'off') {
  if (!REEL_LOCAL) await step('Recording the AI voice…');
  // keep each story short when read aloud: the first sentence of the summary, at most ~18 words
  const spoken = t => { const f = String(t || '').split(/(?<=[.!?])\s+/)[0].split(/\s+/); return f.length > 18 ? f.slice(0, 18).join(' ').replace(/[,;:]$/, '') + '.' : f.join(' '); };
  const numWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const lead = HEADING === 'NEWS TODAY' ? `Here are today's top ${numWords[N]} news stories, from Global Pulse.` : `Global Pulse. Top ${numWords[N]}: ${HEADING.toLowerCase()}.`;
  const job = { voice: VOICE, speed: 1.15, segments: [{ text: lead, min: 2.6, lead: 0.4 },
    ...stories.slice(0, N).map((s, i) => ({ text: `Number ${numWords[i + 1]}. ${s.title}. ${spoken(s.line)}`, min: 4.5, lead: 0.4 }))] };
  const jf = path.join(work, 'tts.json'); fs.writeFileSync(jf, JSON.stringify(job));
  try {
    execFileSync('python3', [path.join(here, 'tts.py'), jf, work], { stdio: 'inherit' });
    const d = JSON.parse(fs.readFileSync(path.join(work, 'durs.json'), 'utf8'));
    INTRO = d[0]; SDUR = d.slice(1); voiceWav = path.join(work, 'voice.wav');
  } catch (e) { console.warn('AI voice failed — making the Reel without it:', e.message); }
}
if (!REEL_LOCAL) await step('Making the video…'); else console.log('Rendering…');
const parts = [await renderScene('s0', INTRO, intro)];
for (const [i, s] of stories.slice(0, N).entries()) parts.push(await renderScene(`s${i + 1}`, SDUR[i], (ctx, t) => story(ctx, t, s, i)));
const LOGO = path.join(here, 'assets', 'logo-intro.mp4'), useLogo = fs.existsSync(LOGO) && process.env.REEL_LOGO !== '0';
if (!useLogo) parts.push(await renderScene('s9', OUTRO, outro));
const list = path.join(work, 'list.txt'); fs.writeFileSync(list, parts.map(p => `file '${p}'`).join('\n'));
const silent = path.join(work, 'silent.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silent]);
const starts = SDUR.map((_, i) => +(INTRO + SDUR.slice(0, i).reduce((a, b) => a + b, 0)).toFixed(3));
const total = INTRO + SDUR.reduce((a, b) => a + b, 0) + (useLogo ? 0 : OUTRO);
const out = REEL_OUT || path.join(work, `globalpulse-reel-${today}.mp4`);
const body = path.join(work, 'body.mp4');
{
  // music bed (chosen style) + AI voice on top; the music drops lower while the voice reads
  const { musicExpr, MUSIC_FILTER } = await import('./lib/reel-music.mjs');
  const music = MUSIC === 'none' ? `anullsrc=r=44100:cl=mono:d=${total}` : `aevalsrc='${musicExpr(MUSIC, { total, intro: INTRO, starts })}':s=44100:d=${total}`;
  const inputs = ['-i', silent, '-f', 'lavfi', '-i', music];
  let fc = `[1:a]${MUSIC === 'none' ? 'anull' : MUSIC_FILTER},afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, total - 1)}:d=1,volume=${voiceWav ? 0.32 : 0.8}[m]`;
  if (voiceWav) { inputs.push('-i', voiceWav); fc += `;[2:a]aresample=44100,highpass=f=70,volume=1.15[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.9[a]`; }
  else fc += ';[m]anull[a]';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-shortest', body]);
}
// close with the animated GlobalPulse logo ending (wordmark, ribbon, website)
if (useLogo) {
  const clip = (name, from, len) => {
    const f = path.join(work, name);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(from), '-i', LOGO, '-t', String(len),
      '-vf', `fps=${FPS},scale=${W}:${H},format=yuv420p${from === 0 ? `,fade=t=out:st=${len - 0.3}:d=0.3` : ',fade=t=in:d=0.25'}`,
      '-af', `aresample=44100${from === 0 ? `,afade=t=out:st=${len - 0.4}:d=0.4` : ',afade=t=in:d=0.2'}`, '-ac', '1', ...ENC, '-c:a', 'aac', '-b:a', '128k', f]);
    return f;
  };
  const tail = clip('logo-out.mp4', 1.9, 4.6);   // logo only at the end (no logo intro)
  const l2 = path.join(work, 'list2.txt'); fs.writeFileSync(l2, [body, tail].map(f => `file '${f}'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', l2, '-c', 'copy', '-movflags', '+faststart', out]);
} else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', body, '-c', 'copy', '-movflags', '+faststart', out]);
console.log(`Video: ${out}`);
if (REEL_LOCAL) process.exit(0);

// ── upload, then post (or keep as a preview) ────────────────
await step('Uploading the video…');
const key = `reels/${REEL_DRY_RUN ? 'preview' : 'reel'}-${today}-${Date.now().toString(36)}.mp4`;
const up = await db.storage.from('covers').upload(key, fs.readFileSync(out), { contentType: 'video/mp4', upsert: true });
if (up.error) stop('upload: ' + up.error.message);
const url = db.storage.from('covers').getPublicUrl(key).data.publicUrl;
console.log(`Video link: ${url}`);
if (REEL_DRY_RUN) await finish({ ok: true, preview: true, url, message: 'Preview ready — not posted' });

const { hashtagsFor } = await import('../public/assets/js/hashtags.js');
const { getToken, publishReel } = await import('./lib/instagram-api.mjs');
const longDate = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: IST });
const caption = [
  `⚡ TOP ${N} ${HEADING} — ${longDate}`, '',
  ...stories.map((s, i) => `${i + 1}. ${s.title}`), '',
  '🔔 Follow @globalpulse.in_ for daily news in 30 seconds',
  '🔗 Full stories: link in bio · globalpulse.co.in', '',
  hashtagsFor({ title: stories.map(s => s.rawTitle || s.title).join(' ') }, { extra: ['#reels', '#reelsinstagram', '#reelsindia', '#newsreels', '#trendingreels', '#top5news', '#todaysnews', '#instanews', '#explorepage'], max: 30 }),
].join('\n').slice(0, 2200);
await step('Posting to Instagram (Instagram processes the video, 1–3 min)…');
const res = await publishReel({ token: await getToken(), videoUrl: url, caption });
if (!IS_MANUAL) await db.from('app_settings').upsert({ key: 'ig_reel_date', value: today, updated_at: new Date().toISOString() });   // a manual Reel doesn't stop the daily one
const { data: h } = await db.from('app_settings').select('value').eq('key', 'reel_history').maybeSingle();
let hist = []; try { hist = JSON.parse(h?.value || '[]'); } catch {}
await setting('reel_history', [{ date: today, url, permalink: res.permalink || '', titles: stories.map(s => s.title) }, ...hist].slice(0, 14));
await finish({ ok: true, url, permalink: res.permalink || '' });
