// Instagram API — publish one image post to your own professional account (@globalpulse.in_).
// Works with both kinds of token Meta gives:
//   • Instagram token (starts "IG…")  → graph.instagram.com, expires in 60 days → refreshed automatically
//   • Facebook / system-user token     → graph.facebook.com, usually never expires
// The token is kept in Supabase (app_settings, server-only). First token comes from IG_ACCESS_TOKEN.
const VER = process.env.IG_API_VERSION || 'v25.0';
const isIgToken = t => /^IG/.test(t);
const base = t => `https://graph.${isIgToken(t) ? 'instagram' : 'facebook'}.com/${VER}`;

function sbHeaders() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' };
}
const sbUrl = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');

async function readSetting(key) {
  const r = await fetch(`${sbUrl()}/rest/v1/app_settings?key=eq.${key}&select=value,updated_at`, { headers: sbHeaders() });
  if (!r.ok) throw new Error(`settings read ${r.status}`);
  return (await r.json())[0] || null;
}
async function writeSetting(key, value) {
  const r = await fetch(`${sbUrl()}/rest/v1/app_settings`, {
    method: 'POST', headers: { ...sbHeaders(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`settings write ${r.status}`);
}

async function igGet(path, token) {
  const r = await fetch(`${base(token)}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Instagram: ${j.error?.message || r.status}`);
  return j;
}
async function igPost(path, params, token) {
  const r = await fetch(`${base(token)}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: token }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Instagram: ${j.error?.message || r.status}`);
  return j;
}

// Returns a working token, refreshing it when it's over 7 days old.
export async function getToken() {
  let row = await readSetting('ig_token');
  const envTok = process.env.IG_ACCESS_TOKEN;
  // A new token pasted into GitHub (different from the one we last saw there) replaces the stored one
  const seen = await readSetting('ig_token_seed');
  if (envTok && (!row || (seen?.value !== envTok.slice(-16)))) {
    await writeSetting('ig_token', envTok); await writeSetting('ig_token_seed', envTok.slice(-16));
    row = { value: envTok, updated_at: new Date().toISOString() };
  }
  if (!row) throw new Error('No Instagram token yet — add IG_ACCESS_TOKEN in GitHub (see README) and run "Auto-publish news" once.');
  if (isIgToken(row.value) && Date.now() - new Date(row.updated_at) > 7 * 864e5) {
    try {
      const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(row.value)}`);
      const j = await r.json();
      if (j.access_token) { await writeSetting('ig_token', j.access_token); row.value = j.access_token; console.log('Instagram token refreshed (valid ~60 more days).'); }
      else console.warn('Instagram token refresh failed:', j.error?.message || r.status);
    } catch (e) { console.warn('Instagram token refresh failed:', e.message); }
  }
  return row.value;
}

// Publish an image (public JPEG URL) with a caption. Returns { id, permalink }.
export async function publishImage({ token, imageUrl, caption, maxWaitMs = 30000 }) {
  // Your Instagram account ID (from the Meta app page). Instagram tokens can also look it up themselves.
  let igId = process.env.IG_USER_ID, username = '';
  if (!igId || isIgToken(token)) {
    try { const me = await igGet('me?fields=user_id,username', token); igId = igId || me.user_id || me.id; username = me.username || ''; }
    catch (e) { if (!igId) throw e; }
  }
  const { id: container } = await igPost(`${igId}/media`, { image_url: imageUrl, caption: caption.slice(0, 2200) }, token);
  for (const t0 = Date.now(); Date.now() - t0 < maxWaitMs;) {   // wait until Instagram has fetched the image
    const s = await igGet(`${container}?fields=status_code`, token);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram could not process the image (${s.status_code})`);
    await new Promise(r => setTimeout(r, 1500));
  }
  const { id } = await igPost(`${igId}/media_publish`, { creation_id: container }, token);
  let permalink = '';
  try { permalink = (await igGet(`${id}?fields=permalink`, token)).permalink || ''; } catch {}
  return { id, permalink, username };
}

// Publish a carousel (2–10 public JPEG URLs, shown in order) with one caption. Returns { id, permalink }.
export async function publishCarousel({ token, imageUrls, caption, maxWaitMs = 60000 }) {
  let igId = process.env.IG_USER_ID;
  if (!igId || isIgToken(token)) {
    try { const me = await igGet('me?fields=user_id,username', token); igId = igId || me.user_id || me.id; }
    catch (e) { if (!igId) throw e; }
  }
  const waitReady = async container => {
    for (const t0 = Date.now(); Date.now() - t0 < maxWaitMs;) {
      const s = await igGet(`${container}?fields=status_code`, token);
      if (s.status_code === 'FINISHED') return;
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram could not process an image (${s.status_code})`);
      await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error('Instagram took too long to process the images');
  };
  const children = [];
  for (const image_url of imageUrls) {                       // 1) one container per slide
    const { id } = await igPost(`${igId}/media`, { image_url, is_carousel_item: 'true' }, token);
    await waitReady(id); children.push(id);
  }
  const { id: carousel } = await igPost(`${igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: caption.slice(0, 2200) }, token);
  await waitReady(carousel);                                  // 2) the carousel itself
  const { id } = await igPost(`${igId}/media_publish`, { creation_id: carousel }, token);
  let permalink = '';
  try { permalink = (await igGet(`${id}?fields=permalink`, token)).permalink || ''; } catch {}
  return { id, permalink };
}

// Publish a Reel (public MP4 URL, 9:16) with a caption. Instagram downloads and processes the video first.
export async function publishReel({ token, videoUrl, caption, maxWaitMs = 600000 }) {
  let igId = process.env.IG_USER_ID;
  if (!igId || isIgToken(token)) {
    try { const me = await igGet('me?fields=user_id,username', token); igId = igId || me.user_id || me.id; }
    catch (e) { if (!igId) throw e; }
  }
  const { id: container } = await igPost(`${igId}/media`, { media_type: 'REELS', video_url: videoUrl, caption: caption.slice(0, 2200), share_to_feed: 'true', thumb_offset: '3500' }, token);
  for (const t0 = Date.now(); ;) {
    const s = await igGet(`${container}?fields=status_code,status`, token);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram could not process the video (${s.status || s.status_code})`);
    if (Date.now() - t0 > maxWaitMs) throw new Error('Instagram took too long to process the video');
    await new Promise(r => setTimeout(r, 5000));
  }
  const { id } = await igPost(`${igId}/media_publish`, { creation_id: container }, token);
  let permalink = '';
  try { permalink = (await igGet(`${id}?fields=permalink`, token)).permalink || ''; } catch {}
  return { id, permalink };
}

// ── Step-by-step carousel publishing (for the website admin: each call stays well under Netlify's time limit)
export async function igAccountId(token) {
  let igId = process.env.IG_USER_ID;
  if (!igId || isIgToken(token)) {
    try { const me = await igGet('me?fields=user_id,username', token); igId = igId || me.user_id || me.id; }
    catch (e) { if (!igId) throw e; }
  }
  return igId;
}
export const igCreateItem = async (token, igId, image_url) => (await igPost(`${igId}/media`, { image_url, is_carousel_item: 'true' }, token)).id;
export const igStatus = async (token, id) => (await igGet(`${id}?fields=status_code`, token)).status_code;
export const igCreateCarousel = async (token, igId, children, caption) => (await igPost(`${igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: caption.slice(0, 2200) }, token)).id;
export async function igPublish(token, igId, creation_id) {
  const { id } = await igPost(`${igId}/media_publish`, { creation_id }, token);
  let permalink = '';
  try { permalink = (await igGet(`${id}?fields=permalink`, token)).permalink || ''; } catch {}
  return { id, permalink };
}
