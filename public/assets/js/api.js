import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

const FIELDS =
  'id,title,slug,excerpt,cover_image,published_at,view_count,is_featured,is_breaking,source_name,category:categories(id,name,slug,color)';

let _cats = null;
export async function getCategories() {
  if (_cats) return _cats;
  const { data, error } = await sb.from('categories').select('*').order('sort_order');
  if (error) throw error;
  _cats = data || [];
  return _cats;
}

export async function getArticles({ limit = 12, offset = 0, categoryId, featured, breaking, order = 'published_at', since } = {}) {
  let q = sb.from('articles').select(FIELDS, { count: 'exact' })
    .order(order, { ascending: false })
    .range(offset, offset + limit - 1);
  if (categoryId) q = q.eq('category_id', categoryId);
  if (featured) q = q.eq('is_featured', true);
  if (breaking) q = q.eq('is_breaking', true);
  if (since) q = q.gte('published_at', since);
  const { data, error, count } = await q;
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function searchArticles(term, { limit = 20, offset = 0 } = {}) {
  const t = term.replace(/[%,()]/g, ' ').trim();
  if (!t) return { items: [], total: 0 };
  const { data, error, count } = await sb.from('articles').select(FIELDS, { count: 'exact' })
    .or(`title.ilike.%${t}%,excerpt.ilike.%${t}%`)
    .order('published_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}
