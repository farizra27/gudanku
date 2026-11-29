-- ============================================================================
-- GudanKu — Migrasi NOTULEN 6: Jembatan Modul Pembelian (/pembelian),
--           Granular Price Permission & Cross-Check Bongkar Muat
-- ----------------------------------------------------------------------------
-- ATURAN WAJIB: TIDAK ADA DROP TABLE. Hanya CREATE TABLE IF NOT EXISTS,
-- ALTER TABLE ... ADD COLUMN IF NOT EXISTS, dan CREATE OR REPLACE FUNCTION.
-- Aman dijalankan berulang kali.
--
-- Urutan menjalankan:
--   * Mode ONLINE (Supabase untuk multi-HP): jalankan migration_online1.sql dulu, lalu file ini.
--     Bagian B (RLS sync_records) yang dipakai aplikasi. Bagian A otomatis menyesuaikan:
--     kolom/FK ke tabel lama (users, projects, materials, assets, ...) hanya dibuat bila tabel
--     lama itu memang ada, jadi file ini tidak gagal di database yang hanya berisi online1.
--   * Skema relasional lengkap (schema.sql → migration_update2 → notulen3_4 → notulen5):
--     jalankan file ini sesudahnya; semua kolom & FK ikut dibuat.
--
-- Catatan tipe: kunci master lama berupa VARCHAR (project_id, asset_id = sku_id, material_id,
-- batch_id surat jalan), sedangkan users.user_id & warehouses.warehouse_id berupa UUID.
-- FK di bawah mengikuti tipe kunci master yang sudah ada (zero-duplication, tanpa katalog baru).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: tambah FK hanya bila tabel induk ada & constraint belum ada (idempoten)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gk_n6_add_fk(
  p_table TEXT, p_constraint TEXT, p_column TEXT, p_ref_table TEXT, p_ref_column TEXT, p_on TEXT DEFAULT ''
) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('public.' || p_table) IS NULL OR to_regclass('public.' || p_ref_table) IS NULL THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = p_constraint) THEN
    RETURN;
  END IF;
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I (%I) %s',
                 p_table, p_constraint, p_column, p_ref_table, p_ref_column, p_on);
END;
$$;

-- Helper: ADD COLUMN IF NOT EXISTS hanya bila tabelnya ada
CREATE OR REPLACE FUNCTION public.gk_n6_add_col(p_table TEXT, p_column_def TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('public.' || p_table) IS NULL THEN
    RETURN;
  END IF;
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS %s', p_table, p_column_def);
END;
$$;

-- ============================================================================
-- A.1  GRANULAR PERMISSION HARGA (Users.can_view_prices, default TRUE)
-- ============================================================================
SELECT public.gk_n6_add_col('users', 'can_view_prices BOOLEAN NOT NULL DEFAULT TRUE');

-- ============================================================================
-- A.2  TABEL JEMBATAN MODUL PEMBELIAN (/pembelian)
-- ============================================================================
CREATE TABLE IF NOT EXISTS proc_suppliers (
  supplier_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_name         VARCHAR(150) NOT NULL,
  pic_name              VARCHAR(150),
  whatsapp_phone        VARCHAR(30),
  default_payment_type  VARCHAR(20) NOT NULL DEFAULT 'TUNAI'
                        CHECK (default_payment_type IN ('TUNAI', 'TRANSFER_LANGSUNG', 'TEMPO')),
  default_tempo_days    INT NOT NULL DEFAULT 0 CHECK (default_tempo_days >= 0),
  bank_info             TEXT,
  address               TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proc_purchase_requests (
  pr_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_number     VARCHAR(40) NOT NULL UNIQUE,
  project_id    VARCHAR(60),                -- FK projects(project_id), nullable (stok gudang)
  source_type   VARCHAR(20) NOT NULL DEFAULT 'MANUAL' CHECK (source_type IN ('URGENT_GUDANG', 'MANUAL')),
  requested_by  UUID,                       -- FK users(user_id)
  status        VARCHAR(20) NOT NULL DEFAULT 'MENUNGGU_OWNER'
                CHECK (status IN ('MENUNGGU_OWNER', 'DISETUJUI', 'DITOLAK', 'JADI_PO')),
  needed_date   DATE,
  notes         TEXT,
  reviewed_by   UUID,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proc_pr_items (
  pr_item_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_id             UUID NOT NULL REFERENCES proc_purchase_requests(pr_id) ON DELETE CASCADE,
  item_type         VARCHAR(10) NOT NULL CHECK (item_type IN ('MATERIAL', 'ASET')),
  material_id       VARCHAR(60),            -- FK materials(material_id)
  sku_id            VARCHAR(60),            -- FK assets(asset_id) = Asset_SKUs
  custom_item_name  VARCHAR(200),
  qty_requested     NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (qty_requested >= 0),
  unit              VARCHAR(30) NOT NULL DEFAULT 'Unit'
);

CREATE TABLE IF NOT EXISTS proc_purchase_orders (
  po_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number              VARCHAR(40) NOT NULL UNIQUE,
  pr_id                  UUID REFERENCES proc_purchase_requests(pr_id) ON DELETE SET NULL,
  supplier_id            UUID NOT NULL REFERENCES proc_suppliers(supplier_id),
  project_id             VARCHAR(60),       -- FK projects(project_id)
  delivery_warehouse_id  UUID,              -- FK warehouses(warehouse_id)
  payment_method         VARCHAR(20) NOT NULL DEFAULT 'TUNAI'
                         CHECK (payment_method IN ('TUNAI', 'TRANSFER_LANGSUNG', 'TEMPO')),
  tempo_days             INT NOT NULL DEFAULT 0 CHECK (tempo_days >= 0),
  due_date               DATE,
  grand_total            NUMERIC(16, 2) NOT NULL DEFAULT 0,
  status                 VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT', 'DIKIRIM', 'DITERIMA_SEBAGIAN', 'SELESAI', 'DIBATALKAN')),
  notes                  TEXT,
  created_by             UUID,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proc_po_items (
  po_item_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id              UUID NOT NULL REFERENCES proc_purchase_orders(po_id) ON DELETE CASCADE,
  material_id        VARCHAR(60),           -- FK materials(material_id)
  sku_id             VARCHAR(60),           -- FK assets(asset_id)
  item_name          VARCHAR(200) NOT NULL,
  qty_ordered        NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (qty_ordered >= 0),
  qty_received       NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
  agreed_unit_price  NUMERIC(16, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS proc_po_receipt_links (
  link_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id              UUID NOT NULL REFERENCES proc_purchase_orders(po_id) ON DELETE CASCADE,
  po_item_id         UUID NOT NULL REFERENCES proc_po_items(po_item_id) ON DELETE CASCADE,
  surat_jalan_code   VARCHAR(80) NOT NULL,  -- surat_jalan_batches.batch_id (Masuk Suplier)
  qty_received       NUMERIC(14, 2) NOT NULL DEFAULT 0,
  invoice_number     VARCHAR(80),
  invoice_photo_url  TEXT,
  matching_status    VARCHAR(10) NOT NULL DEFAULT 'SESUAI' CHECK (matching_status IN ('SESUAI', 'SELISIH')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proc_pr_status ON proc_purchase_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proc_pr_items_pr ON proc_pr_items (pr_id);
CREATE INDEX IF NOT EXISTS idx_proc_po_status ON proc_purchase_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proc_po_items_po ON proc_po_items (po_id);
CREATE INDEX IF NOT EXISTS idx_proc_po_links_po ON proc_po_receipt_links (po_id);

-- FK ke master existing (hanya bila tabel master ada)
SELECT public.gk_n6_add_fk('proc_purchase_requests', 'fk_proc_pr_project', 'project_id', 'projects', 'project_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_purchase_requests', 'fk_proc_pr_requested_by', 'requested_by', 'users', 'user_id');
SELECT public.gk_n6_add_fk('proc_pr_items', 'fk_proc_pr_items_material', 'material_id', 'materials', 'material_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_pr_items', 'fk_proc_pr_items_sku', 'sku_id', 'assets', 'asset_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_purchase_orders', 'fk_proc_po_project', 'project_id', 'projects', 'project_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_purchase_orders', 'fk_proc_po_warehouse', 'delivery_warehouse_id', 'warehouses', 'warehouse_id');
SELECT public.gk_n6_add_fk('proc_po_items', 'fk_proc_po_items_material', 'material_id', 'materials', 'material_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_po_items', 'fk_proc_po_items_sku', 'sku_id', 'assets', 'asset_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('proc_po_receipt_links', 'fk_proc_po_links_sj', 'surat_jalan_code', 'surat_jalan_batches', 'batch_id', 'ON UPDATE CASCADE');

-- ============================================================================
-- A.3  CROSS-CHECK BONGKAR MUAT & LAPORAN SELISIH
-- ============================================================================
-- Header mutasi (Surat Jalan / Masuk Suplier / Kirim ke Proyek / Transfer / Retur).
-- Batch LAMA otomatis ditandai 'SESUAI' (sudah diterima sebelum fitur ini ada) hanya saat kolom
-- pertama kali dibuat, lalu default kolom = 'MENUNGGU_CROSSCHECK' untuk transaksi baru.
DO $$
BEGIN
  IF to_regclass('public.surat_jalan_batches') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'surat_jalan_batches' AND column_name = 'crosscheck_status') THEN
    ALTER TABLE public.surat_jalan_batches ADD COLUMN crosscheck_status VARCHAR(30);
    UPDATE public.surat_jalan_batches SET crosscheck_status = 'SESUAI' WHERE crosscheck_status IS NULL;
    ALTER TABLE public.surat_jalan_batches ALTER COLUMN crosscheck_status SET DEFAULT 'MENUNGGU_CROSSCHECK';
    ALTER TABLE public.surat_jalan_batches ALTER COLUMN crosscheck_status SET NOT NULL;
    ALTER TABLE public.surat_jalan_batches ADD CONSTRAINT chk_sj_crosscheck_status
      CHECK (crosscheck_status IN ('MENUNGGU_CROSSCHECK', 'SESUAI', 'SELISIH'));
  END IF;
END;
$$;
SELECT public.gk_n6_add_col('surat_jalan_batches', 'crosscheck_pic_name VARCHAR(150)');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'crosscheck_verified_by UUID');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'crosscheck_photo_url TEXT');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'crosscheck_notes TEXT');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'crosscheck_at TIMESTAMPTZ');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'po_id UUID');
SELECT public.gk_n6_add_col('surat_jalan_batches', 'invoice_number VARCHAR(80)');
SELECT public.gk_n6_add_fk('surat_jalan_batches', 'fk_sj_crosscheck_verified_by', 'crosscheck_verified_by', 'users', 'user_id');
SELECT public.gk_n6_add_fk('surat_jalan_batches', 'fk_sj_po', 'po_id', 'proc_purchase_orders', 'po_id', 'ON DELETE SET NULL');

-- Detail item mutasi: aset per unit (asset_movements) & material (material_transactions)
SELECT public.gk_n6_add_col('asset_movements', 'crosscheck_status VARCHAR(30)');
SELECT public.gk_n6_add_col('asset_movements', 'qty_sent NUMERIC(14, 2)');
SELECT public.gk_n6_add_col('asset_movements', 'qty_received_good NUMERIC(14, 2)');
SELECT public.gk_n6_add_col('asset_movements', 'qty_missing NUMERIC(14, 2) NOT NULL DEFAULT 0');
SELECT public.gk_n6_add_col('asset_movements', 'qty_damaged NUMERIC(14, 2) NOT NULL DEFAULT 0');
SELECT public.gk_n6_add_col('asset_movements', 'po_item_id UUID');
SELECT public.gk_n6_add_col('material_transactions', 'crosscheck_status VARCHAR(30)');
SELECT public.gk_n6_add_col('material_transactions', 'qty_sent NUMERIC(14, 2)');
SELECT public.gk_n6_add_col('material_transactions', 'qty_received_good NUMERIC(14, 2)');
SELECT public.gk_n6_add_col('material_transactions', 'qty_missing NUMERIC(14, 2) NOT NULL DEFAULT 0');
SELECT public.gk_n6_add_col('material_transactions', 'qty_damaged NUMERIC(14, 2) NOT NULL DEFAULT 0');
SELECT public.gk_n6_add_col('material_transactions', 'po_item_id UUID');
SELECT public.gk_n6_add_fk('asset_movements', 'fk_asset_mov_po_item', 'po_item_id', 'proc_po_items', 'po_item_id', 'ON DELETE SET NULL');
SELECT public.gk_n6_add_fk('material_transactions', 'fk_mat_trx_po_item', 'po_item_id', 'proc_po_items', 'po_item_id', 'ON DELETE SET NULL');

-- Status "Dalam Perjalanan": unit aset & batch material tujuan sebelum Cross-Check
SELECT public.gk_n6_add_col('asset_units', 'transit_batch_id VARCHAR(80)');
SELECT public.gk_n6_add_col('asset_units', 'transit_destination VARCHAR(180)');
SELECT public.gk_n6_add_col('asset_units', 'transit_position VARCHAR(180)');
SELECT public.gk_n6_add_col('material_stocks', 'qty_in_transit NUMERIC(14, 2) NOT NULL DEFAULT 0');
SELECT public.gk_n6_add_col('material_stocks', 'transit_batch_id VARCHAR(80)');

-- Laporan Selisih Bongkar Muat
CREATE TABLE IF NOT EXISTS unloading_discrepancies (
  discrepancy_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mutation_id           VARCHAR(80) NOT NULL,   -- surat_jalan_batches.batch_id
  po_id                 UUID REFERENCES proc_purchase_orders(po_id) ON DELETE SET NULL,
  item_type             VARCHAR(10) NOT NULL CHECK (item_type IN ('ASET', 'MATERIAL')),
  sku_id                VARCHAR(60),
  unit_id               VARCHAR(80),
  material_id           VARCHAR(60),
  discrepancy_type      VARCHAR(30) NOT NULL CHECK (discrepancy_type IN ('KURANG_KIRIM', 'RUSAK_SAAT_BONGKAR')),
  qty_expected          NUMERIC(14, 2) NOT NULL DEFAULT 0,
  qty_actual_good       NUMERIC(14, 2) NOT NULL DEFAULT 0,
  qty_variance          NUMERIC(14, 2) NOT NULL DEFAULT 0,
  photo_url             TEXT,
  notes                 TEXT,
  is_resolved_by_owner  BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at           TIMESTAMPTZ,
  resolved_note         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_unloading_disc_open ON unloading_discrepancies (is_resolved_by_owner, created_at DESC);
SELECT public.gk_n6_add_fk('unloading_discrepancies', 'fk_unloading_disc_mutation', 'mutation_id', 'surat_jalan_batches', 'batch_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('unloading_discrepancies', 'fk_unloading_disc_sku', 'sku_id', 'assets', 'asset_id', 'ON UPDATE CASCADE');
SELECT public.gk_n6_add_fk('unloading_discrepancies', 'fk_unloading_disc_material', 'material_id', 'materials', 'material_id', 'ON UPDATE CASCADE');

-- ============================================================================
-- B.  MODE ONLINE (sync_records): RLS untuk tabel baru & izin harga
-- ----------------------------------------------------------------------------
-- Aplikasi online menyimpan setiap tabel Dexie di public.sync_records (JSONB). Bagian ini
-- memperluas fungsi gk_can_write dari migration_online1.sql (CREATE OR REPLACE, tanpa DROP):
--   * users                  : non-OWNER tidak bisa mengubah can_view_prices miliknya sendiri.
--   * proc_purchase_requests : non-OWNER hanya membuat / mengubah PR berstatus MENUNGGU_OWNER
--                              (persetujuan, tolak, jadi PO = OWNER). Hapus hanya PR miliknya.
--   * proc_purchase_orders   : buat/ubah harga, supplier, metode bayar = OWNER. ADMIN_GUDANG /
--                              MANDOR hanya boleh mengubah status → DITERIMA_SEBAGIAN / SELESAI
--                              (otomatis saat Cross-Check) tanpa mengubah nilai PO.
--   * proc_po_items          : non-OWNER hanya mengubah qty_received (harga & qty pesan tetap).
--   * proc_suppliers         : semua anggota aktif boleh menambah/mengubah, hapus = OWNER.
--   * unloading_discrepancies: semua anggota aktif mencatat, "sudah ditindaklanjuti" = OWNER.
--   * proc_pr_items, proc_po_receipt_links: semua anggota aktif.
-- Bagian ini dilewati otomatis bila migration_online1.sql belum dijalankan.
-- ============================================================================
DO $outer$
BEGIN
  IF to_regclass('public.sync_records') IS NULL OR to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'sync_records belum ada: bagian RLS online dilewati (jalankan migration_online1.sql dulu bila memakai mode online).';
    RETURN;
  END IF;

  -- Data record yang tersimpan saat ini (NULL bila belum ada / sudah dihapus)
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
          -- (USING memeriksa baris lama, WITH CHECK baris baru: keduanya harus PO aktif / selesai)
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
        ELSE TRUE
      END
    $body$;
  $fn$;

  -- Proyek Supabase baru tidak otomatis memberi hak akses ke fungsi baru (error 42501).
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

-- ============================================================================
-- C. HAK AKSES (GRANT) & RLS TABEL RELASIONAL BARU
-- Mode online hanya memakai sync_records (bagian B). Tabel relasional baru dikunci RLS
-- tanpa policy sehingga tidak terbuka lewat Data API untuk anon/authenticated;
-- hanya service_role (server) yang diberi akses eksplisit. Aman dijalankan ulang.
-- ============================================================================
DO $grants$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['proc_suppliers','proc_purchase_requests','proc_pr_items',
    'proc_purchase_orders','proc_po_items','proc_po_receipt_links','unloading_discrepancies'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
      END IF;
    END IF;
  END LOOP;
  -- Fungsi bantu migrasi tidak perlu bisa dipanggil dari aplikasi.
  REVOKE EXECUTE ON FUNCTION public.gk_n6_add_fk(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION public.gk_n6_add_col(TEXT, TEXT) FROM PUBLIC;
END;
$grants$;

-- Selesai. Ringkasan:
--   * Tabel baru : proc_suppliers, proc_purchase_requests, proc_pr_items, proc_purchase_orders,
--                  proc_po_items, proc_po_receipt_links, unloading_discrepancies.
--   * Kolom baru : users.can_view_prices; surat_jalan_batches.crosscheck_* / po_id / invoice_number;
--                  asset_movements & material_transactions qty_sent / qty_received_good / qty_missing /
--                  qty_damaged / crosscheck_status / po_item_id; asset_units.transit_*;
--                  material_stocks.qty_in_transit / transit_batch_id.
--   * RLS online : gk_can_write diperluas (lihat bagian B).
