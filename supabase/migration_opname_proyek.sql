-- ============================================================================
-- GudanKu — Migrasi OPNAME PROYEK: opname material di semua lokasi (gudang & proyek)
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ALTER TABLE ... ADD COLUMN IF NOT EXISTS
--   dan CHECK trx_type yang dilonggarkan (nilai lama tetap valid). TIDAK ADA DROP TABLE.
-- * Jalankan di Supabase Dashboard → SQL Editor SETELAH migration_notulen9.sql.
-- * Data aplikasi online tersimpan di sync_records (JSONB), jadi transaksi OPNAME_PROYEK
--   langsung tersinkron. Kolom di bawah menjaga tabel relasional sejalan dengan SPEC.
-- ============================================================================

-- Jenis transaksi baru: OPNAME_PROYEK (selisih fisik vs saldo material di proyek)
ALTER TABLE public.material_transactions DROP CONSTRAINT IF EXISTS material_transactions_trx_type_check;
ALTER TABLE public.material_transactions ADD CONSTRAINT material_transactions_trx_type_check
  CHECK (trx_type IN (
    'MASUK_SUPPLIER', 'KELUAR_PROYEK', 'RETUR_SISA_PROYEK', 'PENYESUAIAN_OPNAME', 'TRANSFER_GUDANG', 'OPNAME_PROYEK'
  ));

-- Task berjalan yang menjadi dasar opname proyek
ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS task_checklist_id VARCHAR(80);
ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS task_name VARCHAR(250);
