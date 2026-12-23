import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let k: SupabaseClient | undefined;

/** Klien Supabase milik KasKu. storageKey sama dengan GudanKu, jadi memakai sesi login yang sudah ada. */
export function klien(): SupabaseClient {
  k ??= createClient((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, ''), (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(), {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gudanku-auth' },
  });
  return k;
}
