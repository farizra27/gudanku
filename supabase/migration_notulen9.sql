-- ============================================================================
-- GudanKu — Migrasi NOTULEN 9: Master Skala Satuan, Aset bertipe Set, skala fleksibel Material,
--           Recycle Bin (Super Delete) per Unit Aset & Master Material berstok 0
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya CREATE TABLE IF NOT EXISTS,
--   ALTER TABLE ... ADD COLUMN IF NOT EXISTS, INSERT ... ON CONFLICT DO NOTHING, CHECK yang dilonggarkan,
--   dan GRANT. TIDAK ADA DROP TABLE. Data lama tidak diubah.
-- * Jalankan di Supabase Dashboard → SQL Editor (sumber: Primary Database), SETELAH
--   migration_online1.sql → migration_online1_grants.sql → migration_notulen6.sql →
--   migration_notulen7.sql → migration_notulen8.sql → migration_notulen8_1.sql.
--
-- Pemetaan nama di notulen → tabel aplikasi:
--   Master_Unit_Scales → public.master_unit_scales (baru)
--   Asset_SKUs         → public.assets
--   Asset_Units        → public.asset_units
--   Materials          → public.materials
-- Data aplikasi online tersimpan di sync_records (JSONB) & tabel Dexie master_unit_scales (Dexie v8)
-- ikut SYNC_TABLES, jadi field baru langsung tersinkron ke semua HP. Kolom relasional di bawah menjaga
-- schema tetap sejalan dengan SPEC.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. Master_Unit_Scales — templat satuan beli & konversi berjenjang (1–3 tingkat)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.master_unit_scales (
  scale_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scale_name        VARCHAR(150) NOT NULL UNIQUE,
  item_scope        VARCHAR(10) NOT NULL DEFAULT 'MATERIAL',
  level_1_unit      VARCHAR(40) NOT NULL,
  level_2_unit      VARCHAR(40),
  default_l1_to_l2  NUMERIC(14, 4),
  level_3_unit      VARCHAR(40),
  default_l2_to_l3  NUMERIC(14, 4),
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $n9scope$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'master_unit_scales_scope_check') THEN
    ALTER TABLE public.master_unit_scales
      ADD CONSTRAINT master_unit_scales_scope_check CHECK (item_scope IN ('MATERIAL', 'ASET'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'master_unit_scales_conv_check') THEN
    ALTER TABLE public.master_unit_scales
      ADD CONSTRAINT master_unit_scales_conv_check CHECK (
        (default_l1_to_l2 IS NULL OR default_l1_to_l2 > 0) AND (default_l2_to_l3 IS NULL OR default_l2_to_l3 > 0)
      );
  END IF;
END;
$n9scope$;

-- Seed templat awal (UUID tetap = sama dengan seed di aplikasi, jadi tidak ganda saat sinkron)
INSERT INTO public.master_unit_scales
  (scale_id, scale_name, item_scope, level_1_unit, level_2_unit, default_l1_to_l2, level_3_unit, default_l2_to_l3, notes)
VALUES
  ('9a9e0001-0000-4000-8000-000000000001', 'Kayu / Bambu (Kubik → Lonjor)', 'MATERIAL', 'Kubik', 'Lonjor', 52, NULL, NULL, 'Contoh kayu: ±52 lonjor per kubik (sesuaikan ukuran kayu).'),
  ('9a9e0001-0000-4000-8000-000000000002', 'Keramik / Granit (Box → Biji)', 'MATERIAL', 'Box', 'Biji', 10, NULL, NULL, 'Granit umumnya 2–6 biji/box, keramik 10–16 biji/box.'),
  ('9a9e0001-0000-4000-8000-000000000003', 'Isian Cutter / Baut / Paku (Box → Pack → Biji)', 'MATERIAL', 'Box', 'Pack', 10, 'Biji', 10, NULL),
  ('9a9e0001-0000-4000-8000-000000000004', 'Air Bersih (Tandon / Tangki)', 'MATERIAL', 'Tandon/Tangki', NULL, NULL, NULL, NULL, NULL),
  ('9a9e0001-0000-4000-8000-000000000005', 'Cat / Thinner — Botol 0.5 Liter', 'MATERIAL', 'Botol', 'Liter', 0.5, NULL, NULL, NULL),
  ('9a9e0001-0000-4000-8000-000000000006', 'Cat / Thinner — Kaleng Kecil 2 Liter', 'MATERIAL', 'Kaleng', 'Liter', 2, NULL, NULL, NULL),
  ('9a9e0001-0000-4000-8000-000000000007', 'Cat / Thinner — Kaleng Besar 5 Liter', 'MATERIAL', 'Kaleng', 'Liter', 5, NULL, NULL, NULL),
  ('9a9e0001-0000-4000-8000-000000000008', 'Cat / Thinner — Pail (16–25 Kg)', 'MATERIAL', 'Pail', 'Kg', 20, NULL, NULL, 'Isi pail 16–25 Kg tergantung merk: edit per barang.'),
  ('9a9e0001-0000-4000-8000-000000000009', 'Material Curah / Paku Kiloan (Kg)', 'MATERIAL', 'Kg', NULL, NULL, NULL, NULL, NULL),
  ('9a9e0001-0000-4000-8000-00000000000a', 'Aset Satu Kesatuan (Set)', 'ASET', 'Set', NULL, NULL, NULL, NULL, 'Isi kelengkapan set ditulis per SKU (misal 1x Bor, 2x Baterai, 1x Charger).')
ON CONFLICT DO NOTHING;

ALTER TABLE public.master_unit_scales ENABLE ROW LEVEL SECURITY;
DO $n9mus$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'master_unit_scales' AND policyname = 'mus_read_signed_in') THEN
    CREATE POLICY mus_read_signed_in ON public.master_unit_scales FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON public.master_unit_scales TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.master_unit_scales TO service_role;
  END IF;
END;
$n9mus$;

-- ---------------------------------------------------------------------------
-- B. Aset bertipe Set (Asset_SKUs) & skala fleksibel Material
-- ---------------------------------------------------------------------------
DO $n9cols$
BEGIN
  IF to_regclass('public.assets') IS NOT NULL THEN
    ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS is_set BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS set_contents TEXT;
    ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS unit_scale_id UUID;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assets_unit_scale_fk') THEN
      ALTER TABLE public.assets
        ADD CONSTRAINT assets_unit_scale_fk FOREIGN KEY (unit_scale_id)
        REFERENCES public.master_unit_scales(scale_id) ON DELETE SET NULL;
    END IF;
  ELSE
    RAISE NOTICE 'Tabel public.assets belum ada: kolom Set dilewati.';
  END IF;

  IF to_regclass('public.materials') IS NOT NULL THEN
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS unit_scale_id UUID;
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS level_2_unit VARCHAR(40);
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS level_3_unit VARCHAR(40);
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS conv_2_to_3 NUMERIC(14, 4);
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS custom_conversion_note TEXT;
    -- C. Recycle Bin Master Material
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'materials_unit_scale_fk') THEN
      ALTER TABLE public.materials
        ADD CONSTRAINT materials_unit_scale_fk FOREIGN KEY (unit_scale_id)
        REFERENCES public.master_unit_scales(scale_id) ON DELETE SET NULL;
    END IF;
    -- Satuan beli tidak lagi terbatas Box/Dus/Sak/Pickup (Kubik, Botol, Kaleng, Pail, Kg, ...).
    -- Hanya melonggarkan CHECK; data lama tetap valid.
    ALTER TABLE public.materials DROP CONSTRAINT IF EXISTS materials_purchase_unit_check;
    ALTER TABLE public.materials DROP CONSTRAINT IF EXISTS materials_remaining_unit_check;
    CREATE INDEX IF NOT EXISTS idx_materials_archived ON public.materials (is_archived);
  ELSE
    RAISE NOTICE 'Tabel public.materials belum ada: kolom skala satuan dilewati.';
  END IF;

  -- C. Super Delete per unit aset (hanya unit Hilang / Dibuang). Riwayat mutasi tetap tersimpan.
  IF to_regclass('public.asset_units') IS NOT NULL THEN
    ALTER TABLE public.asset_units ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE public.asset_units ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_asset_units_archived ON public.asset_units (is_archived);
  ELSE
    RAISE NOTICE 'Tabel public.asset_units belum ada: kolom Recycle Bin unit dilewati.';
  END IF;
END;
$n9cols$;

-- Selesai. Ringkasan:
--   * Tabel baru : master_unit_scales (+ 10 templat awal, RLS baca untuk user login, GRANT eksplisit).
--   * Kolom baru : assets.is_set / set_contents / unit_scale_id;
--                  materials.unit_scale_id / level_2_unit / level_3_unit / conv_2_to_3 /
--                  custom_conversion_note / is_archived / archived_at;
--                  asset_units.is_archived / archived_at.
--   * CHECK satuan materials dilonggarkan (satuan dari Master Skala Satuan).
--   * Tabel Dexie: master_unit_scales (Dexie v8, ikut SYNC_TABLES). Tidak ada perubahan RLS sync_records:
--     Master Skala Satuan boleh dikelola OWNER & ADMIN_GUDANG (sama seperti Master Kategori).
