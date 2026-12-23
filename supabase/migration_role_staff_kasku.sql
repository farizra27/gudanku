-- ============================================================================
-- KasKu — 23 Des 2026: role STAFF_KASKU ("Staff KasKu")
-- Jalankan di Supabase › SQL Editor SETELAH migration_role_staff_rab.sql.
-- Aman diulang. Tidak menghapus tabel maupun data; hak role lain tidak berubah.
-- Bila migration_role_admin.sql / migration_role_staff_rab.sql dijalankan ulang, jalankan file ini lagi sesudahnya.
-- Bila nanti ada tabel baru ber-RLS di schema public, jalankan ulang file ini supaya tabel itu ikut tertutup.
--
--  1. app_accounts.role boleh berisi 'STAFF_KASKU'.
--  2. gk_is_kasku_only(): TRUE bila pemanggil ber-role STAFF_KASKU (aktif).
--  3. Policy RESTRICTIVE: STAFF_KASKU tidak bisa membaca/menulis data GudanKu & RaB.Ku sama sekali,
--     dan di app_accounts hanya melihat barisnya sendiri (untuk mengetahui role-nya saat login).
-- ============================================================================
BEGIN;

ALTER TABLE public.app_accounts DROP CONSTRAINT IF EXISTS app_accounts_role_check;
ALTER TABLE public.app_accounts
  ADD CONSTRAINT app_accounts_role_check
  CHECK (role IN ('ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR', 'STAFF_RAB', 'STAFF_KASKU'));

CREATE OR REPLACE FUNCTION public.gk_is_kasku_only() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.gk_my_role() = 'STAFF_KASKU', FALSE)
$$;
REVOKE ALL ON FUNCTION public.gk_is_kasku_only() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gk_is_kasku_only() TO authenticated, service_role;

DROP POLICY IF EXISTS gk_kasku_only_own_account ON public.app_accounts;
CREATE POLICY gk_kasku_only_own_account ON public.app_accounts AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (NOT public.gk_is_kasku_only() OR auth_user_id = auth.uid());

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
      AND c.relname <> 'app_accounts'
      AND c.relname NOT LIKE 'kas\_%' -- tabel KasKu nanti punya aturannya sendiri
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS gk_block_kasku_only ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY gk_block_kasku_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.gk_is_kasku_only()) WITH CHECK (NOT public.gk_is_kasku_only())',
      t
    );
  END LOOP;
END $$;

COMMIT;

-- Cek hasil (hanya membaca):
-- SELECT tablename, policyname FROM pg_policies WHERE policyname LIKE 'gk_%kasku_only%' ORDER BY 1;
