// POST /api/claude-write   (admins only) — the "✨ Write with Claude" button in Admin.
//   { step: 'queue', topic, notes, request_id } → starts the GitHub workflow (research takes minutes) → { queued: true }
//   { step: 'status', request_id }              → { done: false, step } or { done: true, ok, id, slug, title | error }
import { isAdminRequest, sbService, json } from '../lib/common.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!(await isAdminRequest(req))) return json(403, { error: 'Admins only' });
  const body = await req.json().catch(() => ({}));
  const id = String(body.request_id || '').replace(/\W/g, '').slice(0, 40);
  try {
    if (body.step === 'queue') {
      const topic = String(body.topic || '').trim();
      if (topic.length < 5) return json(400, { error: 'Write a topic first (at least a few words)' });
      const GH_TOKEN = process.env.GITHUB_TOKEN, GH_REPO = process.env.GITHUB_REPO;
      if (!GH_TOKEN || !GH_REPO) return json(500, { error: 'GITHUB_TOKEN / GITHUB_REPO not set in Netlify environment variables' });
      const r = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/claude-write.yml/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'GlobalPulse' },
        body: JSON.stringify({ ref: process.env.GITHUB_BRANCH || 'main', inputs: {
          topic: topic.slice(0, 500), notes: String(body.notes || '').slice(0, 6000), request_id: id } }),
      });
      if (r.status !== 204) return json(502, { error: `Could not start Claude (GitHub ${r.status}: ${(await r.text()).slice(0, 200)})` });
      return json(200, { queued: true });
    }
    if (body.step === 'status') {
      const rows = await sbService(`app_settings?key=eq.cw_req_${id}&select=value`);
      if (!rows?.length) return json(200, { done: false, step: 'Starting… (GitHub is preparing the job)' });
      const v = JSON.parse(rows[0].value);
      return json(200, v.done === false ? v : { done: true, ...v });
    }
    return json(400, { error: 'Unknown step' });
  } catch (e) { return json(500, { error: String(e?.message || e) }); }
};
export const config = { path: '/api/claude-write' };
