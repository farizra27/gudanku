-- ============================================================================
-- KasKu — 23 Des 2026: role STAFF_KASKU ("Staff KasKu") + buku kas bersama (sinkron)
-- Jalankan di Supabase › SQL Editor SETELAH migration_role_staff_rab.sql.
-- Aman diulang. Tidak menghapus tabel maupun data; hak role lain tidak berubah.
-- Bila migration_role_admin.sql / migration_role_staff_rab.sql dijalankan ulang, jalankan file ini lagi sesudahnya.
-- Bila nanti ada tabel baru ber-RLS di schema public, jalankan ulang file ini supaya tabel itu ikut tertutup.
--
--  1. app_accounts.role boleh berisi 'STAFF_KASKU'.
--  2. gk_is_kasku_only(): TRUE bila pemanggil ber-role STAFF_KASKU (aktif).
--  3. Policy RESTRICTIVE: STAFF_KASKU tidak bisa membaca/menulis data GudanKu & RaB.Ku sama sekali,
--     dan di app_accounts hanya melihat barisnya sendiri (untuk mengetahui role-nya saat login).
--  4. kasku_referensi(): satu-satunya data bersama untuk KasKu, HANYA BACA dan hanya nama:
--     proyek (id, nama, status) dan material (id, nama). Harga, stok, alamat, dan pemilik tidak ikut.
--     Boleh dipanggil OWNER, ADMIN, STAFF_KASKU; role lain mendapat error.
--  5. Tabel kas_* (baru): satu buku kas bersama untuk OWNER, ADMIN, dan STAFF_KASKU.
--     Catatan tidak bisa dihapus atau diubah, hanya dicoret; pencatat dan pencoret dicatat database.
--     Nilai kontrak & uang diterima (kas_proyek) hanya untuk OWNER & ADMIN.
-- ============================================================================
BEGIN;

ALTER TABLE public.app_accounts DROP CONSTRAINT IF EXISTS app_accounts_role_check;
ALTER TABLE public.app_accounts
  ADD CONSTRAINT app_accounts_role_check
  CHECK (role IN ('ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR', 'STAFF_RAB', 'STAFF_KASKU'));

CREATE OR REPLACE FUNCTION public.gk_is_kasku_only() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.gk_my_role() = 'STAFF_KASKU', FALSE)
$$;
REVOKE ALL ON FUNCTION public.gk_is_kasku_only() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gk_is_kasku_only() TO authenticated, service_role;

DROP POLICY IF EXISTS gk_kasku_only_own_account ON public.app_accounts;
CREATE POLICY gk_kasku_only_own_account ON public.app_accounts AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (NOT public.gk_is_kasku_only() OR auth_user_id = auth.uid());

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
      AND c.relname <> 'app_accounts'
      AND c.relname NOT LIKE 'kas\_%' -- tabel KasKu nanti punya aturannya sendiri
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS gk_block_kasku_only ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY gk_block_kasku_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.gk_is_kasku_only()) WITH CHECK (NOT public.gk_is_kasku_only())',
      t
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.kasku_referensi()
RETURNS TABLE (jenis TEXT, id TEXT, nama TEXT, status TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(public.gk_my_role(), '') NOT IN ('OWNER', 'ADMIN', 'STAFF_KASKU') THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT 'proyek'::TEXT, s.row_id::TEXT, s.data->>'project_name', s.data->>'status'
    FROM public.sync_records s
    WHERE s.table_name = 'projects' AND NOT s.deleted AND COALESCE(s.data->>'project_name', '') <> ''
    UNION ALL
    SELECT 'material'::TEXT, s.row_id::TEXT, s.data->>'material_name', NULL::TEXT
    FROM public.sync_records s
    WHERE s.table_name = 'materials' AND NOT s.deleted AND COALESCE(s.data->>'material_name', '') <> ''
      AND COALESCE(s.data->>'is_archived', 'false') <> 'true';
END $$;
REVOKE ALL ON FUNCTION public.kasku_referensi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kasku_referensi() TO authenticated;

-- ---------------------------------------------------------------- 5. Buku kas bersama
CREATE OR REPLACE FUNCTION public.kasku_boleh() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.gk_my_role() IN ('OWNER', 'ADMIN', 'STAFF_KASKU'), FALSE)
$$;
CREATE OR REPLACE FUNCTION public.kasku_penuh() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.gk_my_role() IN ('OWNER', 'ADMIN'), FALSE)
$$;
-- Dipanggil aplikasi sebelum sinkron: memastikan tabel ada dan akun masih berhak.
CREATE OR REPLACE FUNCTION public.kasku_siap() RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.kasku_boleh() THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  RETURN public.gk_my_role();
END $$;

CREATE TABLE IF NOT EXISTS public.kas_buku (
  id            UUID PRIMARY KEY,
  satu          BOOLEAN NOT NULL DEFAULT TRUE UNIQUE CHECK (satu), -- hanya boleh ada satu buku bersama
  nama          TEXT NOT NULL,
  saldo_awal    BIGINT NOT NULL,
  tanggal_mulai DATE NOT NULL,
  diubah        TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.kas_catatan (
  id           UUID PRIMARY KEY,
  buku_id      UUID NOT NULL REFERENCES public.kas_buku (id),
  tanggal      DATE NOT NULL,
  jenis        TEXT NOT NULL CHECK (jenis IN ('masuk', 'keluar', 'selisih')),
  nominal      BIGINT NOT NULL,
  proyek_id    TEXT, -- kosong = Harian
  dari         TEXT NOT NULL CHECK (dari IN ('laci', 'bank')),
  keterangan   TEXT NOT NULL CHECK (length(keterangan) <= 200),
  ada_foto     BOOLEAN NOT NULL DEFAULT FALSE,
  dibuat       TIMESTAMPTZ NOT NULL,
  dicoret      TIMESTAMPTZ,
  oleh         TEXT,
  dibuat_oleh  UUID,
  dicoret_oleh UUID,
  berubah      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (CASE WHEN jenis = 'selisih' THEN nominal <> 0 ELSE nominal > 0 END)
);
CREATE INDEX IF NOT EXISTS kas_catatan_berubah_idx ON public.kas_catatan (berubah, id);

CREATE TABLE IF NOT EXISTS public.kas_foto (
  catatan_id UUID PRIMARY KEY REFERENCES public.kas_catatan (id),
  data       TEXT NOT NULL CHECK (data ~ '^data:image/(jpeg|png|webp);base64,' AND length(data) < 3000000)
);

CREATE TABLE IF NOT EXISTS public.kas_hitung (
  id          UUID PRIMARY KEY,
  buku_id     UUID NOT NULL REFERENCES public.kas_buku (id),
  tanggal     DATE NOT NULL,
  saldo_buku  BIGINT NOT NULL,
  uang_fisik  BIGINT NOT NULL,
  selisih     BIGINT NOT NULL CHECK (selisih = uang_fisik - saldo_buku),
  dibuat      TIMESTAMPTZ NOT NULL,
  dibuat_oleh UUID,
  berubah     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS kas_hitung_berubah_idx ON public.kas_hitung (berubah, id);

CREATE TABLE IF NOT EXISTS public.kas_proyek (
  id             TEXT PRIMARY KEY, -- project_id GudanKu/RaB.Ku; namanya tidak disalin ke sini
  nilai_kontrak  BIGINT NOT NULL CHECK (nilai_kontrak >= 0),
  diterima_klien BIGINT NOT NULL CHECK (diterima_klien >= 0),
  status         TEXT NOT NULL CHECK (status IN ('berjalan', 'ditutup')),
  diubah         TIMESTAMPTZ NOT NULL
);

-- Siapa dan kapan diisi database, bukan oleh aplikasi.
CREATE OR REPLACE FUNCTION public.kas_catatan_sebelum() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.dibuat_oleh := auth.uid();
    NEW.oleh := (SELECT a.full_name FROM public.app_accounts a WHERE a.auth_user_id = auth.uid());
    NEW.dicoret_oleh := CASE WHEN NEW.dicoret IS NOT NULL THEN auth.uid() END;
  ELSE
    IF OLD.dicoret IS NOT NULL OR NEW.dicoret IS NULL THEN
      RETURN NULL; -- sudah dicoret: coretan pertama yang berlaku dan tidak bisa dibatalkan
    END IF;
    NEW.dicoret_oleh := auth.uid();
  END IF;
  NEW.berubah := clock_timestamp();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS kas_catatan_sebelum ON public.kas_catatan;
CREATE TRIGGER kas_catatan_sebelum BEFORE INSERT OR UPDATE ON public.kas_catatan
  FOR EACH ROW EXECUTE FUNCTION public.kas_catatan_sebelum();

CREATE OR REPLACE FUNCTION public.kas_hitung_sebelum() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.dibuat_oleh := auth.uid();
  NEW.berubah := clock_timestamp();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS kas_hitung_sebelum ON public.kas_hitung;
CREATE TRIGGER kas_hitung_sebelum BEFORE INSERT ON public.kas_hitung
  FOR EACH ROW EXECUTE FUNCTION public.kas_hitung_sebelum();

ALTER TABLE public.kas_buku ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kas_catatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kas_foto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kas_hitung ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kas_proyek ENABLE ROW LEVEL SECURITY;

-- Hak per kolom: tidak ada DELETE sama sekali, dan pada catatan hanya kolom "dicoret" yang bisa diubah.
REVOKE ALL ON public.kas_buku, public.kas_catatan, public.kas_foto, public.kas_hitung, public.kas_proyek FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.kas_buku, public.kas_catatan, public.kas_foto, public.kas_hitung, public.kas_proyek TO authenticated;
GRANT UPDATE (saldo_awal, tanggal_mulai, diubah) ON public.kas_buku TO authenticated;
GRANT UPDATE (dicoret) ON public.kas_catatan TO authenticated;
GRANT UPDATE (nilai_kontrak, diterima_klien, status, diubah) ON public.kas_proyek TO authenticated;

DROP POLICY IF EXISTS kas_buku_baca ON public.kas_buku;
CREATE POLICY kas_buku_baca ON public.kas_buku FOR SELECT TO authenticated USING ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_buku_mulai ON public.kas_buku;
CREATE POLICY kas_buku_mulai ON public.kas_buku FOR INSERT TO authenticated WITH CHECK ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_buku_ubah ON public.kas_buku;
CREATE POLICY kas_buku_ubah ON public.kas_buku FOR UPDATE TO authenticated USING ((SELECT public.kasku_penuh())) WITH CHECK ((SELECT public.kasku_penuh()));

DROP POLICY IF EXISTS kas_catatan_baca ON public.kas_catatan;
CREATE POLICY kas_catatan_baca ON public.kas_catatan FOR SELECT TO authenticated USING ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_catatan_tulis ON public.kas_catatan;
CREATE POLICY kas_catatan_tulis ON public.kas_catatan FOR INSERT TO authenticated WITH CHECK ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_catatan_coret ON public.kas_catatan;
CREATE POLICY kas_catatan_coret ON public.kas_catatan FOR UPDATE TO authenticated USING ((SELECT public.kasku_boleh())) WITH CHECK ((SELECT public.kasku_boleh()));

DROP POLICY IF EXISTS kas_foto_baca ON public.kas_foto;
CREATE POLICY kas_foto_baca ON public.kas_foto FOR SELECT TO authenticated USING ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_foto_tulis ON public.kas_foto;
CREATE POLICY kas_foto_tulis ON public.kas_foto FOR INSERT TO authenticated WITH CHECK ((SELECT public.kasku_boleh()));

DROP POLICY IF EXISTS kas_hitung_baca ON public.kas_hitung;
CREATE POLICY kas_hitung_baca ON public.kas_hitung FOR SELECT TO authenticated USING ((SELECT public.kasku_boleh()));
DROP POLICY IF EXISTS kas_hitung_tulis ON public.kas_hitung;
CREATE POLICY kas_hitung_tulis ON public.kas_hitung FOR INSERT TO authenticated WITH CHECK ((SELECT public.kasku_boleh()));

DROP POLICY IF EXISTS kas_proyek_penuh ON public.kas_proyek;
CREATE POLICY kas_proyek_penuh ON public.kas_proyek FOR ALL TO authenticated USING ((SELECT public.kasku_penuh())) WITH CHECK ((SELECT public.kasku_penuh()));

REVOKE ALL ON FUNCTION public.kasku_boleh(), public.kasku_penuh(), public.kasku_siap(), public.kas_catatan_sebelum(), public.kas_hitung_sebelum() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kasku_boleh(), public.kasku_penuh(), public.kasku_siap() TO authenticated;

COMMIT;

-- Cek hasil (hanya membaca):
-- SELECT tablename, policyname FROM pg_policies WHERE policyname LIKE 'gk_%kasku_only%' ORDER BY 1;
