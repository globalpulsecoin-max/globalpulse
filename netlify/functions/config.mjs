// GET /api/config → the public Supabase settings for the website (never the service key)
export default async () => new Response(JSON.stringify({
  url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  anonKey: process.env.SUPABASE_ANON_KEY || '',
}), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });

export const config = { path: '/api/config' };
