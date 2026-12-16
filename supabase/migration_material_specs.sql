-- ============================================================================
-- Revisi 16 Des 2026 (RaB.Ku Rooftop & material): Master Spesifikasi Material
--
-- Tabel baru di Dexie: master_material_specs (v15), disinkron lewat sync_records seperti tabel lain.
-- Tidak ada tabel relasional baru. Migrasi ini hanya memperbarui akses role STAFF_RAB:
--   1. STAFF_RAB boleh MEMBACA & MENULIS master_material_specs.
--   2. STAFF_RAB boleh MENAMBAH (INSERT) barang baru di Master Barang (materials), tetapi TIDAK mengubah/menghapus
--      (keputusan Fariz 16 Des: "RaB.Ku boleh tambah barang").
-- Role lain tidak berubah (master_material_specs terbaca semua role lewat policy sync_records yang ada).
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

DO $ms1$
BEGIN
  IF to_regprocedure('public.gk_is_rab_only()') IS NULL THEN
    RAISE NOTICE 'gk_is_rab_only belum ada (migration_role_staff_rab belum dijalankan) — lewati.';
    RETURN;
  END IF;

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
        'master_structure_sizes', 'master_finishing_assets',
        -- Revisi 16 Des: Master Spesifikasi Material
        'master_material_specs'
      )
    $body$;
  $fn$;
END $ms1$;

DO $ms2$
BEGIN
  IF to_regclass('public.sync_records') IS NULL OR to_regprocedure('public.gk_is_rab_only()') IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    RETURN;
  END IF;

  DROP POLICY IF EXISTS gk_rab_only_insert ON public.sync_records;
  CREATE POLICY gk_rab_only_insert ON public.sync_records AS RESTRICTIVE
    FOR INSERT TO authenticated
    WITH CHECK (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
      -- Revisi 16 Des: tambah barang baru ke Master Barang (insert saja; update tetap ditolak policy di bawah)
      OR table_name = 'materials'
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    );

  DROP POLICY IF EXISTS gk_rab_only_update ON public.sync_records;
  CREATE POLICY gk_rab_only_update ON public.sync_records AS RESTRICTIVE
    FOR UPDATE TO authenticated
    USING (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    )
    WITH CHECK (
      NOT public.gk_is_rab_only()
      OR table_name LIKE 'rab\_%'
      OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
      OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    );
END $ms2$;
