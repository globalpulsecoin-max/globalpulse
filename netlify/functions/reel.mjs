// POST /api/reel   (admins only) — Admin → Reels.
//   { step: 'queue', preview: true|false, request_id, stories?: [{id,title,line}], heading? } (stories = manual Reel) → starts the "Daily news Reel" GitHub workflow → { queued: true }
//   { step: 'status', request_id } → { done: false, step } or { done: true, ok, url, permalink | error }
//   { step: 'sound', music, voice } → saves the daily default
//   { step: 'history' }            → { items: [{ date, url, permalink, titles }] }
import { isAdminRequest, sbService, json } from '../lib/common.mjs';
const MUSIC = ['breaking', 'calm', 'upbeat', 'dramatic', 'none'];
const VOICES = ['off', 'af_heart', 'am_michael', 'bf_emma', 'bm_george', 'hf_alpha', 'hm_omega'];

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!(await isAdminRequest(req))) return json(403, { error: 'Admins only' });
  const body = await req.json().catch(() => ({}));
  const id = String(body.request_id || '').replace(/\W/g, '').slice(0, 40);
  const read = async key => { const rows = await sbService(`app_settings?key=eq.${key}&select=value`); return rows?.[0]?.value; };
  try {
    if (body.step === 'queue') {
      const GH_TOKEN = process.env.GITHUB_TOKEN, GH_REPO = process.env.GITHUB_REPO;
      if (!GH_TOKEN || !GH_REPO) return json(500, { error: 'GITHUB_TOKEN / GITHUB_REPO not set in Netlify environment variables' });
      const r = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/reel.yml/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'GlobalPulse' },
        body: JSON.stringify({ ref: process.env.GITHUB_BRANCH || 'main', inputs: { preview: String(!!body.preview), force: String(!body.preview), request_id: id,
          stories: Array.isArray(body.stories) && body.stories.length ? JSON.stringify(body.stories.slice(0, 8).map(x => ({ id: Number(x.id), title: String(x.title || '').slice(0, 160), line: String(x.line || '').slice(0, 220) }))) : '',
          heading: String(body.heading || '').slice(0, 28),
          music: MUSIC.includes(body.music) ? body.music : '', voice: VOICES.includes(body.voice) ? body.voice : '' } }),
      });
      if (r.status !== 204) return json(502, { error: `Could not start the Reel (GitHub ${r.status}: ${(await r.text()).slice(0, 200)})` });
      return json(200, { queued: true });
    }
    if (body.step === 'status') {
      const v = await read(`reel_req_${id}`);
      return json(200, v ? JSON.parse(v) : { done: false, step: 'Starting… (GitHub is preparing the job)' });
    }
    if (body.step === 'sound') {          // save the default music + voice for the daily Reel
      const v = { music: MUSIC.includes(body.music) ? body.music : 'breaking', voice: VOICES.includes(body.voice) ? body.voice : 'off' };
      await sbService('app_settings', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { key: 'reel_sound', value: JSON.stringify(v), updated_at: new Date().toISOString() } });
      return json(200, { saved: v });
    }
    if (body.step === 'history') {
      const [h, last, snd] = await Promise.all([read('reel_history'), read('ig_reel_date'), read('reel_sound')]);
      let items = [], sound = { music: 'breaking', voice: 'off' };
      try { items = JSON.parse(h || '[]'); } catch {}
      try { sound = { ...sound, ...JSON.parse(snd || '{}') }; } catch {}
      return json(200, { items, lastPosted: last || null, sound });
    }
    return json(400, { error: 'Unknown step' });
  } catch (e) { return json(500, { error: String(e?.message || e) }); }
};
export const config = { path: '/api/reel' };
