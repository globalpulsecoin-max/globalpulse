// GlobalPulse site settings.
// The Supabase address and public "anon" key are read from Netlify's environment variables
// (SUPABASE_URL and SUPABASE_ANON_KEY) through /api/config, so you never edit this file.
// The anon key is meant to be public: the database rules only let visitors read published content.
let cfg = { url: '', anonKey: '' };
try {
  const r = await fetch('/api/config', { cache: 'force-cache' });
  if (r.ok) cfg = await r.json();
} catch (e) { console.error('Could not load site settings', e); }

export const SUPABASE_URL = cfg.url;
export const SUPABASE_ANON_KEY = cfg.anonKey;

export const SITE = {
  name: 'GlobalPulse',
  tagline: 'Daily Updates Across the Globe',
  url: 'https://globalpulse.co.in',
  instagram: 'https://www.instagram.com/globalpulse.in_/',
  email: 'contact@globalpulse.co.in',
};
