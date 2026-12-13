// Weekly backup: exports all articles, categories and tags to backups/globalpulse-YYYY-MM-DD.json
// (Supabase's free plan has no automatic backups.) Run by .github/workflows/backup.yml
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function all(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').order('id', { ascending: true }).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

const out = {
  exported_at: new Date().toISOString(),
  categories: await all('categories'),
  tags: await all('tags'),
  articles: await all('articles'),
};
fs.mkdirSync('backups', { recursive: true });
const file = `backups/globalpulse-${out.exported_at.slice(0, 10)}.json`;
fs.writeFileSync(file, JSON.stringify(out));
console.log(`Saved ${file}: ${out.articles.length} articles, ${out.categories.length} categories, ${(fs.statSync(file).size / 1048576).toFixed(1)} MB`);

process.exit(0); // close lingering HTTP keep-alive / realtime handles so the Action step ends
