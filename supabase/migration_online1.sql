-- ============================================================================
-- GudanKu — Migrasi ONLINE 1: Login Supabase Auth + Sinkronisasi Multi-HP + RLS
-- ----------------------------------------------------------------------------
-- * Non-destruktif: hanya CREATE ... IF NOT EXISTS / CREATE OR REPLACE.
--   Tidak ada DROP TABLE, tidak menyentuh tabel relasional lama (schema.sql dst).
-- * Aman dijalankan ulang.
-- * Jalankan di Supabase Dashboard → SQL Editor (cukup file ini untuk mode online).
--
-- Desain:
--   app_accounts  : penghubung akun login Supabase Auth (auth.users) ↔ user aplikasi
--                   (users.user_id di Dexie) + role. Hanya bisa diubah server
--                   (API /api/auth/* dengan service role), tidak dari browser.
--   sync_records  : cermin semua tabel Dexie (satu baris = satu record, kolom data
--                   JSONB). Semua HP mengirim (push) & mengambil (pull) dari sini,
--                   sehingga skema Dexie bisa berkembang tanpa migrasi kolom.
--   Hapus data    : tidak pernah DELETE dari browser; dipakai "tombstone"
--                   (deleted = true) supaya HP lain ikut menghapus.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_accounts (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  app_user_id  TEXT NOT NULL UNIQUE,
  email        TEXT NOT NULL,
  full_name    TEXT NOT NULL DEFAULT '',
  role         TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN_GUDANG', 'MANDOR')),
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sync_records (
  table_name TEXT NOT NULL,
  row_id     TEXT NOT NULL,
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,
  deleted    BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_by UUID,
  PRIMARY KEY (table_name, row_id)
);

CREATE INDEX IF NOT EXISTS sync_records_updated_at_idx ON public.sync_records (updated_at);

-- ---------------------------------------------------------------------------
-- Helper (SECURITY DEFINER agar bisa membaca app_accounts tanpa rekursi RLS)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gk_my_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.app_accounts WHERE auth_user_id = auth.uid() AND is_active LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.gk_my_app_user_id() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_user_id FROM public.app_accounts WHERE auth_user_id = auth.uid() AND is_active LIMIT 1
$$;

-- Tabel master yang hanya boleh diubah OWNER (sesuai SPEC: Master Progres Kerja & Task, Daftar Pengguna).
CREATE OR REPLACE FUNCTION public.gk_owner_only_table(t TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT t IN (
    'task_masters', 'task_master_requirements', 'work_progress_masters',
    'progress_task_mappings', 'progress_master_requirements', 'app_settings'
  )
$$;

-- Server selalu mengisi updated_at (jam server, bukan jam HP) & updated_by,
-- dan membuang field password lama agar tidak pernah tersimpan di cloud.
CREATE OR REPLACE FUNCTION public.gk_sync_records_before_write() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := auth.uid();
  IF NEW.table_name = 'users' THEN
    NEW.data := NEW.data - 'password' - 'password_display' - 'security_answer_1' - 'security_answer_2';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gk_sync_records_before_write ON public.sync_records;
CREATE TRIGGER gk_sync_records_before_write
  BEFORE INSERT OR UPDATE ON public.sync_records
  FOR EACH ROW EXECUTE FUNCTION public.gk_sync_records_before_write();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE public.app_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_records ENABLE ROW LEVEL SECURITY;

-- app_accounts: anggota aktif boleh membaca (untuk daftar pengguna). Tulis hanya lewat server.
DROP POLICY IF EXISTS gk_app_accounts_select ON public.app_accounts;
CREATE POLICY gk_app_accounts_select ON public.app_accounts
  FOR SELECT TO authenticated
  USING (public.gk_my_role() IS NOT NULL OR auth_user_id = auth.uid());

-- sync_records: baca = semua anggota aktif.
DROP POLICY IF EXISTS gk_sync_select ON public.sync_records;
CREATE POLICY gk_sync_select ON public.sync_records
  FOR SELECT TO authenticated
  USING (public.gk_my_role() IS NOT NULL);

-- Aturan tulis (dipakai INSERT & UPDATE):
--   * users        : OWNER bebas; user lain hanya baris miliknya, role tidak boleh diubah, tidak boleh hapus.
--   * master OWNER : hanya OWNER.
--   * lainnya      : semua anggota aktif (aturan detail per aksi tetap dijaga di aplikasi).
CREATE OR REPLACE FUNCTION public.gk_can_write(t TEXT, rid TEXT, d JSONB, del BOOLEAN) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN public.gk_my_role() IS NULL THEN FALSE
    WHEN public.gk_my_role() = 'OWNER' THEN TRUE
    WHEN t = 'users' THEN
      rid = public.gk_my_app_user_id() AND NOT del AND COALESCE(d->>'role', '') = public.gk_my_role()
    WHEN public.gk_owner_only_table(t) THEN FALSE
    ELSE TRUE
  END
$$;

DROP POLICY IF EXISTS gk_sync_insert ON public.sync_records;
CREATE POLICY gk_sync_insert ON public.sync_records
  FOR INSERT TO authenticated
  WITH CHECK (public.gk_can_write(table_name, row_id, data, deleted));

DROP POLICY IF EXISTS gk_sync_update ON public.sync_records;
CREATE POLICY gk_sync_update ON public.sync_records
  FOR UPDATE TO authenticated
  USING (public.gk_can_write(table_name, row_id, data, deleted))
  WITH CHECK (public.gk_can_write(table_name, row_id, data, deleted));
-- Tidak ada policy DELETE: browser tidak bisa menghapus baris (pakai tombstone).

-- Pengunjung tanpa login (anon) tidak punya akses sama sekali.
REVOKE ALL ON public.app_accounts FROM anon;
REVOKE ALL ON public.sync_records FROM anon;
GRANT SELECT ON public.app_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sync_records TO authenticated;
-- Proyek Supabase baru tidak otomatis memberi akses ke tabel baru: beri eksplisit.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_records TO service_role;
GRANT EXECUTE ON FUNCTION public.gk_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_my_app_user_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_owner_only_table(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gk_can_write(TEXT, TEXT, JSONB, BOOLEAN) TO authenticated, service_role;
