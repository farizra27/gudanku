-- ============================================================================
-- GudanKu Konstruksi — Migrasi Aman Non-Destruktif (Notulen 5 — QA 29 Nov 2026 & Multi-Gudang)
-- ATURAN WAJIB: TIDAK ADA DROP TABLE. Hanya CREATE TABLE IF NOT EXISTS,
-- ALTER TABLE ... ADD COLUMN IF NOT EXISTS, perluasan CHECK constraint, dan UPDATE data yang idempoten.
-- Penamaan tabel: Warehouses = warehouses, Master_Accurate_Positions = master_accurate_positions,
-- Asset_SKUs = assets, Asset_Units = asset_units, Material_Batches = material_stocks,
-- External_Price_References = external_price_references, Users = users, App_Settings = app_settings.
-- Jalankan SETELAH schema.sql + migration_update2.sql + migration_notulen3_4.sql. Aman dijalankan berulang kali.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1.1  MULTI-GUDANG
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS warehouses (
  warehouse_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_name  VARCHAR(150) NOT NULL UNIQUE,
  address         TEXT,
  pic_name        VARCHAR(150),
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Hanya boleh ada 1 gudang default
CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouses_single_default ON warehouses (is_default) WHERE is_default = TRUE;

-- Seed gudang default "Gudang Utama" (idempoten)
INSERT INTO warehouses (warehouse_name, is_default)
SELECT 'Gudang Utama', TRUE
WHERE NOT EXISTS (SELECT 1 FROM warehouses WHERE is_default = TRUE)
ON CONFLICT (warehouse_name) DO NOTHING;
UPDATE warehouses SET is_default = TRUE
WHERE warehouse_name = 'Gudang Utama' AND NOT EXISTS (SELECT 1 FROM warehouses WHERE is_default = TRUE);

-- Stok gudang existing -> terhubung ke warehouse_id Gudang Utama
ALTER TABLE asset_units ADD COLUMN IF NOT EXISTS warehouse_id UUID REFERENCES warehouses(warehouse_id) ON DELETE SET NULL;
ALTER TABLE asset_units ADD COLUMN IF NOT EXISTS position_detail VARCHAR(200);
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS warehouse_id UUID REFERENCES warehouses(warehouse_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_asset_units_warehouse ON asset_units (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_material_stocks_warehouse ON material_stocks (warehouse_id);

-- Unit yang lokasinya = nama gudang (atau kosong) -> gudang tsb / Gudang Utama
UPDATE asset_units u SET warehouse_id = w.warehouse_id
FROM warehouses w
WHERE u.warehouse_id IS NULL
  AND (u.current_location = w.warehouse_name OR (COALESCE(u.current_location, '') = '' AND w.is_default));

UPDATE material_stocks s SET warehouse_id = w.warehouse_id
FROM warehouses w
WHERE s.warehouse_id IS NULL
  AND (s.location_name = w.warehouse_name OR (COALESCE(s.location_name, '') = '' AND w.is_default));

-- ----------------------------------------------------------------------------
-- 1.2  MASTER POSISI AKURAT (GUDANG = spesifik per gudang, PROYEK = shared lintas proyek)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master_accurate_positions (
  position_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type     VARCHAR(10) NOT NULL CHECK (scope_type IN ('GUDANG', 'PROYEK')),
  warehouse_id   UUID REFERENCES warehouses(warehouse_id) ON DELETE CASCADE,
  position_name  VARCHAR(200) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_position_scope_warehouse CHECK (
    (scope_type = 'GUDANG' AND warehouse_id IS NOT NULL) OR (scope_type = 'PROYEK' AND warehouse_id IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_accurate_positions
  ON master_accurate_positions (scope_type, COALESCE(warehouse_id, '00000000-0000-0000-0000-000000000000'::UUID), lower(position_name));

-- Seed posisi gudang dari batch lama + contoh baku, posisi proyek shared
INSERT INTO master_accurate_positions (scope_type, warehouse_id, position_name)
SELECT 'GUDANG', w.warehouse_id, p.name
FROM warehouses w
CROSS JOIN (VALUES ('di gudang bagian depan'), ('di gudang bagian tengah'), ('di gudang bagian belakang')) AS p(name)
WHERE w.is_default
ON CONFLICT DO NOTHING;

INSERT INTO master_accurate_positions (scope_type, warehouse_id, position_name)
SELECT DISTINCT 'GUDANG', s.warehouse_id, trim(s.position_detail)
FROM material_stocks s
WHERE s.warehouse_id IS NOT NULL AND COALESCE(trim(s.position_detail), '') <> '' AND s.position_detail !~* '^rak '
ON CONFLICT DO NOTHING;

INSERT INTO master_accurate_positions (scope_type, warehouse_id, position_name)
SELECT 'PROYEK', NULL, p.name
FROM (VALUES ('di lantai 1'), ('di lantai 2'), ('di area gudang proyek'), ('di bedeng / direksi keet')) AS p(name)
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- 1.3 & 1.4  ASSET_SKUs: Recycle Bin (Super Delete) & Data Dummy QA
-- ----------------------------------------------------------------------------
ALTER TABLE assets ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS is_dummy BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE asset_units ADD COLUMN IF NOT EXISTS is_dummy BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_assets_archived ON assets (is_archived);

-- ----------------------------------------------------------------------------
-- TRANSFER ANTAR GUDANG & ANTAR PROYEK (perluasan CHECK, logic lama tetap valid)
-- ----------------------------------------------------------------------------
ALTER TABLE asset_movements DROP CONSTRAINT IF EXISTS asset_movements_movement_type_check;
ALTER TABLE asset_movements ADD CONSTRAINT asset_movements_movement_type_check
  CHECK (movement_type IN (
    'KELUAR_PROYEK', 'KEMBALI_GUDANG', 'TRANSFER_PROYEK',
    'MASUK_SERVIS', 'SELESAI_SERVIS', 'HAPUS_ASET', 'MASUK_SUPPLIER', 'TRANSFER_GUDANG'
  ));

ALTER TABLE material_transactions DROP CONSTRAINT IF EXISTS material_transactions_trx_type_check;
ALTER TABLE material_transactions ADD CONSTRAINT material_transactions_trx_type_check
  CHECK (trx_type IN (
    'MASUK_SUPPLIER', 'KELUAR_PROYEK', 'RETUR_SISA_PROYEK', 'PENYESUAIAN_OPNAME', 'TRANSFER_GUDANG'
  ));

ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS origin_location VARCHAR(180);
ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS destination_location VARCHAR(180);

-- ----------------------------------------------------------------------------
-- 1.5  RIWAYAT HARGA MANUAL, DISKON MEMBER & SUMBER EKSTERNAL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS external_price_references (
  ref_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_type           VARCHAR(10) NOT NULL CHECK (item_type IN ('ASET', 'MATERIAL')),
  asset_id            VARCHAR(60) REFERENCES assets(asset_id) ON UPDATE CASCADE,
  material_id         VARCHAR(60) REFERENCES materials(material_id) ON UPDATE CASCADE,
  item_name           VARCHAR(200) NOT NULL,
  price               NUMERIC(14, 2) NOT NULL CHECK (price >= 0),
  created_by          VARCHAR(150),
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS source_category VARCHAR(20) NOT NULL DEFAULT 'TRANSAKSI_MANUAL';
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS store_name VARCHAR(180);
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS is_member_discount BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5, 2);
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS discount_status VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS source_url TEXT;
ALTER TABLE external_price_references ADD COLUMN IF NOT EXISTS price_date TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE external_price_references DROP CONSTRAINT IF EXISTS external_price_references_source_category_check;
ALTER TABLE external_price_references ADD CONSTRAINT external_price_references_source_category_check
  CHECK (source_category IN ('TRANSAKSI_MANUAL', 'GOOGLE_SHEET', 'EXCEL', 'INTERNET'));
ALTER TABLE external_price_references DROP CONSTRAINT IF EXISTS external_price_references_discount_status_check;
ALTER TABLE external_price_references ADD CONSTRAINT external_price_references_discount_status_check
  CHECK (discount_status IN ('MEMBER_DISCOUNT', 'NO_DISCOUNT', 'UNKNOWN'));
ALTER TABLE external_price_references DROP CONSTRAINT IF EXISTS external_price_references_discount_percent_check;
ALTER TABLE external_price_references ADD CONSTRAINT external_price_references_discount_percent_check
  CHECK (discount_percent IS NULL OR (discount_percent >= 0 AND discount_percent <= 100));
ALTER TABLE external_price_references DROP CONSTRAINT IF EXISTS external_price_references_item_check;
ALTER TABLE external_price_references ADD CONSTRAINT external_price_references_item_check
  CHECK ((item_type = 'ASET' AND asset_id IS NOT NULL) OR (item_type = 'MATERIAL' AND material_id IS NOT NULL));

CREATE INDEX IF NOT EXISTS idx_price_refs_item ON external_price_references (item_type, asset_id, material_id, price_date);

-- View gabungan: riwayat transaksi (v_price_history) + referensi manual/eksternal
CREATE OR REPLACE VIEW v_price_history_all AS
SELECT
  h.item_type, h.item_id, h.purchase_date::TIMESTAMPTZ AS price_date, h.price,
  h.supplier_name AS store_name, 'TRANSAKSI'::TEXT AS source_category,
  'UNKNOWN'::TEXT AS discount_status, NULL::NUMERIC AS discount_percent, NULL::TEXT AS source_url
FROM v_price_history h
UNION ALL
SELECT
  r.item_type, COALESCE(r.asset_id, r.material_id) AS item_id, r.price_date, r.price,
  COALESCE(r.store_name, '-'), r.source_category, r.discount_status, r.discount_percent, r.source_url
FROM external_price_references r;

-- ----------------------------------------------------------------------------
-- 1.6  SECURITY QUESTION & PASSWORD (Users & App_Settings)
-- CATATAN KEAMANAN: password_display menyimpan password dalam bentuk yang bisa dibaca (sesuai
-- permintaan). Batasi akses kolom ini lewat RLS / jangan expose ke anon key di produksi.
-- ----------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_question_1 TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_answer_1 TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_question_2 TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_answer_2 TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_display TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS has_set_security_questions BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_id   INT PRIMARY KEY DEFAULT 1 CHECK (setting_id = 1),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS enable_security_questions BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(user_id);
INSERT INTO app_settings (setting_id) VALUES (1) ON CONFLICT (setting_id) DO NOTHING;
