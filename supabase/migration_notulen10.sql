-- ============================================================================
-- GudanKu — Migrasi NOTULEN 10 (QA 01 Des 2026, iPhone):
--   * Skala Satuan "Manual" yang bisa diedit (custom_units)
--   * Edit Harga Awal untuk SKU Aset & Master Material (+ tercatat di Riwayat Harga)
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ADD COLUMN IF NOT EXISTS,
--   INSERT ... ON CONFLICT DO NOTHING, CHECK yang dilonggarkan, dan GRANT. TIDAK ADA DROP TABLE.
-- * Setiap tabel dicek dulu dengan to_regclass(...). Tabel yang TIDAK ADA di database kamu
--   (misalnya database online yang menyimpan data aplikasi di sync_records) DILEWATI tanpa error.
--
-- Perlu dijalankan?
--   Aplikasi online menyimpan data di sync_records (JSONB), jadi field baru (custom_units,
--   initial_price, initial_price_date, sumber harga HARGA_AWAL) SUDAH tersinkron tanpa migrasi ini.
--   Migrasi ini hanya menjaga tabel relasional (bila ada) tetap sejalan dengan SPEC.md.
--   Menjalankannya aman; melewatkannya juga tidak membuat aplikasi error.
--
-- Pemetaan nama di notulen → tabel aplikasi:
--   Master_Unit_Scales → public.master_unit_scales
--   Asset_SKUs         → public.assets
--   Materials          → public.materials
--   Price_History      → public.external_price_references (source_category = 'HARGA_AWAL')
--                        + view v_price_history_all (dibaca apa adanya)
-- ============================================================================

DO $n10$
BEGIN
  -- --------------------------------------------------------------------------
  -- A. Master_Unit_Scales: kolom custom_units + skala "Manual" yang selalu ada
  -- --------------------------------------------------------------------------
  IF to_regclass('public.master_unit_scales') IS NOT NULL THEN
    ALTER TABLE public.master_unit_scales ADD COLUMN IF NOT EXISTS custom_units JSONB DEFAULT '[]'::jsonb;

    -- UUID tetap = sama dengan seed di aplikasi (src/lib/unitScales.ts), jadi tidak ganda saat sinkron.
    INSERT INTO public.master_unit_scales
      (scale_id, scale_name, item_scope, level_1_unit, level_2_unit, default_l1_to_l2, level_3_unit, default_l2_to_l3, notes, custom_units)
    VALUES
      ('9a9e0001-0000-4000-8000-00000000000b', 'Manual', 'MATERIAL', 'Manual', NULL, NULL, NULL, NULL,
       'Daftar satuan bebas untuk pilihan "Manual" di form Material (misal Batang untuk pipa, Lembar untuk triplek).',
       '["Box", "Sak", "Pickup", "Biji", "Pack", "Meter"]'::jsonb)
    ON CONFLICT DO NOTHING;
  ELSE
    RAISE NOTICE 'Lewati master_unit_scales: tabel tidak ada (data online di sync_records).';
  END IF;

  -- --------------------------------------------------------------------------
  -- B. Harga Awal: Asset_SKUs & Materials
  -- --------------------------------------------------------------------------
  IF to_regclass('public.assets') IS NOT NULL THEN
    ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS initial_price NUMERIC DEFAULT 0;
    ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS initial_price_date DATE;
  ELSE
    RAISE NOTICE 'Lewati assets: tabel tidak ada (data online di sync_records).';
  END IF;

  IF to_regclass('public.materials') IS NOT NULL THEN
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS initial_price NUMERIC DEFAULT 0;
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS initial_price_date DATE;
  ELSE
    RAISE NOTICE 'Lewati materials: tabel tidak ada (data online di sync_records).';
  END IF;

  -- --------------------------------------------------------------------------
  -- C. Price_History: izinkan sumber 'HARGA_AWAL' (entri dari menu Edit Harga Awal)
  -- --------------------------------------------------------------------------
  IF to_regclass('public.external_price_references') IS NOT NULL THEN
    ALTER TABLE public.external_price_references DROP CONSTRAINT IF EXISTS external_price_references_source_category_check;
    ALTER TABLE public.external_price_references ADD CONSTRAINT external_price_references_source_category_check
      CHECK (source_category IN ('TRANSAKSI_MANUAL', 'GOOGLE_SHEET', 'EXCEL', 'INTERNET', 'HARGA_AWAL'));
  ELSE
    RAISE NOTICE 'Lewati external_price_references: tabel tidak ada (data online di sync_records).';
  END IF;
END;
$n10$;
