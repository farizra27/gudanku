-- ============================================================================
-- GudanKu — Migrasi ONLINE 1b: hak akses (GRANT) untuk proyek Supabase baru
-- Proyek Supabase baru tidak lagi otomatis memberi akses Data API ke tabel baru,
-- sehingga server (service_role) mendapat "permission denied for table app_accounts".
-- Non-destruktif, aman dijalankan ulang. Jalankan SETELAH migration_online1.sql.
-- ============================================================================
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_records TO service_role;
GRANT SELECT ON public.app_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sync_records TO authenticated;

GRANT EXECUTE ON FUNCTION public.gk_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_my_app_user_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_owner_only_table(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_can_write(TEXT, TEXT, JSONB, BOOLEAN) TO authenticated, service_role;
