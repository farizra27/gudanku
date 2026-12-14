-- ============================================================================
-- RaB.Ku — Update 11 Des 2026 (diperbarui 14 Des 2026): role STAFF_RAB ("Staff RaB.Ku")
-- Jalankan di Supabase › SQL Editor (Primary Database) SETELAH migration_role_admin.sql
-- dan migration_rab_notulen1.sql. Uji dulu di project STAGING.
-- Aman dijalankan berulang. Tidak ada DROP TABLE; data lama tidak dihapus.
--
-- Staff RaB.Ku = semua fitur RaB.Ku (baca & tulis tabel rab_*), Pengaturan Akun & Aplikasi,
-- dan TIDAK bisa masuk GudanKu. Pengaman di database:
--  1. app_accounts.role boleh berisi 'STAFF_RAB' (constraint CHECK diganti).
--  2. gk_is_rab_only()  : TRUE bila pemanggil ber-role STAFF_RAB (aktif).
--  3. gk_rab_is_owner() : OWNER, ADMIN, STAFF_RAB → akses tabel rab_* & record 'rab_%'.
--  4. sync_records, policy RESTRICTIVE (digabung AND dengan policy lama, role lain tidak berubah):
--       SELECT : STAFF_RAB hanya membaca record 'rab_%' + data referensi yang dibaca RaB.Ku
--                (proyek, progres kerja, material, aset, stok, riwayat harga, users, dsb.).
--                Data operasional GudanKu (mutasi, surat jalan, pembelian, servis, dsb.) tertutup.
--       INSERT/UPDATE : STAFF_RAB hanya boleh menulis record 'rab_%', master_structure_sizes,
--                master_finishing_assets + baris users miliknya
--                (profil; perubahan role tetap ditolak gk_can_write).
--  5. Tabel relasional GudanKu lain yang memakai RLS (selain rab_*, sync_records, app_accounts,
--     master_unit_scales): policy RESTRICTIVE yang menutup semua akses STAFF_RAB.
-- ============================================================================

-- 1. Constraint role -----------------------------------------------------------
DO $sr1$
DECLARE
  c RECORD;
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'Tabel app_accounts belum ada — lewati (jalankan migration_online1.sql dulu).';
    RETURN;
  END IF;
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.app_accounts'::regclass
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.app_accounts DROP CONSTRAINT %I', c.conname);
  END LOOP;
  ALTER TABLE public.app_accounts
    ADD CONSTRAINT app_accounts_role_check
    CHECK (role IN ('ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR', 'STAFF_RAB'));
END $sr1$;

-- 2 & 3. Fungsi bantu ----------------------------------------------------------
DO $sr2$
BEGIN
  IF to_regprocedure('public.gk_my_role()') IS NULL THEN
    RAISE NOTICE 'gk_my_role() belum ada — lewati fungsi STAFF_RAB.';
    RETURN;
  END IF;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_is_rab_only() RETURNS BOOLEAN
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $body$
      SELECT COALESCE(public.gk_my_role() = 'STAFF_RAB', FALSE)
    $body$;
  $fn$;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_rab_is_owner() RETURNS BOOLEAN
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $body$
      SELECT COALESCE(public.gk_my_role() IN ('OWNER', 'ADMIN', 'STAFF_RAB'), FALSE)
    $body$;
  $fn$;

  -- Tabel GudanKu yang boleh DIBACA Staff RaB.Ku (sama dengan src/lib/rab/gudangkuRead.ts + snapshot RaB.Ku).
  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_rab_only_readable(t TEXT) RETURNS BOOLEAN
    LANGUAGE sql IMMUTABLE AS $body$
      SELECT t LIKE 'rab\_%' OR t IN (
        'users', 'app_settings',
        'projects', 'project_rooms', 'project_progress_instances', 'project_task_checklists',
        'work_progress_masters', 'progress_master_requirements', 'progress_task_mappings',
        'task_masters', 'task_master_requirements', 'subtask_masters',
        'materials', 'material_stocks', 'material_transactions', 'price_references',
        'assets', 'asset_units', 'warehouses', 'master_categories', 'master_unit_scales',
        'room_masters', 'floor_masters',
        -- Master khusus RaB.Ku (Editor DWG): ukuran struktur & aset finishing
        'master_structure_sizes', 'master_finishing_assets'
      )
    $body$;
  $fn$;

  REVOKE ALL ON FUNCTION public.gk_is_rab_only() FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.gk_rab_is_owner() FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.gk_is_rab_only() FROM anon;
    REVOKE ALL ON FUNCTION public.gk_rab_is_owner() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_is_rab_only() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.gk_rab_is_owner() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.gk_rab_only_readable(TEXT) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_is_rab_only() TO service_role;
    GRANT EXECUTE ON FUNCTION public.gk_rab_is_owner() TO service_role;
    GRANT EXECUTE ON FUNCTION public.gk_rab_only_readable(TEXT) TO service_role;
  END IF;
END $sr2$;

-- 4. sync_records: policy RESTRICTIVE untuk STAFF_RAB ---------------------------
DO $sr4$
BEGIN
  IF to_regclass('public.sync_records') IS NULL OR to_regprocedure('public.gk_is_rab_only()') IS NULL THEN
    RAISE NOTICE 'sync_records / gk_is_rab_only belum ada — lewati.';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    RETURN;
  END IF;

  DROP POLICY IF EXISTS gk_rab_only_select ON public.sync_records;
  CREATE POLICY gk_rab_only_select ON public.sync_records AS RESTRICTIVE
    FOR SELECT TO authenticated
    USING (NOT public.gk_is_rab_only() OR public.gk_rab_only_readable(table_name));

  DROP POLICY IF EXISTS gk_rab_only_insert ON public.sync_records;
  CREATE POLICY gk_rab_only_insert ON public.sync_records AS RESTRICTIVE
    FOR INSERT TO authenticated
    WITH CHECK (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets')
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    );

  DROP POLICY IF EXISTS gk_rab_only_update ON public.sync_records;
  CREATE POLICY gk_rab_only_update ON public.sync_records AS RESTRICTIVE
    FOR UPDATE TO authenticated
    USING (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets')
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    )
    WITH CHECK (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets')
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    );
END $sr4$;

-- 5. Tabel relasional GudanKu ber-RLS: tertutup untuk STAFF_RAB -------------------
DO $sr5$
DECLARE
  t TEXT;
BEGIN
  IF to_regprocedure('public.gk_is_rab_only()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    RETURN;
  END IF;
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity
      AND c.relname NOT LIKE 'rab\_%'
      AND c.relname NOT IN ('sync_records', 'app_accounts', 'master_unit_scales', 'master_structure_sizes')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS gk_block_rab_only ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY gk_block_rab_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.gk_is_rab_only()) WITH CHECK (NOT public.gk_is_rab_only())',
      t
    );
  END LOOP;
END $sr5$;

-- Cek hasil:
-- SELECT email, role, is_active FROM public.app_accounts ORDER BY role, email;
-- SELECT tablename, policyname, permissive FROM pg_policies WHERE policyname LIKE 'gk_%rab_only%' ORDER BY 1, 2;
