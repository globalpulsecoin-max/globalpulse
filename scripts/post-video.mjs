// Posts a video from this repository (or a public link) as an Instagram Reel.
// Used by the "Post a video to Instagram" workflow. Env: VIDEO (repo path or https link), CAPTION.
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';
import { getToken, publishReel } from './lib/instagram-api.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VIDEO = '', CAPTION = '' } = process.env;
if (!VIDEO || !CAPTION.trim()) { console.error('VIDEO and CAPTION are required'); process.exit(1); }
let url = VIDEO;
if (!/^https?:\/\//.test(VIDEO)) {
  if (!fs.existsSync(VIDEO)) { console.error(`No such file in the repository: ${VIDEO}`); process.exit(1); }
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const key = `reels/upload-${Date.now().toString(36)}.mp4`;
  const up = await db.storage.from('covers').upload(key, fs.readFileSync(VIDEO), { contentType: 'video/mp4', upsert: true });
  if (up.error) { console.error('upload: ' + up.error.message); process.exit(1); }
  url = db.storage.from('covers').getPublicUrl(key).data.publicUrl;
}
console.log('Video link:', url);
const res = await publishReel({ token: await getToken(), videoUrl: url, caption: CAPTION.replace(/\\n/g, '\n') });
console.log(`✓ Posted: ${res.permalink || res.id}`);
