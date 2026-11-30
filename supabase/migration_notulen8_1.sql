-- ============================================================================
-- GudanKu — Migrasi NOTULEN 8.1: Tema Mode Siang/Malam per user & Retensi 24 Jam Media Non-Produk
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya CREATE TABLE IF NOT EXISTS,
--   ALTER TABLE ... ADD COLUMN IF NOT EXISTS, ADD CONSTRAINT bila belum ada,
--   CREATE OR REPLACE FUNCTION, dan GRANT. TIDAK ADA DROP TABLE.
-- * Jalankan di Supabase Dashboard → SQL Editor (sumber: Primary Database), SETELAH
--   migration_online1.sql → migration_online1_grants.sql → migration_notulen6.sql →
--   migration_notulen7.sql → migration_notulen8.sql.
--
-- Pemetaan ke model online:
--   "Users.theme_mode"       → kolom users (relasional, schema.sql) + app_accounts (akun login).
--                              Record users dari Dexie tersimpan di sync_records (JSONB), jadi field
--                              theme_mode ikut tersinkron ke semua HP tanpa perubahan kolom.
--   "Media_Retention_Logs"   → tabel media_retention_logs. Di aplikasi (Dexie) tabel ini ikut
--                              SYNC_TABLES sehingga tersimpan juga di sync_records; tabel relasional
--                              di bawah menjaga schema tetap sejalan & bisa dipakai cron server.
--   Foto Produk (assets.photo_url / Asset_SKUs.image_url, materials.motif_photo_url / Materials.image_url)
--   TIDAK dicatat di sini: permanen.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. Preferensi tema per user: theme_mode ('LIGHT' | 'DARK' | 'AUTO_SUNRISE_SUNSET')
-- ---------------------------------------------------------------------------
DO $n81theme$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'app_accounts'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS theme_mode VARCHAR(20) DEFAULT %L', t, 'LIGHT');
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = t || '_theme_mode_check' AND conrelid = ('public.' || t)::regclass
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (theme_mode IS NULL OR theme_mode IN (%L, %L, %L))',
          t, t || '_theme_mode_check', 'LIGHT', 'DARK', 'AUTO_SUNRISE_SUNSET'
        );
      END IF;
    ELSE
      RAISE NOTICE 'Tabel public.% belum ada: kolom theme_mode dilewati.', t;
    END IF;
  END LOOP;
END;
$n81theme$;

-- Fungsi: user yang login menyimpan tema akunnya sendiri (app_accounts read-only untuk browser)
DO $n81themefn$
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'app_accounts belum ada: fungsi gk_set_my_theme_mode dilewati.';
    RETURN;
  END IF;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_set_my_theme_mode(p_mode TEXT) RETURNS TEXT
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE
      v TEXT := upper(trim(COALESCE(p_mode, '')));
    BEGIN
      IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Harus login untuk menyimpan tema.' USING ERRCODE = '42501';
      END IF;
      IF v NOT IN ('LIGHT', 'DARK', 'AUTO_SUNRISE_SUNSET') THEN
        RAISE EXCEPTION 'Tema tidak dikenal: %', p_mode USING ERRCODE = '22023';
      END IF;
      UPDATE public.app_accounts
        SET theme_mode = v, updated_at = now()
        WHERE auth_user_id = auth.uid() AND is_active;
      RETURN v;
    END;
    $body$;
  $fn$;

  REVOKE ALL ON FUNCTION public.gk_set_my_theme_mode(TEXT) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.gk_set_my_theme_mode(TEXT) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_theme_mode(TEXT) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_theme_mode(TEXT) TO service_role;
  END IF;
END;
$n81themefn$;

-- ---------------------------------------------------------------------------
-- B. Media_Retention_Logs — pelacakan retensi 24 jam media non-produk
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_retention_logs (
  media_id UUID PRIMARY KEY,
  bucket_name VARCHAR(100) NOT NULL DEFAULT 'inline',
  file_path TEXT NOT NULL UNIQUE,
  public_url TEXT,
  media_category VARCHAR(30) NOT NULL,
  source_table VARCHAR(100) NOT NULL,
  source_record_id VARCHAR(200) NOT NULL,
  source_column VARCHAR(100) NOT NULL,
  owner_first_viewed_at TIMESTAMPTZ,
  scheduled_delete_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Kolom tambahan (bila tabel sudah ada dari versi uji sebelumnya)
ALTER TABLE public.media_retention_logs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.media_retention_logs ADD COLUMN IF NOT EXISTS last_viewed_by VARCHAR(100);

DO $n81mrl$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'media_retention_logs_category_check') THEN
    ALTER TABLE public.media_retention_logs ADD CONSTRAINT media_retention_logs_category_check CHECK (
      media_category IN ('NOTA_PEMBELIAN', 'BUKTI_SERVIS', 'VIDEO_SERVIS', 'BUKTI_MUTASI', 'BUKTI_CROSSCHECK', 'FOTO_RUSAK')
    );
  END IF;
END;
$n81mrl$;

CREATE INDEX IF NOT EXISTS media_retention_logs_due_idx
  ON public.media_retention_logs (scheduled_delete_at)
  WHERE NOT is_deleted AND scheduled_delete_at IS NOT NULL;

-- RLS: semua user login boleh membaca; tulis lewat aplikasi (sync_records) atau service_role (cron).
ALTER TABLE public.media_retention_logs ENABLE ROW LEVEL SECURITY;
DO $n81mrlpol$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'media_retention_logs' AND policyname = 'mrl_read_signed_in') THEN
    CREATE POLICY mrl_read_signed_in ON public.media_retention_logs FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON public.media_retention_logs TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_retention_logs TO service_role;
  END IF;
END;
$n81mrlpol$;

-- ---------------------------------------------------------------------------
-- C. RLS sync_records: cabang media_retention_logs (hitung mundur hanya dimulai OWNER)
-- ---------------------------------------------------------------------------
DO $n81rls$
BEGIN
  IF to_regclass('public.sync_records') IS NULL OR to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'sync_records belum ada: bagian RLS online dilewati.';
    RETURN;
  END IF;

  -- gk_stored & gk_can_write dibuat ulang (isi Notulen 6/8 dipertahankan + cabang media_retention_logs)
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
        -- Notulen 8.1: log retensi media. Selain OWNER boleh mencatat "dilihat", tetapi tidak boleh
        -- memulai / mengubah hitung mundur 24 jam maupun menandai terhapus.
        WHEN t = 'media_retention_logs' THEN
          NOT del
          AND COALESCE(d->>'owner_first_viewed_at', '') = COALESCE(public.gk_stored(t, rid)->>'owner_first_viewed_at', '')
          AND COALESCE(d->>'scheduled_delete_at', '') = COALESCE(public.gk_stored(t, rid)->>'scheduled_delete_at', '')
          AND COALESCE(d->>'is_deleted', 'false') = COALESCE(public.gk_stored(t, rid)->>'is_deleted', 'false')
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
$n81rls$;

-- Selesai. Ringkasan:
--   * Kolom baru : users.theme_mode, app_accounts.theme_mode (VARCHAR(20) DEFAULT 'LIGHT', CHECK 3 nilai).
--   * Fungsi baru: gk_set_my_theme_mode(TEXT) — authenticated & service_role.
--   * Tabel baru : media_retention_logs (+ index jatuh tempo, RLS baca untuk user login).
--   * gk_can_write diperbarui: cabang media_retention_logs.
--   * Tabel Dexie: media_retention_logs (Dexie v7, ikut SYNC_TABLES).
