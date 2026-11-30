-- ============================================================================
-- GudanKu — Migrasi NOTULEN 8: Alur ACC Servis Aset & penegasan font_scale 4 level
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ADD COLUMN IF NOT EXISTS,
--   ADD CONSTRAINT bila belum ada, CREATE OR REPLACE FUNCTION, dan GRANT. TIDAK ADA DROP TABLE.
-- * Jalankan di Supabase Dashboard → SQL Editor (sumber: Primary Database), SETELAH
--   migration_online1.sql → migration_online1_grants.sql → migration_notulen6.sql → migration_notulen7.sql.
--
-- Pemetaan ke model online:
--   "Asset_Maintenance_Logs" = tabel asset_repairs (riwayat "Perbaiki [ID]").
--   "Asset_Units"            = tabel asset_units.
--   "Users"                  = tabel users (record aplikasi) / app_accounts (akun login).
--   Di mode online semua record Dexie tersimpan di sync_records (data JSONB), jadi field baru
--   (approval_status, submitted_by, approved_by, approved_at, repair_pending_id) otomatis ikut
--   tersinkron. Kolom relasional di bawah menjaga schema.sql tetap sejalan bila dipakai.
--
-- Alur:
--   ADMIN_GUDANG simpan "Perbaiki [ID]"  → asset_repairs.approval_status = 'MENUNGGU_ACC_OWNER',
--                                          asset_units.repair_pending_id = repair_id
--                                          (condition_status tetap 'Rusak', tampil "Menunggu ACC Servis").
--   OWNER tekan ACC                       → approval_status = 'APPROVED', unit 'Sehat'.
--   OWNER tolak                           → approval_status = 'REJECTED', unit tetap 'Rusak' (bisa diajukan ulang).
--   OWNER input langsung (konfirmasi)     → approval_status = 'APPROVED' langsung, unit 'Sehat'.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. asset_repairs: kolom persetujuan servis
-- ---------------------------------------------------------------------------
DO $n8rep$
BEGIN
  IF to_regclass('public.asset_repairs') IS NULL THEN
    RAISE NOTICE 'Tabel public.asset_repairs belum ada: kolom approval dilewati (mode online memakai sync_records).';
    RETURN;
  END IF;

  ALTER TABLE public.asset_repairs ADD COLUMN IF NOT EXISTS approval_status VARCHAR(30) NOT NULL DEFAULT 'APPROVED';
  ALTER TABLE public.asset_repairs ADD COLUMN IF NOT EXISTS submitted_by UUID NULL;
  ALTER TABLE public.asset_repairs ADD COLUMN IF NOT EXISTS approved_by UUID NULL;
  ALTER TABLE public.asset_repairs ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ NULL;
  ALTER TABLE public.asset_repairs ADD COLUMN IF NOT EXISTS rejection_note TEXT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'asset_repairs_approval_status_check' AND conrelid = 'public.asset_repairs'::regclass
  ) THEN
    ALTER TABLE public.asset_repairs ADD CONSTRAINT asset_repairs_approval_status_check
      CHECK (approval_status IN ('MENUNGGU_ACC_OWNER', 'APPROVED', 'REJECTED'));
  END IF;

  -- FK ke users (nullable) bila tabel users relasional ada
  IF to_regclass('public.users') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'asset_repairs_submitted_by_fkey' AND conrelid = 'public.asset_repairs'::regclass
    ) THEN
      ALTER TABLE public.asset_repairs ADD CONSTRAINT asset_repairs_submitted_by_fkey
        FOREIGN KEY (submitted_by) REFERENCES public.users(user_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'asset_repairs_approved_by_fkey' AND conrelid = 'public.asset_repairs'::regclass
    ) THEN
      ALTER TABLE public.asset_repairs ADD CONSTRAINT asset_repairs_approved_by_fkey
        FOREIGN KEY (approved_by) REFERENCES public.users(user_id) ON DELETE SET NULL;
    END IF;
  END IF;

  CREATE INDEX IF NOT EXISTS idx_asset_repairs_approval_status ON public.asset_repairs (approval_status);
END;
$n8rep$;

-- ---------------------------------------------------------------------------
-- B. asset_units: flag "Menunggu ACC Servis"
--    condition_status tetap 4 nilai (Sehat/Rusak/Dibuang/Hilang) agar hitungan stok rusak
--    tidak berubah; status sementara ditandai repair_pending_id (diizinkan SPEC Notulen 8).
-- ---------------------------------------------------------------------------
DO $n8unit$
BEGIN
  IF to_regclass('public.asset_units') IS NULL THEN
    RAISE NOTICE 'Tabel public.asset_units belum ada: kolom repair_pending_id dilewati.';
    RETURN;
  END IF;
  ALTER TABLE public.asset_units ADD COLUMN IF NOT EXISTS repair_pending_id UUID NULL;
  CREATE INDEX IF NOT EXISTS idx_asset_units_repair_pending ON public.asset_units (repair_pending_id)
    WHERE repair_pending_id IS NOT NULL;
END;
$n8unit$;

-- ---------------------------------------------------------------------------
-- B2. task_masters: satuan Durasi Standar (Hari / Minggu / Bulan).
--     estimated_duration_days tetap dalam hari (1 Minggu = 7, 1 Bulan = 30) untuk perhitungan jadwal.
-- ---------------------------------------------------------------------------
DO $n8task$
BEGIN
  IF to_regclass('public.task_masters') IS NULL THEN
    RAISE NOTICE 'Tabel public.task_masters belum ada: kolom duration_unit dilewati.';
    RETURN;
  END IF;
  ALTER TABLE public.task_masters ADD COLUMN IF NOT EXISTS duration_unit VARCHAR(10) NOT NULL DEFAULT 'HARI';
  ALTER TABLE public.task_masters ADD COLUMN IF NOT EXISTS duration_value NUMERIC(10, 2) NULL;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'task_masters_duration_unit_check' AND conrelid = 'public.task_masters'::regclass
  ) THEN
    ALTER TABLE public.task_masters ADD CONSTRAINT task_masters_duration_unit_check
      CHECK (duration_unit IN ('HARI', 'MINGGU', 'BULAN'));
  END IF;
END;
$n8task$;

-- ---------------------------------------------------------------------------
-- C. Users.font_scale 4 level (SMALL/NORMAL/LARGE/XLARGE) — sudah dibuat Notulen 7,
--    ditegaskan ulang di sini (idempoten) bila migration_notulen7.sql terlewat.
-- ---------------------------------------------------------------------------
DO $n8font$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'app_accounts'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS font_scale VARCHAR(20) NOT NULL DEFAULT %L',
      t, 'NORMAL'
    );
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = t || '_font_scale_check' AND conrelid = ('public.' || t)::regclass
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (font_scale IN (%L, %L, %L, %L))',
        t, t || '_font_scale_check', 'SMALL', 'NORMAL', 'LARGE', 'XLARGE'
      );
    END IF;
  END LOOP;
END;
$n8font$;

-- ---------------------------------------------------------------------------
-- D. RLS online (sync_records): ADMIN_GUDANG / MANDOR hanya boleh MENGAJUKAN perbaikan
--    (approval_status = 'MENUNGGU_ACC_OWNER'); ACC / tolak / hapus = OWNER.
--    gk_can_write diperluas dari migration_notulen6.sql (CREATE OR REPLACE, isi lama dipertahankan).
-- ---------------------------------------------------------------------------
DO $outer$
BEGIN
  IF to_regclass('public.sync_records') IS NULL OR to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'sync_records belum ada: bagian RLS online dilewati.';
    RETURN;
  END IF;

  -- gk_stored dibuat ulang (sama dengan Notulen 6) agar migrasi ini juga jalan bila Notulen 6 terlewat
  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_stored(t TEXT, rid TEXT) RETURNS JSONB
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $body$
      SELECT data FROM public.sync_records WHERE table_name = t AND row_id = rid AND NOT deleted LIMIT 1
    $body$;
  $fn$;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_can_write(t TEXT, rid TEXT, d JSONB, del BOOLEAN) RETURNS BOOLEAN
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $body$
      SELECT CASE
        WHEN public.gk_my_role() IS NULL THEN FALSE
        WHEN public.gk_my_role() = 'OWNER' THEN TRUE
        WHEN t = 'users' THEN
          rid = public.gk_my_app_user_id() AND NOT del AND COALESCE(d->>'role', '') = public.gk_my_role()
          -- Notulen 6: izin harga hanya diubah OWNER
          AND COALESCE(d->>'can_view_prices', 'true') = COALESCE(public.gk_stored('users', rid)->>'can_view_prices', 'true')
        WHEN public.gk_owner_only_table(t) THEN FALSE
        -- Notulen 6: Modul Pembelian
        WHEN t = 'proc_purchase_requests' THEN
          CASE
            WHEN del THEN
              COALESCE(public.gk_stored(t, rid)->>'status', '') = 'MENUNGGU_OWNER'
              AND COALESCE(public.gk_stored(t, rid)->>'requested_by', '') = public.gk_my_app_user_id()
            ELSE
              COALESCE(d->>'status', '') = 'MENUNGGU_OWNER'
              AND COALESCE(public.gk_stored(t, rid)->>'status', 'MENUNGGU_OWNER') = 'MENUNGGU_OWNER'
          END
        WHEN t = 'proc_purchase_orders' THEN
          NOT del
          AND public.gk_stored(t, rid) IS NOT NULL
          AND COALESCE(d->>'status', '') IN ('DIKIRIM', 'DITERIMA_SEBAGIAN', 'SELESAI')
          AND COALESCE(public.gk_stored(t, rid)->>'status', '') IN ('DIKIRIM', 'DITERIMA_SEBAGIAN', 'SELESAI')
          AND (d->'grand_total') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'grand_total')
          AND (d->'supplier_id') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'supplier_id')
          AND (d->'payment_method') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'payment_method')
          AND (d->'tempo_days') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'tempo_days')
          AND (d->'due_date') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'due_date')
        WHEN t = 'proc_po_items' THEN
          NOT del
          AND public.gk_stored(t, rid) IS NOT NULL
          AND (d->'agreed_unit_price') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'agreed_unit_price')
          AND (d->'qty_ordered') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'qty_ordered')
          AND (d->'po_id') IS NOT DISTINCT FROM (public.gk_stored(t, rid)->'po_id')
        WHEN t = 'proc_suppliers' THEN NOT del
        WHEN t = 'unloading_discrepancies' THEN
          NOT del
          AND COALESCE(d->>'is_resolved_by_owner', 'false') = COALESCE(public.gk_stored(t, rid)->>'is_resolved_by_owner', 'false')
        -- Notulen 8: ACC Servis Aset
        WHEN t = 'asset_repairs' THEN
          NOT del
          AND COALESCE(d->>'approval_status', '') = 'MENUNGGU_ACC_OWNER'
          AND COALESCE(public.gk_stored(t, rid)->>'approval_status', 'MENUNGGU_ACC_OWNER') = 'MENUNGGU_ACC_OWNER'
        ELSE TRUE
      END
    $body$;
  $fn$;

  -- Proyek Supabase baru tidak otomatis memberi hak akses (error 42501): GRANT eksplisit.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_stored(TEXT, TEXT) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.gk_can_write(TEXT, TEXT, JSONB, BOOLEAN) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_stored(TEXT, TEXT) TO service_role;
    GRANT EXECUTE ON FUNCTION public.gk_can_write(TEXT, TEXT, JSONB, BOOLEAN) TO service_role;
  END IF;
END;
$outer$;

-- ---------------------------------------------------------------------------
-- E. GRANT tabel relasional yang diubah (bila ada) untuk service_role
-- ---------------------------------------------------------------------------
DO $n8grant$
DECLARE
  t TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['asset_repairs', 'asset_units', 'task_masters'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
    END IF;
  END LOOP;
END;
$n8grant$;

-- Selesai. Ringkasan:
--   * Kolom baru : asset_repairs.approval_status (DEFAULT 'APPROVED', CHECK 3 nilai), submitted_by,
--                  approved_by (UUID FK users, nullable), approved_at, rejection_note;
--                  asset_units.repair_pending_id (flag "Menunggu ACC Servis").
--                  task_masters.duration_unit (HARI/MINGGU/BULAN) + duration_value.
--   * font_scale : 4 nilai SMALL/NORMAL/LARGE/XLARGE (persentase tampilan diatur aplikasi:
--                  87,5% / 100% / 115% / 130%; teks isi Normal 11px).
--   * RLS online : non-OWNER hanya boleh menulis asset_repairs berstatus MENUNGGU_ACC_OWNER.
--   * Tabel Dexie: tidak ada tabel/index baru (field baru ikut SYNC_TABLES 'asset_repairs' & 'asset_units').
