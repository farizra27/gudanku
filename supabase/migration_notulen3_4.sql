-- ============================================================================
-- GudanKu Konstruksi — Migrasi Aman Non-Destruktif (Notulen 3 & Notulen 4)
-- ATURAN WAJIB: TIDAK ADA DROP TABLE. Hanya CREATE TABLE IF NOT EXISTS,
-- ALTER TABLE ... ADD COLUMN IF NOT EXISTS, dan UPDATE data yang aman & idempoten.
-- ID SKU / Unit / Material lama TIDAK diubah agar stiker QR yang sudah tercetak tetap valid.
-- Penamaan tabel: Master_Categories = master_categories, Asset_SKUs = assets,
-- Asset_Units = asset_units, Materials = materials, batch material = material_stocks.
-- Jalankan SETELAH schema.sql + migration_update2.sql. Aman dijalankan berulang kali.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- A.0  SURAT JALAN / NOTA (header batch Riwayat). schema.sql lama belum punya tabel ini
--      sehingga 2 baris ALTER di migration_update2.sql gagal. Dibuat di sini bila belum ada.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS surat_jalan_batches (
  batch_id             VARCHAR(80) PRIMARY KEY,
  batch_type           VARCHAR(30) NOT NULL DEFAULT 'KELUAR_PROYEK',
  project_id           VARCHAR(60),
  handed_by            VARCHAR(150) NOT NULL DEFAULT '-',
  received_by          VARCHAR(150) NOT NULL DEFAULT '-',
  asset_count          INTEGER NOT NULL DEFAULT 0,
  material_count       INTEGER NOT NULL DEFAULT 0,
  total_units_moved    NUMERIC(14, 2) NOT NULL DEFAULT 0,
  confirmation_status  VARCHAR(30) NOT NULL DEFAULT 'TERKONFIRMASI',
  evidence_photo_url   TEXT,
  signature_url        TEXT,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS direction VARCHAR(20) DEFAULT 'KELUAR';
ALTER TABLE surat_jalan_batches ADD COLUMN IF NOT EXISTS items_summary TEXT;
CREATE INDEX IF NOT EXISTS idx_surat_jalan_created ON surat_jalan_batches (created_at DESC);

-- ----------------------------------------------------------------------------
-- A.1  MASTER KATEGORI (14 Kategori Standar)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master_categories (
  category_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_name       VARCHAR(120) NOT NULL UNIQUE,
  category_type       VARCHAR(10) NOT NULL CHECK (category_type IN ('ASET', 'MATERIAL')),
  prefix_code         VARCHAR(3) NOT NULL UNIQUE CHECK (prefix_code ~ '^[A-Z]{3}$'),
  is_default_standby  BOOLEAN NOT NULL DEFAULT FALSE,
  auto_keywords       TEXT NOT NULL DEFAULT '',
  rack_note           TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prefix dikunci (immutable) setelah disimpan: stiker QR yang tercetak tidak boleh berubah.
CREATE OR REPLACE FUNCTION trg_lock_category_prefix()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.prefix_code IS DISTINCT FROM OLD.prefix_code THEN
    RAISE EXCEPTION 'prefix_code kategori % bersifat permanen (tidak boleh diubah).', OLD.category_name;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lock_category_prefix ON master_categories;
CREATE TRIGGER lock_category_prefix
  BEFORE UPDATE ON master_categories
  FOR EACH ROW EXECUTE FUNCTION trg_lock_category_prefix();

INSERT INTO master_categories (category_name, category_type, prefix_code, is_default_standby, auto_keywords) VALUES
  ('Alat Berat', 'ASET', 'ALB', FALSE, 'excavator, beko, backhoe, bulldozer, stamper, baby roller, vibro roller, crane, forklift, dump truck, wales, loader'),
  ('Mesin & Power Tools', 'ASET', 'MSN', FALSE, 'mesin, molen, bor, gerinda, genset, pompa air, jack hammer, bobok, compressor, kompresor, gergaji mesin, circular saw, mesin las, trafo las, vibrator, planer, serut, blower, mixer'),
  ('Perkakas Tangan', 'ASET', 'PKT', TRUE, 'cangkul, sekop, palu, linggis, gergaji tangan, tang, obeng, kunci pas, kunci ring, kunci inggris, sendok semen, roskam, cetok, ember, gerobak, arco, kape, pahat, betel, gunting besi, tatah'),
  ('Alat Ukur', 'ASET', 'ALU', TRUE, 'meteran, waterpass, water pass, laser, theodolite, teodolit, siku, unting, penggaris, jangka sorong, rambu ukur, total station, selang timbang'),
  ('Scaffolding & Bekisting', 'ASET', 'SCF', FALSE, 'scaffolding, steger, perancah, main frame, cross brace, jack base, u head, catwalk, bekisting, tiang perancah, pipe support'),
  ('Semen & Agregat', 'MATERIAL', 'SMN', FALSE, 'semen, mortar, pasir, kerikil, split, batu kali, batu split, sirtu, agregat, beton, ready mix, acian, perekat bata'),
  ('Besi & Kawat', 'MATERIAL', 'BSI', FALSE, 'besi, wiremesh, wire mesh, kawat, bendrat, baja ringan, hollow, plat besi, siku besi, unp, wf, cnp, reng'),
  ('Hebel & Bata Dinding', 'MATERIAL', 'HBL', FALSE, 'hebel, bata ringan, bata merah, batako, roster, bata, celcon, grand elephant'),
  ('Bambu & Kayu', 'MATERIAL', 'BMB', FALSE, 'bambu, kayu, triplek, multiplek, plywood, papan, balok, kaso, usuk, dolken, mdf'),
  ('Pemipaan & Sanitasi', 'MATERIAL', 'PMP', FALSE, 'pipa, pvc, ppr, elbow, tee, sock, keran, kran, closet, kloset, wastafel, shower, floor drain, septic, toren, water heater, stop kran, fitting'),
  ('Keramik & Granit', 'MATERIAL', 'KRM', FALSE, 'keramik, granit, homogenous, marmer, mozaik, roman, platinum, mulia, niro, nat keramik, list keramik'),
  ('Cat & Kimia Bangunan', 'MATERIAL', 'CAT', FALSE, 'cat, plamir, dempul, thinner, waterproofing, sika, aquaproof, no drop, lem pipa, lem, sealant, silicone, epoxy, meni, primer, pelapis, additive, kuas cat, roll cat'),
  ('Consumable & Aksesoris Kerja', 'MATERIAL', 'CSM', FALSE, 'mata bor, mata gerinda, batu gerinda, batu potong, isi cutter, cutter, amplas, kawat las, elektroda, paku, sekrup, baut, mur, dynabolt, fischer, lakban, sarung tangan, masker, helm, rompi, tali, terpal, karung, plastik cor, benang'),
  ('Finishing & Aksesoris Umum', 'MATERIAL', 'FNS', FALSE, 'gypsum, plafon, list plafon, kusen, pintu, jendela, engsel, handle, kunci pintu, gorden, kaca, aluminium, lampu, saklar, stop kontak, kabel, fitting lampu, wallpaper')
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- A.2 & A.4  ASSET_SKUs (assets) & ASSET_UNITS: Stand-by, kategori, S/N, Supplier
-- ----------------------------------------------------------------------------
ALTER TABLE assets ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES master_categories(category_id);
-- Dibuat nullable dulu: NULL = belum pernah di-set -> diisi dari default kategori di bawah (idempoten)
ALTER TABLE assets ADD COLUMN IF NOT EXISTS is_project_standby BOOLEAN;

ALTER TABLE asset_units ADD COLUMN IF NOT EXISTS serial_number VARCHAR(40);
ALTER TABLE asset_units ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(150);
-- purchase_price per unit sudah ada sejak Update 2 (harga unit sama bisa berbeda antar waktu).
CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_units_serial
  ON asset_units (serial_number) WHERE serial_number IS NOT NULL AND serial_number <> '';

-- Unit baru dari pembelian/suplier dicatat sebagai movement 'MASUK_SUPPLIER'
ALTER TABLE asset_movements DROP CONSTRAINT IF EXISTS asset_movements_movement_type_check;
ALTER TABLE asset_movements ADD CONSTRAINT asset_movements_movement_type_check
  CHECK (movement_type IN (
    'KELUAR_PROYEK', 'KEMBALI_GUDANG', 'TRANSFER_PROYEK',
    'MASUK_SERVIS', 'SELESAI_SERVIS', 'HAPUS_ASET', 'MASUK_SUPPLIER'
  ));

-- ----------------------------------------------------------------------------
-- MATERIALS: FIFO, Kode Pabrik / Motif, kategori, satuan Box (Dus dihapus dari pilihan)
-- ----------------------------------------------------------------------------
ALTER TABLE materials ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES master_categories(category_id);
ALTER TABLE materials ADD COLUMN IF NOT EXISTS is_fifo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE materials ADD COLUMN IF NOT EXISTS factory_code VARCHAR(40);

ALTER TABLE materials DROP CONSTRAINT IF EXISTS materials_remaining_unit_check;
ALTER TABLE materials ADD CONSTRAINT materials_remaining_unit_check
  CHECK (remaining_unit IN ('Pack', 'Biji', 'Dus', 'Box', 'Sak', 'Pickup'));

UPDATE materials SET purchase_unit = 'Box' WHERE purchase_unit = 'Dus';
UPDATE materials SET remaining_unit = 'Box' WHERE remaining_unit = 'Dus';

-- ----------------------------------------------------------------------------
-- BATCH MATERIAL (material_stocks): Tanggal Masuk, Harga Beli, Toko/Supplier, Posisi Akurat
-- ----------------------------------------------------------------------------
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS entry_date DATE;
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS purchase_price NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(150);
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS position_detail VARCHAR(200);
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS qty_received NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE material_stocks ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;

-- Kantong stok lama menjadi batch (idempoten: hanya baris yang belum punya entry_date)
UPDATE material_stocks s
SET entry_date      = COALESCE(s.updated_at::DATE, CURRENT_DATE),
    purchase_price  = COALESCE(m.harga_beli_terakhir, 0),
    position_detail = COALESCE(s.position_detail, s.rack_location),
    qty_received    = COALESCE(NULLIF(s.qty_received, 0), s.qty_available)
FROM materials m
WHERE m.material_id = s.material_id AND s.entry_date IS NULL;

CREATE INDEX IF NOT EXISTS idx_material_stocks_fifo ON material_stocks (material_id, entry_date);

-- ----------------------------------------------------------------------------
-- MIGRASI KATEGORI LAMA -> MASTER KATEGORI (aman, hanya label kategori yang berubah)
-- ----------------------------------------------------------------------------
UPDATE assets SET category = 'Mesin & Power Tools' WHERE lower(trim(category)) = 'mesin';
UPDATE assets SET category = 'Perkakas Tangan' WHERE lower(trim(category)) IN ('alat gali manual', 'peralatan kerja');
UPDATE assets SET category = 'Scaffolding & Bekisting' WHERE lower(trim(category)) = 'perancah';

-- Material dengan kategori lama -> kategori standar berdasarkan kata kunci nama
UPDATE materials m SET category = c.category_name
FROM master_categories c
WHERE c.category_type = 'MATERIAL'
  AND NOT EXISTS (SELECT 1 FROM master_categories x WHERE lower(x.category_name) = lower(m.category))
  AND c.category_name = (
    SELECT c2.category_name
    FROM master_categories c2,
         LATERAL unnest(string_to_array(c2.auto_keywords, ',')) AS kw(word)
    WHERE c2.category_type = 'MATERIAL'
      AND length(trim(kw.word)) > 0
      AND (' ' || lower(m.material_name) || ' ') LIKE ('% ' || lower(trim(kw.word)) || ' %')
    ORDER BY array_length(string_to_array(trim(kw.word), ' '), 1) DESC, length(trim(kw.word)) DESC
    LIMIT 1
  );

-- Kategori lama yang tetap tidak terpetakan -> dibuat sebagai kategori kustom (prefix unik otomatis)
DO $$
DECLARE
  r RECORD;
  v_base TEXT;
  v_prefix TEXT;
  v_letters TEXT := 'BCDFGHJKLMNPQRSTVWXYZ';
  i INT;
BEGIN
  FOR r IN
    SELECT DISTINCT trim(category) AS name, 'ASET' AS ctype FROM assets
    UNION
    SELECT DISTINCT trim(category) AS name, 'MATERIAL' AS ctype FROM materials
  LOOP
    IF r.name IS NULL OR r.name = '' THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM master_categories WHERE lower(category_name) = lower(r.name)) THEN CONTINUE; END IF;
    v_base := upper(regexp_replace(r.name, '[^a-zA-Z]', '', 'g'));
    v_prefix := substr(regexp_replace(v_base, '[AEIOU]', '', 'g') || v_base || 'XXX', 1, 3);
    i := 1;
    WHILE EXISTS (SELECT 1 FROM master_categories WHERE prefix_code = v_prefix) AND i <= length(v_letters) LOOP
      v_prefix := substr(v_prefix, 1, 2) || substr(v_letters, i, 1);
      i := i + 1;
    END LOOP;
    INSERT INTO master_categories (category_name, category_type, prefix_code, rack_note)
    VALUES (r.name, r.ctype, v_prefix, 'Kategori lama (dibuat otomatis saat migrasi Notulen 3)')
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

UPDATE assets a SET category_id = c.category_id
FROM master_categories c WHERE lower(c.category_name) = lower(trim(a.category)) AND a.category_id IS NULL;
UPDATE materials m SET category_id = c.category_id
FROM master_categories c WHERE lower(c.category_name) = lower(trim(m.category)) AND m.category_id IS NULL;

-- Stand-by mewarisi default kategori (hanya SKU yang belum pernah di-set / NULL)
UPDATE assets a SET is_project_standby = c.is_default_standby
FROM master_categories c
WHERE c.category_id = a.category_id AND a.is_project_standby IS NULL;
UPDATE assets SET is_project_standby = FALSE WHERE is_project_standby IS NULL;
ALTER TABLE assets ALTER COLUMN is_project_standby SET DEFAULT FALSE;

-- Proteksi hapus: kategori yang masih dipakai SKU/Material tidak boleh dihapus
CREATE OR REPLACE FUNCTION trg_protect_category_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM assets WHERE category_id = OLD.category_id OR lower(category) = lower(OLD.category_name))
     OR EXISTS (SELECT 1 FROM materials WHERE category_id = OLD.category_id OR lower(category) = lower(OLD.category_name)) THEN
    RAISE EXCEPTION 'Kategori % masih dipakai SKU Aset / Material aktif.', OLD.category_name;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS protect_category_delete ON master_categories;
CREATE TRIGGER protect_category_delete
  BEFORE DELETE ON master_categories
  FOR EACH ROW EXECUTE FUNCTION trg_protect_category_delete();

-- ----------------------------------------------------------------------------
-- B.3  PROYEK: Ulangi Progress (status fase DITUNDA) & Minta Unit Tambahan
-- ----------------------------------------------------------------------------
ALTER TABLE project_progress_instances DROP CONSTRAINT IF EXISTS project_progress_instances_status_check;
ALTER TABLE project_progress_instances ADD CONSTRAINT project_progress_instances_status_check
  CHECK (status IN ('AKTIF', 'MENUNGGU_KONFIRMASI_OWNER', 'SELESAI', 'DITUNDA'));

-- Proyek yang sudah Selesai: fase terakhir yang masih aktif ikut ditandai Selesai
UPDATE project_progress_instances i
SET status = 'SELESAI', owner_confirmed_at = COALESCE(i.owner_confirmed_at, NOW())
FROM projects p
WHERE p.project_id = i.project_id AND p.status = 'SELESAI' AND i.status <> 'SELESAI';

CREATE TABLE IF NOT EXISTS project_unit_requests (
  request_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    VARCHAR(60) NOT NULL REFERENCES projects(project_id) ON UPDATE CASCADE ON DELETE CASCADE,
  asset_id      VARCHAR(60) NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE,
  qty_extra     INT NOT NULL DEFAULT 1 CHECK (qty_extra > 0),
  note          TEXT,
  requested_by  UUID REFERENCES users(user_id),
  status        VARCHAR(15) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'DIBATALKAN')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- B.4  ASET: Bukti Perbaikan per Unit (Nota Part, Video, Tempat Perbaikan)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS asset_repairs (
  repair_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id            VARCHAR(80) NOT NULL REFERENCES asset_units(unit_id) ON UPDATE CASCADE,
  asset_id           VARCHAR(60) NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE,
  receipt_photo_url  TEXT NOT NULL,
  proof_video_url    TEXT NOT NULL,
  repair_place       VARCHAR(180) NOT NULL,
  repair_cost        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  notes              TEXT,
  repaired_by        VARCHAR(150) NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- B.6  RIWAYAT HARGA: view gabungan harga unit aset & batch material
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_price_history AS
SELECT
  'ASET'::TEXT          AS item_type,
  u.asset_id            AS item_id,
  u.purchase_date       AS purchase_date,
  u.purchase_price      AS price,
  COALESCE(u.supplier_name, '-') AS supplier_name,
  COUNT(*)::NUMERIC     AS qty
FROM asset_units u
GROUP BY u.asset_id, u.purchase_date, u.purchase_price, COALESCE(u.supplier_name, '-')
UNION ALL
SELECT
  'MATERIAL'::TEXT      AS item_type,
  s.material_id         AS item_id,
  COALESCE(s.entry_date, s.updated_at::DATE) AS purchase_date,
  s.purchase_price      AS price,
  COALESCE(s.supplier_name, '-') AS supplier_name,
  s.qty_received        AS qty
FROM material_stocks s
WHERE s.stock_source = 'STOK_BARU';
