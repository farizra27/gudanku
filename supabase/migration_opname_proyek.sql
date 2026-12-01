-- ============================================================================
-- GudanKu — Migrasi OPNAME PROYEK: opname material di semua lokasi (gudang & proyek)
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang. TIDAK ADA DROP TABLE.
-- * Jalankan di Supabase Dashboard → SQL Editor SETELAH migration_notulen9.sql.
-- * Data aplikasi online tersimpan di sync_records (JSONB), jadi transaksi OPNAME_PROYEK
--   langsung tersinkron TANPA perubahan tabel. Blok di bawah hanya menyesuaikan tabel relasional
--   material_transactions BILA tabel itu ada (database online mode umumnya tidak punya tabel ini,
--   sehingga migrasi ini cukup selesai tanpa mengubah apa pun).
-- ============================================================================

DO $opnproj$
BEGIN
  IF to_regclass('public.material_transactions') IS NULL THEN
    RAISE NOTICE 'Tabel public.material_transactions tidak ada (mode online sync_records) — tidak ada yang perlu diubah.';
    RETURN;
  END IF;

  -- Jenis transaksi baru: OPNAME_PROYEK (selisih fisik vs saldo material di proyek)
  ALTER TABLE public.material_transactions DROP CONSTRAINT IF EXISTS material_transactions_trx_type_check;
  ALTER TABLE public.material_transactions ADD CONSTRAINT material_transactions_trx_type_check
    CHECK (trx_type IN (
      'MASUK_SUPPLIER', 'KELUAR_PROYEK', 'RETUR_SISA_PROYEK', 'PENYESUAIAN_OPNAME', 'TRANSFER_GUDANG', 'OPNAME_PROYEK'
    ));

  -- Task berjalan yang menjadi dasar opname proyek
  ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS task_checklist_id VARCHAR(80);
  ALTER TABLE public.material_transactions ADD COLUMN IF NOT EXISTS task_name VARCHAR(250);
END;
$opnproj$;
