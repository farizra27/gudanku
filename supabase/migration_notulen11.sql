-- ============================================================================
-- GudanKu — Migrasi NOTULEN 11 (QA 02 Des 2026, iPhone 15):
--   * Link Google Maps per gudang (Pin Lokasi di Detail Riwayat Mutasi)
--   * Transfer antar Gudang + Edit Posisi Akurat per item mutasi
--   * Toggle aturan Opname + task Input Manual (+ Merge task)
--   * Asal foto (unggahan / sampel) untuk Master Foto
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ADD COLUMN IF NOT EXISTS,
--   CHECK yang dilonggarkan, dan INSERT ... ON CONFLICT DO NOTHING. TIDAK ADA DROP TABLE.
-- * Setiap tabel dicek dulu dengan to_regclass(...). Tabel yang TIDAK ADA di database kamu
--   (misalnya database online yang menyimpan data aplikasi di sync_records) DILEWATI tanpa error.
--
-- Perlu dijalankan?
--   Aplikasi online menyimpan data di sync_records (JSONB) dan pengaturan bersama di baris
--   app_settings milik sync_records, jadi semua field baru SUDAH tersinkron tanpa migrasi ini.
--   Migrasi ini hanya menjaga tabel relasional (bila ada) tetap sejalan dengan SPEC.md.
--   Menjalankannya aman; melewatkannya juga tidak membuat aplikasi error.
--
-- Pemetaan nama di notulen → tabel aplikasi:
--   Warehouses                         → public.warehouses
--   mutation_items / transaction_items → public.asset_movements (per unit aset)
--                                        + public.material_transactions (per batch material)
--   Accurate_Positions                 → public.accurate_positions
--   Master_Tasks / Work_Progress_Masters → public.task_masters
--   app settings                       → public.app_settings
--   'TRANSFER_ANTAR_GUDANG'            → aplikasi memakai kode 'TRANSFER_GUDANG' (label "Transfer antar
--                                        Gudang"); kedua kode diizinkan di CHECK di bawah.
-- ============================================================================

DO $n11$
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. Warehouses: link Google Maps
  -- --------------------------------------------------------------------------
  IF to_regclass('public.warehouses') IS NOT NULL THEN
    ALTER TABLE public.warehouses ADD COLUMN IF NOT EXISTS google_maps_url TEXT;
  ELSE
    RAISE NOTICE 'Lewati warehouses: tabel tidak ada (data online di sync_records).';
  END IF;

  -- --------------------------------------------------------------------------
  -- 2a. Tipe transaksi Transfer antar Gudang
  -- --------------------------------------------------------------------------
  IF to_regclass('public.material_transactions') IS NOT NULL THEN
    ALTER TABLE public.material_transactions DROP CONSTRAINT IF EXISTS material_transactions_trx_type_check;
    ALTER TABLE public.material_transactions ADD CONSTRAINT material_transactions_trx_type_check
      CHECK (trx_type IN (
        'MASUK_SUPPLIER', 'KELUAR_PROYEK', 'RETUR_SISA_PROYEK', 'PENYESUAIAN_OPNAME',
        'TRANSFER_GUDANG', 'TRANSFER_ANTAR_GUDANG', 'OPNAME_PROYEK'
      ));
    -- 2b. Posisi Akurat per item mutasi material + task opname manual
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS accurate_position_id UUID;
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS accurate_position_name VARCHAR(180);
    ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS task_master_id UUID;
  ELSE
    RAISE NOTICE 'Lewati material_transactions: tabel tidak ada (data online di sync_records).';
  END IF;

  IF to_regclass('public.asset_movements') IS NOT NULL THEN
    ALTER TABLE public.asset_movements DROP CONSTRAINT IF EXISTS asset_movements_movement_type_check;
    ALTER TABLE public.asset_movements ADD CONSTRAINT asset_movements_movement_type_check
      CHECK (movement_type IN (
        'KELUAR_PROYEK', 'KEMBALI_GUDANG', 'TRANSFER_PROYEK', 'MASUK_SERVIS', 'SELESAI_SERVIS',
        'HAPUS_ASET', 'MASUK_SUPPLIER', 'TRANSFER_GUDANG', 'TRANSFER_ANTAR_GUDANG'
      ));
    -- 2b. Posisi Akurat per unit aset yang ditransfer
    ALTER TABLE public.asset_movements ADD COLUMN IF NOT EXISTS accurate_position_id UUID;
    ALTER TABLE public.asset_movements ADD COLUMN IF NOT EXISTS accurate_position_name VARCHAR(180);
  ELSE
    RAISE NOTICE 'Lewati asset_movements: tabel tidak ada (data online di sync_records).';
  END IF;

  -- FK ke Accurate_Positions hanya bila kedua tabel ada (NOT VALID: data lama tidak diperiksa ulang)
  IF to_regclass('public.accurate_positions') IS NOT NULL THEN
    IF to_regclass('public.asset_movements') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'asset_movements_accurate_position_fk') THEN
      BEGIN
        ALTER TABLE public.asset_movements
          ADD CONSTRAINT asset_movements_accurate_position_fk
          FOREIGN KEY (accurate_position_id) REFERENCES public.accurate_positions(position_id) ON DELETE SET NULL NOT VALID;
      EXCEPTION WHEN others THEN
        RAISE NOTICE 'FK asset_movements → accurate_positions dilewati: %', SQLERRM;
      END;
    END IF;
    IF to_regclass('public.material_transactions') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'material_transactions_accurate_position_fk') THEN
      BEGIN
        ALTER TABLE public.material_transactions
          ADD CONSTRAINT material_transactions_accurate_position_fk
          FOREIGN KEY (accurate_position_id) REFERENCES public.accurate_positions(position_id) ON DELETE SET NULL NOT VALID;
      EXCEPTION WHEN others THEN
        RAISE NOTICE 'FK material_transactions → accurate_positions dilewati: %', SQLERRM;
      END;
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 3. Master Task: penanda Input Manual dari Opname + Merge
  -- --------------------------------------------------------------------------
  IF to_regclass('public.task_masters') IS NOT NULL THEN
    ALTER TABLE public.task_masters ADD COLUMN IF NOT EXISTS is_manual_opname_input BOOLEAN DEFAULT FALSE;
    ALTER TABLE public.task_masters ADD COLUMN IF NOT EXISTS manual_input_at TIMESTAMPTZ;
    ALTER TABLE public.task_masters ADD COLUMN IF NOT EXISTS merged_into_task_id UUID;
  ELSE
    RAISE NOTICE 'Lewati task_masters: tabel tidak ada (data online di sync_records).';
  END IF;

  -- Toggle aturan Opname (global)
  IF to_regclass('public.app_settings') IS NOT NULL THEN
    ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS opname_require_active_task BOOLEAN DEFAULT TRUE;
  ELSE
    RAISE NOTICE 'Lewati app_settings: tabel tidak ada (pengaturan online di sync_records).';
  END IF;

  -- --------------------------------------------------------------------------
  -- 4. Master Foto: asal foto (UPLOAD / SAMPLE)
  -- --------------------------------------------------------------------------
  IF to_regclass('public.asset_units') IS NOT NULL THEN
    ALTER TABLE public.asset_units ADD COLUMN IF NOT EXISTS photo_source VARCHAR(10);
  ELSE
    RAISE NOTICE 'Lewati asset_units: tabel tidak ada (data online di sync_records).';
  END IF;
  IF to_regclass('public.materials') IS NOT NULL THEN
    ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS photo_source VARCHAR(10);
  ELSE
    RAISE NOTICE 'Lewati materials: tabel tidak ada (data online di sync_records).';
  END IF;
END;
$n11$;
