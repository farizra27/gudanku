-- ============================================================================
-- GudanKu Konstruksi — Safe Non-Destructive Migration (Update 2)
-- ATURAN WAJIB: TIDAK menggunakan DROP TABLE agar data QA CRUD tetap aman.
-- ============================================================================

-- 1. Update Tabel Projects (Luas Tanah, Link Google Maps, Alamat Opsional, PIC Opsional)
ALTER TABLE projects ADD COLUMN IF NOT EXISTS land_area_m2 NUMERIC(10, 2);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS google_maps_link TEXT;
ALTER TABLE projects ALTER COLUMN address DROP NOT NULL;

-- 2. Update Tabel Task_Masters & Project_Task_Checklists (Skala Luas Tanah)
ALTER TABLE task_masters ADD COLUMN IF NOT EXISTS scale_by_land_area BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE project_task_checklists ADD COLUMN IF NOT EXISTS scale_by_land_area BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Update Tabel Materials (Warna/Motif & Foto Warna/Motif + Lokasi Stok)
ALTER TABLE materials ADD COLUMN IF NOT EXISTS color_motif VARCHAR(150);
ALTER TABLE materials ADD COLUMN IF NOT EXISTS motif_photo_url TEXT;
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS location_name VARCHAR(180) DEFAULT 'Gudang Utama';

-- 4. Update Tabel Asset_Movements & Material_Transactions (Dukungan Unit Satuan & Ringkasan Riwayat)
ALTER TABLE asset_movements ADD COLUMN IF NOT EXISTS unit_id VARCHAR(80);
ALTER TABLE asset_movements ADD COLUMN IF NOT EXISTS direction VARCHAR(20) DEFAULT 'KELUAR';
ALTER TABLE material_transactions ADD COLUMN IF NOT EXISTS direction VARCHAR(20) DEFAULT 'KELUAR';
ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS direction VARCHAR(20) DEFAULT 'KELUAR';
ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS items_summary TEXT;

-- 5. Update Constraint Status Assets agar mendukung 'Rusak' selain 'Servis' (data lama tetap aman)
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_status_check;
ALTER TABLE assets ADD CONSTRAINT assets_status_check
  CHECK (status IN ('Sehat', 'Servis', 'Rusak', 'Dibuang', 'Hilang'));

-- Migrasi label status lama 'Servis' -> 'Rusak' secara aman
UPDATE assets SET status = 'Rusak' WHERE status = 'Servis';

-- 6. Buat Tabel Baru: Asset_Units (Unit Satuan: 1 ID = 1 Fisik Barang)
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

-- 7. Migrasi Aman Data Existing dari Assets -> Asset_Units (Idempoten, tidak menimpa unit existing)
DO $$
DECLARE
  r RECORD;
  i INT;
  v_healthy INT;
  v_damaged INT;
  v_unit_id VARCHAR(80);
  v_cond VARCHAR(20);
BEGIN
  FOR r IN SELECT * FROM assets LOOP
    -- Lewati jika SKU sudah memiliki unit di asset_units
    IF EXISTS (SELECT 1 FROM asset_units au WHERE au.asset_id = r.asset_id) THEN
      CONTINUE;
    END IF;

    v_damaged := LEAST(GREATEST(COALESCE(r.qty_damaged, 0), 0), GREATEST(COALESCE(r.qty_total, 1), 1));
    v_healthy := GREATEST(COALESCE(r.qty_total, 1) - v_damaged, 0);

    FOR i IN 1..GREATEST(COALESCE(r.qty_total, 1), 1) LOOP
      v_unit_id := REPLACE(r.asset_id, '-', '') || '-' || LPAD(i::TEXT, 2, '0');
      IF r.status IN ('Dibuang', 'Hilang') THEN
        v_cond := r.status;
      ELSIF i <= v_healthy THEN
        v_cond := 'Sehat';
      ELSE
        v_cond := 'Rusak';
      END IF;

      INSERT INTO asset_units (
        unit_id, asset_id, color, condition_status, arrival_status,
        current_location, previous_location, last_carrier,
        damage_detail, service_date, purchase_date, purchase_price, photo_url
      ) VALUES (
        v_unit_id,
        r.asset_id,
        'Standar',
        v_cond,
        'Normal',
        CASE WHEN v_cond = 'Rusak' THEN 'Gudang Utama' ELSE COALESCE(r.last_location, 'Gudang Utama') END,
        r.previous_location,
        r.last_carrier,
        CASE WHEN v_cond = 'Rusak' THEN r.damage_detail ELSE NULL END,
        CASE WHEN v_cond = 'Rusak' THEN r.service_date ELSE NULL END,
        COALESCE(r.purchase_date, CURRENT_DATE),
        COALESCE(r.purchase_price, 0),
        r.photo_url
      )
      ON CONFLICT (unit_id) DO NOTHING;
    END LOOP;
  END LOOP;
END $$;
