-- ============================================================================
-- GudanKu — Migrasi Update 10 Des 2026: Skala Satuan di Masuk Suplier + Hitung Nyata (hebel Kubik → Biji)
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ADD COLUMN IF NOT EXISTS. TIDAK ADA DROP TABLE.
-- * Setiap tabel dicek dulu dengan to_regclass(...). Tabel yang TIDAK ADA (database online yang
--   menyimpan data aplikasi di sync_records) DILEWATI tanpa error.
--
-- Perlu dijalankan?
--   Aplikasi online menyimpan data di sync_records (JSONB), jadi field baru (uncertain_conversion,
--   input_unit, input_qty, l1_qty) SUDAH tersinkron tanpa migrasi ini. Migrasi ini hanya menjaga
--   tabel relasional (bila ada) tetap sejalan dengan SPEC.md §3al.
-- ============================================================================

DO $skala$
BEGIN
  IF to_regclass('public.master_unit_scales') IS NOT NULL THEN
    ALTER TABLE public.master_unit_scales ADD COLUMN IF NOT EXISTS uncertain_conversion BOOLEAN DEFAULT FALSE;
  END IF;

  IF to_regclass('public.materials') IS NOT NULL THEN
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS uncertain_conversion BOOLEAN DEFAULT FALSE;
  END IF;

  IF to_regclass('public.material_stocks') IS NOT NULL THEN
    ALTER TABLE public.material_stocks ADD COLUMN IF NOT EXISTS input_unit TEXT;
    ALTER TABLE public.material_stocks ADD COLUMN IF NOT EXISTS input_qty NUMERIC;
    ALTER TABLE public.material_stocks ADD COLUMN IF NOT EXISTS l1_qty NUMERIC;
  END IF;

  IF to_regclass('public.material_transactions') IS NOT NULL THEN
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS input_unit TEXT;
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS input_qty NUMERIC;
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS l1_qty NUMERIC;
  END IF;
END
$skala$;
