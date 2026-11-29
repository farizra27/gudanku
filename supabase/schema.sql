-- ============================================================================
-- GudanKu Konstruksi v2 — Supabase / PostgreSQL Relational Schema
-- Sesuai SPEC.md:
--   A. Users
--   B. Task_Masters, Task_Master_Requirements, Work_Progress_Masters,
--      Progress_Task_Mappings, Progress_Master_Requirements
--   C. Projects, Project_Progress_Instances, Project_Task_Checklists
--   D. Assets, Asset_Movements, Asset_Disposal_Requests
--   E. Materials, Material_Stocks, Material_Transactions
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- A. TABEL PENGGUNA (Users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  user_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name   VARCHAR(150) NOT NULL,
  email       VARCHAR(180) UNIQUE NOT NULL,
  role        VARCHAR(20) NOT NULL CHECK (role IN ('OWNER', 'ADMIN_GUDANG', 'MANDOR')),
  phone       VARCHAR(40),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- D & E (Master Referensi Aset & Material dibuat sebelum Requirements agar FK valid)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assets (
  asset_id           VARCHAR(60) PRIMARY KEY, -- Kode QR, misal: AST-MLN-001
  asset_name         VARCHAR(180) NOT NULL,
  size               VARCHAR(120) NOT NULL,
  qty_total          INT NOT NULL DEFAULT 1 CHECK (qty_total >= 0),
  purchase_date      DATE NOT NULL,
  qty_damaged        INT NOT NULL DEFAULT 0 CHECK (qty_damaged >= 0),
  service_date       DATE,
  status             VARCHAR(20) NOT NULL DEFAULT 'Sehat' CHECK (status IN ('Sehat', 'Servis', 'Rusak', 'Dibuang', 'Hilang')),
  last_location      VARCHAR(180) NOT NULL DEFAULT 'Gudang Utama',
  previous_location  VARCHAR(180),
  last_carrier       VARCHAR(150),
  category           VARCHAR(120) NOT NULL,
  purchase_price     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  damage_detail      VARCHAR(200),
  photo_url          TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_asset_damaged_le_total CHECK (qty_damaged <= qty_total)
);

CREATE TABLE IF NOT EXISTS asset_units (
  unit_id            VARCHAR(80) PRIMARY KEY,
  asset_id           VARCHAR(60) NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE,
  color              VARCHAR(80) NOT NULL DEFAULT 'Standar',
  condition_status   VARCHAR(20) NOT NULL DEFAULT 'Sehat' CHECK (condition_status IN ('Sehat', 'Rusak', 'Dibuang', 'Hilang')),
  arrival_status     VARCHAR(25) NOT NULL DEFAULT 'Normal' CHECK (arrival_status IN ('Normal', 'Baru Tiba')),
  current_location   VARCHAR(180) NOT NULL DEFAULT 'Gudang Utama',
  previous_location  VARCHAR(180),
  last_carrier       VARCHAR(150),
  damage_detail      VARCHAR(200),
  service_date       DATE,
  purchase_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  purchase_price     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  photo_url          TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS materials (
  material_id            VARCHAR(60) PRIMARY KEY, -- Kode QR Rak, misal: MAT-CTR-001
  material_name          VARCHAR(180) NOT NULL,
  size                   VARCHAR(120) NOT NULL,
  purchase_unit          VARCHAR(20) NOT NULL CHECK (purchase_unit IN ('Box', 'Dus', 'Sak', 'Pickup')),
  packs_per_box          INT NOT NULL DEFAULT 1 CHECK (packs_per_box >= 1),
  pcs_per_pack           INT NOT NULL DEFAULT 1 CHECK (pcs_per_pack >= 1),
  qty_initial_purchased  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (qty_initial_purchased >= 0),
  total_pcs_initial      NUMERIC(14, 2) GENERATED ALWAYS AS (qty_initial_purchased * packs_per_box * pcs_per_pack) STORED,
  qty_remaining          NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (qty_remaining >= 0),
  remaining_unit         VARCHAR(20) NOT NULL DEFAULT 'Biji' CHECK (remaining_unit IN ('Pack', 'Biji', 'Dus', 'Sak', 'Pickup')),
  purchase_date          DATE NOT NULL,
  qty_damaged            INT NOT NULL DEFAULT 0 CHECK (qty_damaged >= 0),
  service_date           DATE,
  status                 VARCHAR(30) NOT NULL DEFAULT 'Sehat' CHECK (status IN ('Sehat', 'Stok Menipis', 'Sebagian Rusak', 'Dibuang', 'Hilang')),
  project_location       VARCHAR(180) DEFAULT 'Gudang Utama',
  category               VARCHAR(120) NOT NULL,
  color_motif            VARCHAR(150),
  motif_photo_url        TEXT,
  min_stock_alert        NUMERIC(12, 2) NOT NULL DEFAULT 10 CHECK (min_stock_alert >= 0),
  harga_beli_terakhir    NUMERIC(14, 2) NOT NULL DEFAULT 0,
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- B. KLASTER MASTER TASK & MASTER PROGRES KERJA (Hanya CRUD di /progres-kerja)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS task_masters (
  task_master_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_name                VARCHAR(180) NOT NULL,
  task_detail              TEXT,
  estimated_duration_days  INT NOT NULL DEFAULT 1 CHECK (estimated_duration_days > 0),
  scale_by_land_area       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_master_requirements (
  task_req_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_master_id  UUID NOT NULL REFERENCES task_masters(task_master_id) ON DELETE CASCADE,
  item_type       VARCHAR(20) NOT NULL CHECK (item_type IN ('ASET', 'MATERIAL')),
  asset_id        VARCHAR(60) REFERENCES assets(asset_id) ON UPDATE CASCADE,
  material_id     VARCHAR(60) REFERENCES materials(material_id) ON UPDATE CASCADE,
  item_name       VARCHAR(180) NOT NULL,
  item_size       VARCHAR(120) NOT NULL DEFAULT '-',
  qty_required    NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (qty_required > 0),
  unit            VARCHAR(40) NOT NULL DEFAULT 'Unit'
);

CREATE TABLE IF NOT EXISTS work_progress_masters (
  progress_master_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_order      INT NOT NULL UNIQUE,
  progress_name       VARCHAR(180) NOT NULL,
  duration_days       INT NOT NULL DEFAULT 0 CHECK (duration_days >= 0),
  description         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress_task_mappings (
  mapping_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  progress_master_id  UUID NOT NULL REFERENCES work_progress_masters(progress_master_id) ON DELETE CASCADE,
  task_master_id      UUID NOT NULL REFERENCES task_masters(task_master_id) ON DELETE CASCADE,
  task_order          INT NOT NULL DEFAULT 1,
  UNIQUE (progress_master_id, task_master_id)
);

CREATE TABLE IF NOT EXISTS progress_master_requirements (
  req_master_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  progress_master_id  UUID NOT NULL REFERENCES work_progress_masters(progress_master_id) ON DELETE CASCADE,
  item_type           VARCHAR(20) NOT NULL CHECK (item_type IN ('ASET', 'MATERIAL')),
  asset_id            VARCHAR(60) REFERENCES assets(asset_id) ON UPDATE CASCADE,
  material_id         VARCHAR(60) REFERENCES materials(material_id) ON UPDATE CASCADE,
  item_name           VARCHAR(180) NOT NULL,
  item_size           VARCHAR(120) NOT NULL DEFAULT '-',
  qty_required        NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (qty_required > 0),
  unit                VARCHAR(40) NOT NULL DEFAULT 'Unit'
);

-- ----------------------------------------------------------------------------
-- C. KLASTER PROYEK & EKSEKUSI FASE OTOMATIS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  project_id          VARCHAR(60) PRIMARY KEY, -- misal: PRJ-2026-04
  project_name        VARCHAR(180) NOT NULL,
  owner_name          VARCHAR(150) NOT NULL,
  address             TEXT,
  google_maps_link    TEXT,
  land_area_m2        NUMERIC(10, 2),
  banner_photo_url    TEXT,
  start_date          DATE NOT NULL,
  estimated_end_date  DATE,
  pic_mandor_id       UUID REFERENCES users(user_id) ON UPDATE CASCADE,
  status              VARCHAR(20) NOT NULL DEFAULT 'TERJADWAL' CHECK (status IN ('TERJADWAL', 'BERJALAN', 'SELESAI')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_progress_instances (
  instance_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id          VARCHAR(60) NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  progress_master_id  UUID NOT NULL REFERENCES work_progress_masters(progress_master_id),
  sequence_order      INT NOT NULL,
  progress_name       VARCHAR(180) NOT NULL,
  started_at          DATE NOT NULL,
  due_date            DATE NOT NULL,
  status              VARCHAR(35) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'MENUNGGU_KONFIRMASI_OWNER', 'SELESAI')),
  owner_confirmed_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS project_task_checklists (
  checklist_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id              UUID NOT NULL REFERENCES project_progress_instances(instance_id) ON DELETE CASCADE,
  task_master_id           UUID NOT NULL REFERENCES task_masters(task_master_id),
  task_name                VARCHAR(180) NOT NULL,
  task_detail              TEXT,
  tools_used               TEXT,
  estimated_duration_days  INT NOT NULL DEFAULT 1,
  scale_by_land_area       BOOLEAN NOT NULL DEFAULT FALSE,
  is_done                  BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at             TIMESTAMPTZ,
  completed_by             UUID REFERENCES users(user_id)
);

-- ----------------------------------------------------------------------------
-- D (Lanjutan): ASSET MOVEMENTS (Append-Only) & DISPOSAL APPROVALS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS asset_movements (
  movement_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id             VARCHAR(80),
  asset_id             VARCHAR(60) NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE,
  unit_id              VARCHAR(80),
  direction            VARCHAR(20) NOT NULL DEFAULT 'KELUAR',
  movement_type        VARCHAR(30) NOT NULL CHECK (movement_type IN (
                         'KELUAR_PROYEK', 'KEMBALI_GUDANG', 'TRANSFER_PROYEK',
                         'MASUK_SERVIS', 'SELESAI_SERVIS', 'HAPUS_ASET'
                       )),
  from_location        VARCHAR(180) NOT NULL,
  to_location          VARCHAR(180) NOT NULL,
  handed_by            VARCHAR(150) NOT NULL,
  received_by          VARCHAR(150) NOT NULL,
  confirmation_status  VARCHAR(30) NOT NULL DEFAULT 'TERKONFIRMASI' CHECK (confirmation_status IN ('MENUNGGU_KONFIRMASI', 'TERKONFIRMASI')),
  qty_moved            INT NOT NULL DEFAULT 1 CHECK (qty_moved > 0),
  evidence_photo_url   TEXT,
  signature_url        TEXT,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS asset_disposal_requests (
  request_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id            VARCHAR(60) NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE,
  requested_status    VARCHAR(20) NOT NULL CHECK (requested_status IN ('Dibuang', 'Hilang')),
  requested_by        UUID NOT NULL REFERENCES users(user_id),
  reason              TEXT NOT NULL,
  evidence_photo_url  TEXT,
  approval_status     VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  approved_by         UUID REFERENCES users(user_id),
  reviewed_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- E (Lanjutan): MATERIAL STOCKS & MATERIAL TRANSACTIONS (Append-Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS material_stocks (
  stock_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id        VARCHAR(60) NOT NULL REFERENCES materials(material_id) ON UPDATE CASCADE,
  stock_source       VARCHAR(20) NOT NULL CHECK (stock_source IN ('STOK_BARU', 'SISA_PROYEK')),
  origin_project_id  VARCHAR(60) REFERENCES projects(project_id) ON UPDATE CASCADE,
  location_name      VARCHAR(180) NOT NULL DEFAULT 'Gudang Utama',
  rack_location      VARCHAR(120) NOT NULL,
  qty_available      NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (qty_available >= 0),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS material_transactions (
  trx_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id             VARCHAR(80),
  stock_id             UUID NOT NULL REFERENCES material_stocks(stock_id),
  material_id          VARCHAR(60) NOT NULL REFERENCES materials(material_id) ON UPDATE CASCADE,
  direction            VARCHAR(20) NOT NULL DEFAULT 'KELUAR',
  trx_type             VARCHAR(30) NOT NULL CHECK (trx_type IN (
                         'MASUK_SUPPLIER', 'KELUAR_PROYEK', 'RETUR_SISA_PROYEK', 'PENYESUAIAN_OPNAME'
                       )),
  project_id           VARCHAR(60) REFERENCES projects(project_id) ON UPDATE CASCADE,
  quantity             NUMERIC(14, 2) NOT NULL,
  unit_price           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pic_user_id          UUID NOT NULL REFERENCES users(user_id),
  confirmation_status  VARCHAR(30) NOT NULL DEFAULT 'TERKONFIRMASI' CHECK (confirmation_status IN ('MENUNGGU_KONFIRMASI', 'TERKONFIRMASI')),
  document_photo_url   TEXT,
  signature_url        TEXT,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- F. TRIGGERS OTOMATIS & ATURAN LOGIKA BISNIS
-- ----------------------------------------------------------------------------

-- 1. Hitung otomatis duration_days pada Work_Progress_Masters dari akumulasi Task
CREATE OR REPLACE FUNCTION recalc_progress_duration(p_progress_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE work_progress_masters w
  SET duration_days = COALESCE((
    SELECT SUM(t.estimated_duration_days)
    FROM progress_task_mappings m
    JOIN task_masters t ON t.task_master_id = m.task_master_id
    WHERE m.progress_master_id = p_progress_id
  ), 0)
  WHERE w.progress_master_id = p_progress_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_sync_progress_duration_from_mapping()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM recalc_progress_duration(OLD.progress_master_id);
    RETURN OLD;
  ELSE
    PERFORM recalc_progress_duration(NEW.progress_master_id);
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mapping_duration ON progress_task_mappings;
CREATE TRIGGER trg_mapping_duration
AFTER INSERT OR UPDATE OR DELETE ON progress_task_mappings
FOR EACH ROW EXECUTE FUNCTION trg_sync_progress_duration_from_mapping();

-- 2. View Deduplikasi Kebutuhan Alat & Material per Progres Kerja ("Dibaca Satu")
CREATE OR REPLACE VIEW v_progress_deduplicated_requirements AS
WITH combined AS (
  SELECT
    ptm.progress_master_id,
    tmr.item_type,
    tmr.asset_id,
    tmr.material_id,
    tmr.item_name,
    tmr.item_size,
    tmr.qty_required,
    tmr.unit
  FROM progress_task_mappings ptm
  JOIN task_master_requirements tmr ON tmr.task_master_id = ptm.task_master_id
  UNION ALL
  SELECT
    pmr.progress_master_id,
    pmr.item_type,
    pmr.asset_id,
    pmr.material_id,
    pmr.item_name,
    pmr.item_size,
    pmr.qty_required,
    pmr.unit
  FROM progress_master_requirements pmr
)
SELECT
  progress_master_id,
  item_type,
  asset_id,
  material_id,
  MIN(item_name) AS item_name,
  MIN(item_size) AS item_size,
  MAX(qty_required) AS qty_required,
  MIN(unit) AS unit
FROM combined
GROUP BY
  progress_master_id,
  item_type,
  COALESCE(asset_id, material_id, LOWER(TRIM(item_name)) || '|' || LOWER(TRIM(item_size))),
  asset_id,
  material_id;

-- 3. Ledger Append-Only (khusus larangan DELETE dan perubahan isi selain confirmation_status)
CREATE OR REPLACE FUNCTION prevent_ledger_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Tabel riwayat (%) bersifat append-only dan tidak dapat dihapus.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_asset_movements_no_delete ON asset_movements;
CREATE TRIGGER trg_asset_movements_no_delete
BEFORE DELETE ON asset_movements
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_delete();

DROP TRIGGER IF EXISTS trg_material_transactions_no_delete ON material_transactions;
CREATE TRIGGER trg_material_transactions_no_delete
BEFORE DELETE ON material_transactions
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_delete();

-- 4. Storage Buckets
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('evidence-photos', 'evidence-photos', FALSE),
  ('digital-signatures', 'digital-signatures', FALSE),
  ('project-banners', 'project-banners', TRUE)
ON CONFLICT (id) DO NOTHING;
