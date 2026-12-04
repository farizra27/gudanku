-- ============================================================================
-- RaB.Ku (/rab) — Migrasi RAB NOTULEN 1: Modul 1 ERP Rencana Anggaran Biaya
-- ----------------------------------------------------------------------------
-- ATURAN WAJIB (non-destruktif, aman dijalankan berulang):
--   * HANYA membuat objek BARU: CREATE TABLE IF NOT EXISTS rab_*, index, trigger, fungsi
--     rab_* / gk_rab_*, policy baru, GRANT. TIDAK ADA DROP TABLE dan TIDAK ADA ALTER TABLE
--     terhadap tabel AplikasiGudangku yang sudah berjalan (projects, work_progress_masters,
--     project_task_checklists, materials, assets / Asset_SKUs, price_references, material_stocks,
--     material_transactions, users, sync_records, dst.).
--   * ALTER TABLE di file ini hanya menyentuh tabel rab_* milik modul ini (menambah FK bila tabel
--     induk Gudangku ada, dan ENABLE ROW LEVEL SECURITY).
--   * Modul RaB.Ku hanya MEMBACA (SELECT) tabel Gudangku. Tidak ada INSERT/UPDATE/DELETE ke sana.
--
-- Urutan: jalankan di Supabase Dashboard → SQL Editor (sumber: Primary Database) SETELAH
--   migration_online1.sql → … → migration_notulen8_1.sql.
--
-- Pemetaan ke model online (sama seperti media_retention_logs di Notulen 8.1):
--   Aplikasi menyimpan data di Dexie (IndexedDB) dan mencerminkannya ke public.sync_records
--   (table_name = 'rab_headers', 'rab_work_items', …). Tabel relasional rab_* di bawah menjaga
--   skema tetap tertulis & bisa dipakai laporan/cron server. Keduanya dikunci OWNER & ADMIN:
--     (1) tabel rab_*            : RLS policy OWNER & ADMIN (gk_my_role() IN ('OWNER','ADMIN')).
--     (2) sync_records 'rab_%'   : policy RESTRICTIVE baru → ADMIN_GUDANG & MANDOR tidak bisa
--                                  membaca, menambah, atau mengubah record RAB sama sekali.
--
-- Nama tabel Gudangku yang dipakai FK: projects(project_id VARCHAR), work_progress_masters
-- (progress_master_id UUID), materials(material_id VARCHAR), assets(asset_id VARCHAR = Asset_SKUs),
-- users(user_id UUID). FK hanya dipasang bila tabel induk ada (mode online murni tidak punya
-- tabel relasional lama).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Fungsi trigger updated_at (khusus modul RAB)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rab_set_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. rab_headers — kepala RAB per proyek (+ revisi)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_headers (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id               VARCHAR(60) NOT NULL,
  rab_code                 VARCHAR(60) NOT NULL,
  revision_no              INT NOT NULL DEFAULT 1 CHECK (revision_no >= 1),
  revision_label           VARCHAR(60),
  is_active_revision       BOOLEAN NOT NULL DEFAULT TRUE,
  status                   VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'LOCKED')),
  -- Dana cadangan tak terduga: HANYA di sisi modal (RAP), tidak pernah tampil ke klien.
  contingency_pct          NUMERIC NOT NULL DEFAULT 0 CHECK (contingency_pct >= 0),
  enable_management_fee    BOOLEAN NOT NULL DEFAULT FALSE,
  management_fee_pct       NUMERIC NOT NULL DEFAULT 0 CHECK (management_fee_pct >= 0),
  enable_ppn               BOOLEAN NOT NULL DEFAULT FALSE,
  ppn_pct                  NUMERIC NOT NULL DEFAULT 11 CHECK (ppn_pct >= 0),
  -- Simulasi tawar-menawar klien
  client_target_price      NUMERIC CHECK (client_target_price IS NULL OR client_target_price >= 0),
  discount_mode_a_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
  discount_mode_b_amount   NUMERIC NOT NULL DEFAULT 0 CHECK (discount_mode_b_amount >= 0),
  notes                    TEXT,
  locked_at                TIMESTAMPTZ,
  created_by               UUID,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rab_headers_project_idx ON public.rab_headers (project_id);
CREATE INDEX IF NOT EXISTS rab_headers_code_rev_idx ON public.rab_headers (rab_code, revision_no);
-- Satu proyek hanya punya 1 revisi aktif.
CREATE UNIQUE INDEX IF NOT EXISTS rab_headers_one_active_per_project
  ON public.rab_headers (project_id) WHERE is_active_revision;

DROP TRIGGER IF EXISTS rab_headers_updated_at ON public.rab_headers;
CREATE TRIGGER rab_headers_updated_at
  BEFORE UPDATE ON public.rab_headers
  FOR EACH ROW EXECUTE FUNCTION public.rab_set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. rab_work_items — baris utama "Proses Kerja"
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_work_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rab_id              UUID NOT NULL REFERENCES public.rab_headers(id) ON DELETE CASCADE,
  progress_master_id  UUID,
  sort_order          INT NOT NULL DEFAULT 0,
  work_name           VARCHAR(255) NOT NULL,
  block_group         VARCHAR(120),
  volume              NUMERIC NOT NULL DEFAULT 1 CHECK (volume >= 0),
  unit                VARCHAR(20) NOT NULL,
  unit_price_rab      NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price_rab >= 0),
  rap_mode            VARCHAR(10) NOT NULL DEFAULT 'CEPAT' CHECK (rap_mode IN ('CEPAT', 'RINCI')),
  unit_price_rap      NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price_rap >= 0),
  highlight_status    VARCHAR(12) NOT NULL DEFAULT 'FIX' CHECK (highlight_status IN ('FIX', 'PERKIRAAN', 'CEK_HARGA')),
  is_discountable     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rab_work_items_rab_idx ON public.rab_work_items (rab_id, progress_master_id, sort_order);
CREATE INDEX IF NOT EXISTS rab_work_items_block_idx ON public.rab_work_items (rab_id, block_group) WHERE block_group IS NOT NULL;

DROP TRIGGER IF EXISTS rab_work_items_updated_at ON public.rab_work_items;
CREATE TRIGGER rab_work_items_updated_at
  BEFORE UPDATE ON public.rab_work_items
  FOR EACH ROW EXECUTE FUNCTION public.rab_set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. rab_rap_breakdowns — laci rincian internal Mode Rinci (100% tersembunyi dari klien)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_rap_breakdowns (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_item_id             UUID NOT NULL REFERENCES public.rab_work_items(id) ON DELETE CASCADE,
  cost_category            VARCHAR(10) NOT NULL CHECK (cost_category IN ('MATERIAL', 'ALAT', 'UPAH', 'SUBKON')),
  material_id              VARCHAR(60),
  asset_sku_id             VARCHAR(60),
  item_name                VARCHAR(255) NOT NULL,
  qty                      NUMERIC NOT NULL DEFAULT 1 CHECK (qty >= 0),
  unit                     VARCHAR(20) NOT NULL,
  unit_price_rap           NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price_rap >= 0),
  -- TRUE (dan unit_price_rap = 0) bila stok SISA_PROYEK / unit Sehat Asset_SKUs tersedia di gudang
  is_sisa_proyek_or_owned  BOOLEAN NOT NULL DEFAULT FALSE,
  subtotal                 NUMERIC GENERATED ALWAYS AS (qty * unit_price_rap) STORED,
  notes                    TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rab_rap_breakdowns_owned_zero CHECK (NOT is_sisa_proyek_or_owned OR unit_price_rap = 0)
);

CREATE INDEX IF NOT EXISTS rab_rap_breakdowns_item_idx ON public.rab_rap_breakdowns (work_item_id);
CREATE INDEX IF NOT EXISTS rab_rap_breakdowns_material_idx ON public.rab_rap_breakdowns (material_id) WHERE material_id IS NOT NULL;

-- Mode RINCI: unit_price_rap baris pekerjaan = SUM(subtotal rincian) / volume (otomatis).
CREATE OR REPLACE FUNCTION public.rab_sync_rinci_unit_price() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_item UUID := COALESCE(NEW.work_item_id, OLD.work_item_id);
BEGIN
  UPDATE public.rab_work_items w
     SET unit_price_rap = CASE WHEN w.volume > 0 THEN
           COALESCE((SELECT SUM(b.qty * b.unit_price_rap) FROM public.rab_rap_breakdowns b WHERE b.work_item_id = w.id), 0) / w.volume
         ELSE 0 END
   WHERE w.id = v_item AND w.rap_mode = 'RINCI';
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS rab_rap_breakdowns_sync_price ON public.rab_rap_breakdowns;
CREATE TRIGGER rab_rap_breakdowns_sync_price
  AFTER INSERT OR UPDATE OR DELETE ON public.rab_rap_breakdowns
  FOR EACH ROW EXECUTE FUNCTION public.rab_sync_rinci_unit_price();

-- ---------------------------------------------------------------------------
-- 4. rab_historical_imports & rab_work_masters — pustaka harga proses kerja
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_historical_imports (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rab_year          INT NOT NULL CHECK (rab_year BETWEEN 1990 AND 2200),
  old_project_name  VARCHAR(180) NOT NULL,
  file_name         VARCHAR(255),
  items_extracted   INT NOT NULL DEFAULT 0 CHECK (items_extracted >= 0),
  imported_by       UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rab_work_masters (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_name        VARCHAR(255) NOT NULL,
  normalized_name  VARCHAR(255) NOT NULL,
  phase_name       VARCHAR(180),
  unit             VARCHAR(20) NOT NULL,
  unit_price       NUMERIC NOT NULL CHECK (unit_price >= 0),
  source_type      VARCHAR(15) NOT NULL CHECK (source_type IN ('EXCEL_IMPORT', 'PROJECT_RAB')),
  import_id        UUID REFERENCES public.rab_historical_imports(id) ON DELETE CASCADE,
  project_id       VARCHAR(60),
  reference_year   INT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rab_work_masters_name_idx ON public.rab_work_masters (normalized_name, reference_year);
CREATE INDEX IF NOT EXISTS rab_work_masters_import_idx ON public.rab_work_masters (import_id);

-- ---------------------------------------------------------------------------
-- 5. rab_companion_rules — Smart Companion (saran item pendukung, internal Owner)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_companion_rules (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_keyword      VARCHAR(120) NOT NULL,
  suggested_category   VARCHAR(10) NOT NULL CHECK (suggested_category IN ('MATERIAL', 'ALAT', 'UPAH', 'SUBKON')),
  suggested_item_name  VARCHAR(255) NOT NULL,
  suggested_unit       VARCHAR(20),
  is_system_default    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rab_companion_rules_keyword_idx ON public.rab_companion_rules (lower(trigger_keyword));

-- Seed aturan bawaan (ID tetap = sama dengan seed aplikasi src/lib/rab/rabDefaults.ts → tidak dobel)
INSERT INTO public.rab_companion_rules (id, trigger_keyword, suggested_category, suggested_item_name, suggested_unit, is_system_default) VALUES
  ('7ab00000-0000-4000-8000-000000000001', 'Kamar Mandi', 'MATERIAL', 'Waterproofing coating lantai & dinding basah', 'm²', TRUE),
  ('7ab00000-0000-4000-8000-000000000002', 'Kamar Mandi', 'MATERIAL', 'Floor drain stainless', 'bh', TRUE),
  ('7ab00000-0000-4000-8000-000000000003', 'Kamar Mandi', 'MATERIAL', 'Semen instan perekat keramik / nat', 'sak', TRUE),
  ('7ab00000-0000-4000-8000-000000000004', 'Kamar Mandi', 'UPAH', 'Upah tukang keramik & sanitair', 'm²', TRUE),
  ('7ab00000-0000-4000-8000-000000000005', 'Dinding Kamar Mandi', 'MATERIAL', 'Waterproofing dinding s.d. tinggi 1,8 m', 'm²', TRUE),
  ('7ab00000-0000-4000-8000-000000000006', 'Besi', 'MATERIAL', 'Kawat bendrat', 'kg', TRUE),
  ('7ab00000-0000-4000-8000-000000000007', 'Besi', 'MATERIAL', 'Beton decking / tahu beton', 'bh', TRUE),
  ('7ab00000-0000-4000-8000-000000000008', 'Besi', 'ALAT', 'Bar cutter / bar bender', 'hari', TRUE),
  ('7ab00000-0000-4000-8000-000000000009', 'Besi', 'UPAH', 'Upah tukang besi (pembesian)', 'kg', TRUE),
  ('7ab00000-0000-4000-8000-00000000000a', 'Keramik', 'MATERIAL', 'Semen instan perekat keramik', 'sak', TRUE),
  ('7ab00000-0000-4000-8000-00000000000b', 'Keramik', 'MATERIAL', 'Nat keramik', 'kg', TRUE),
  ('7ab00000-0000-4000-8000-00000000000c', 'Keramik', 'MATERIAL', 'Klip / spacer perata keramik', 'pak', TRUE),
  ('7ab00000-0000-4000-8000-00000000000d', 'Keramik', 'ALAT', 'Mesin potong keramik', 'hari', TRUE),
  ('7ab00000-0000-4000-8000-00000000000e', 'Keramik', 'UPAH', 'Upah pasang keramik', 'm²', TRUE),
  ('7ab00000-0000-4000-8000-00000000000f', 'Pipa', 'MATERIAL', 'Fitting pipa (elbow, tee, sock)', 'bh', TRUE),
  ('7ab00000-0000-4000-8000-000000000010', 'Pipa', 'MATERIAL', 'Lem pipa PVC', 'kaleng', TRUE),
  ('7ab00000-0000-4000-8000-000000000011', 'Pipa', 'MATERIAL', 'Klem pipa', 'bh', TRUE),
  ('7ab00000-0000-4000-8000-000000000012', 'Pipa', 'UPAH', 'Upah tukang pipa / plumbing', 'titik', TRUE),
  ('7ab00000-0000-4000-8000-000000000013', 'Cat', 'MATERIAL', 'Cat dasar / plamir', 'kg', TRUE),
  ('7ab00000-0000-4000-8000-000000000014', 'Cat', 'MATERIAL', 'Amplas', 'lembar', TRUE),
  ('7ab00000-0000-4000-8000-000000000015', 'Cat', 'ALAT', 'Kuas & roll cat', 'set', TRUE),
  ('7ab00000-0000-4000-8000-000000000016', 'Cat', 'UPAH', 'Upah tukang cat', 'm²', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. rab_addendums & rab_addendum_items — CCO (pekerjaan tambah/kurang setelah LOCKED)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_addendums (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rab_id         UUID NOT NULL REFERENCES public.rab_headers(id) ON DELETE CASCADE,
  addendum_code  VARCHAR(30) NOT NULL,
  title          VARCHAR(255),
  status         VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED')),
  approved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rab_addendums_code_unique UNIQUE (rab_id, addendum_code)
);

CREATE TABLE IF NOT EXISTS public.rab_addendum_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  addendum_id         UUID NOT NULL REFERENCES public.rab_addendums(id) ON DELETE CASCADE,
  progress_master_id  UUID,
  work_item_id        UUID REFERENCES public.rab_work_items(id) ON DELETE SET NULL,
  work_name           VARCHAR(255) NOT NULL,
  change_type         VARCHAR(6) NOT NULL CHECK (change_type IN ('TAMBAH', 'KURANG')),
  -- positif untuk TAMBAH, negatif untuk KURANG
  volume_delta        NUMERIC NOT NULL,
  unit                VARCHAR(20) NOT NULL,
  unit_price_rab      NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price_rab >= 0),
  unit_price_rap      NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price_rap >= 0),
  CONSTRAINT rab_addendum_items_sign CHECK (
    (change_type = 'TAMBAH' AND volume_delta >= 0) OR (change_type = 'KURANG' AND volume_delta <= 0)
  )
);

CREATE INDEX IF NOT EXISTS rab_addendums_rab_idx ON public.rab_addendums (rab_id);
CREATE INDEX IF NOT EXISTS rab_addendum_items_addendum_idx ON public.rab_addendum_items (addendum_id);

-- ---------------------------------------------------------------------------
-- 7. FK ke tabel AplikasiGudangku — dipasang HANYA bila tabel induk ada.
--    (ALTER TABLE di sini hanya pada tabel rab_*; tabel Gudangku tidak diubah.)
-- ---------------------------------------------------------------------------
DO $rabfk$
DECLARE
  fk RECORD;
BEGIN
  FOR fk IN
    SELECT * FROM (VALUES
      ('rab_headers',        'rab_headers_project_fk',          'project_id',         'projects',              'project_id',         'RESTRICT'),
      ('rab_headers',        'rab_headers_created_by_fk',       'created_by',         'users',                 'user_id',            'SET NULL'),
      ('rab_work_items',     'rab_work_items_progress_fk',      'progress_master_id', 'work_progress_masters', 'progress_master_id', 'SET NULL'),
      ('rab_rap_breakdowns', 'rab_rap_breakdowns_material_fk',  'material_id',        'materials',             'material_id',        'SET NULL'),
      ('rab_rap_breakdowns', 'rab_rap_breakdowns_asset_sku_fk', 'asset_sku_id',       'assets',                'asset_id',           'SET NULL'),
      ('rab_historical_imports', 'rab_hist_imports_by_fk',      'imported_by',        'users',                 'user_id',            'SET NULL'),
      ('rab_work_masters',   'rab_work_masters_project_fk',     'project_id',         'projects',              'project_id',         'SET NULL'),
      ('rab_addendum_items', 'rab_addendum_items_progress_fk',  'progress_master_id', 'work_progress_masters', 'progress_master_id', 'SET NULL')
    ) AS t(tbl, conname, col, ref_tbl, ref_col, on_del)
  LOOP
    IF to_regclass('public.' || fk.ref_tbl) IS NULL THEN
      RAISE NOTICE 'Tabel public.% belum ada: FK % dilewati (mode online memakai sync_records).', fk.ref_tbl, fk.conname;
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = fk.conname) THEN
      CONTINUE;
    END IF;
    -- Tipe kolom induk harus sama (mis. projects.project_id VARCHAR, users.user_id UUID).
    IF (SELECT a.atttypid FROM pg_attribute a
         WHERE a.attrelid = ('public.' || fk.ref_tbl)::regclass AND a.attname = fk.ref_col AND NOT a.attisdropped)
       IS DISTINCT FROM
       (SELECT a.atttypid FROM pg_attribute a
         WHERE a.attrelid = ('public.' || fk.tbl)::regclass AND a.attname = fk.col AND NOT a.attisdropped)
    THEN
      RAISE NOTICE 'Tipe kolom %.% tidak cocok dengan %.%: FK % dilewati.', fk.tbl, fk.col, fk.ref_tbl, fk.ref_col, fk.conname;
      CONTINUE;
    END IF;
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I(%I) ON DELETE %s NOT VALID',
      fk.tbl, fk.conname, fk.col, fk.ref_tbl, fk.ref_col, fk.on_del
    );
  END LOOP;
END;
$rabfk$;

-- ---------------------------------------------------------------------------
-- 8. Hak akses OWNER & ADMIN
-- ---------------------------------------------------------------------------
-- 8a. Helper: TRUE hanya untuk akun login aktif ber-role OWNER atau ADMIN.
DO $rabhelper$
BEGIN
  IF to_regprocedure('public.gk_my_role()') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.gk_rab_is_owner() RETURNS BOOLEAN
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $body$
        SELECT COALESCE(public.gk_my_role() IN ('OWNER', 'ADMIN'), FALSE)
      $body$;
    $fn$;
  ELSE
    -- Belum ada login online (migration_online1.sql belum dijalankan): tertutup untuk browser.
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.gk_rab_is_owner() RETURNS BOOLEAN
      LANGUAGE sql STABLE AS $body$ SELECT FALSE $body$;
    $fn$;
  END IF;
  REVOKE ALL ON FUNCTION public.gk_rab_is_owner() FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.gk_rab_is_owner() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_rab_is_owner() TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_rab_is_owner() TO service_role;
  END IF;
END;
$rabhelper$;

-- 8b. RLS tabel rab_*: hanya OWNER & ADMIN (baca & tulis). ADMIN_GUDANG, MANDOR, anon = tertutup.
DO $rabrls$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_historical_imports',
    'rab_work_masters', 'rab_companion_rules', 'rab_addendums', 'rab_addendum_items'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_owner_only') THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.gk_rab_is_owner()) WITH CHECK (public.gk_rab_is_owner())',
          t || '_owner_only', t
        );
      END IF;
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
    END IF;
  END LOOP;
END;
$rabrls$;

-- 8c. sync_records (cermin Dexie): record table_name 'rab_%' hanya untuk OWNER & ADMIN.
--     Policy RESTRICTIVE BARU (digabung AND dengan policy lama) — policy & isi tabel lama tidak diubah.
DO $rabsync$
BEGIN
  IF to_regclass('public.sync_records') IS NULL THEN
    RAISE NOTICE 'sync_records belum ada: policy RAB pada sync_records dilewati.';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sync_records' AND policyname = 'gk_rab_owner_only_select') THEN
    CREATE POLICY gk_rab_owner_only_select ON public.sync_records AS RESTRICTIVE
      FOR SELECT TO authenticated
      USING (table_name NOT LIKE 'rab\_%' OR public.gk_rab_is_owner());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sync_records' AND policyname = 'gk_rab_owner_only_insert') THEN
    CREATE POLICY gk_rab_owner_only_insert ON public.sync_records AS RESTRICTIVE
      FOR INSERT TO authenticated
      WITH CHECK (table_name NOT LIKE 'rab\_%' OR public.gk_rab_is_owner());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sync_records' AND policyname = 'gk_rab_owner_only_update') THEN
    CREATE POLICY gk_rab_owner_only_update ON public.sync_records AS RESTRICTIVE
      FOR UPDATE TO authenticated
      USING (table_name NOT LIKE 'rab\_%' OR public.gk_rab_is_owner())
      WITH CHECK (table_name NOT LIKE 'rab\_%' OR public.gk_rab_is_owner());
  END IF;
END;
$rabsync$;

-- Selesai. Ringkasan:
--   * Tabel baru : rab_headers, rab_work_items, rab_rap_breakdowns, rab_historical_imports,
--                  rab_work_masters, rab_companion_rules (+22 aturan bawaan), rab_addendums,
--                  rab_addendum_items.
--   * Trigger    : updated_at (rab_headers, rab_work_items), sinkron harga RAP Mode Rinci.
--   * Akses      : RLS OWNER & ADMIN pada semua tabel rab_* + policy RESTRICTIVE OWNER & ADMIN untuk
--                  record 'rab_%' di sync_records. Tabel AplikasiGudangku TIDAK diubah.
--   * Tabel Dexie: rab_* (Dexie v12, ikut SYNC_TABLES).
