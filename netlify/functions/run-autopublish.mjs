// POST /api/run-autopublish  — "Run now" button in the admin panel.
// Checks the caller is a GlobalPulse admin, then starts the GitHub Actions
// auto-publish workflow (which does the slow RSS + AI work, no time limit).
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_ANON_KEY || '';
const GH_TOKEN = process.env.GITHUB_TOKEN || '';
const GH_REPO = process.env.GITHUB_REPO || '';          // e.g. "udaykumar/globalpulse"
const GH_BRANCH = process.env.GITHUB_BRANCH || 'main';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Not signed in' });

  // 1) who is this?
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${token}` } });
  if (!u.ok) return json(401, { error: 'Session expired — sign in again' });
  const user = await u.json();

  // 2) are they an admin? (RLS lets a user read only their own admins row)
  const a = await fetch(`${SB_URL}/rest/v1/admins?user_id=eq.${user.id}&select=user_id`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${token}` } });
  const rows = a.ok ? await a.json() : [];
  if (!rows.length) return json(403, { error: 'Admins only' });

  if (!GH_TOKEN || !GH_REPO) return json(500, { error: 'GITHUB_TOKEN / GITHUB_REPO not set in Netlify environment variables (after adding them, redeploy the site)' });

  // 3) start the workflow
  const r = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/autopublish.yml/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'GlobalPulse' },
    body: JSON.stringify({ ref: GH_BRANCH }),
  });
  if (r.status === 401 || r.status === 403) return json(502, { error: 'GitHub refused the GITHUB_TOKEN (expired, deleted, or missing the Actions read & write permission). Make a new token and update it in Netlify.' });
  if (r.status !== 204) return json(502, { error: `GitHub said ${r.status}: ${await r.text()}` });
  return json(200, { ok: true, message: 'Auto-publish started. New articles appear in 2–5 minutes.' });
};

export const config = { path: '/api/run-autopublish' };
