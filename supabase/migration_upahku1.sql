-- ============================================================================
-- UpahKu — 24 Des 2026, tahap 1: tukang, keahlian, tarif, dan absen 2 sesi per hari
-- Jalankan di Supabase › SQL Editor SETELAH migration_role_staff_kasku.sql.
-- Aman diulang. Hanya menambah tabel dan fungsi upahku_*; tabel dan hak aplikasi lain tidak berubah.
--
--  1. Hanya OWNER dan ADMIN aktif yang bisa membaca atau menulis, dijaga RLS (bukan hanya layar).
--     Data upah sengaja TIDAK lewat sync_records, karena isinya bisa dibaca Mandor dan Staff Gudang.
--  2. Pencatat dan waktu diisi database. Tidak ada hak DELETE dari aplikasi untuk tabel mana pun.
--  3. Tarif tidak diubah: tambah baris baru, atau coret bila salah ketik.
--  4. Absen hanya ditulis lewat upahku_simpan_absen(): satu tukang satu catatan per sesi, hadir mengalahkan absen,
--     dan catatan owner lain tidak pernah ditimpa diam-diam. Catatan lama disimpan di upahku_absen_riwayat.
-- ============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.upahku_boleh() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.gk_my_role() IN ('OWNER', 'ADMIN'), FALSE)
$$;

-- ---------------------------------------------------------------- Tabel
CREATE TABLE IF NOT EXISTS public.upahku_keahlian (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama       TEXT NOT NULL CHECK (nama = btrim(nama) AND length(nama) BETWEEN 1 AND 60),
  aktif      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);
CREATE UNIQUE INDEX IF NOT EXISTS upahku_keahlian_nama_unik ON public.upahku_keahlian (lower(nama));

CREATE TABLE IF NOT EXISTS public.upahku_tukang (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama       TEXT NOT NULL CHECK (nama = btrim(nama) AND length(nama) BETWEEN 1 AND 100),
  keahlian   UUID[] NOT NULL DEFAULT '{}', -- id upahku_keahlian
  telepon    TEXT NOT NULL DEFAULT '' CHECK (length(telepon) <= 30),
  aktif      BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE = diarsipkan
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);

CREATE TABLE IF NOT EXISTS public.upahku_tarif (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tukang_id  UUID NOT NULL REFERENCES public.upahku_tukang (id),
  harian     BIGINT NOT NULL CHECK (harian > 0 AND harian <= 100000000), -- rupiah per hari penuh (2 sesi)
  mulai      DATE NOT NULL,
  dicoret    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);
CREATE UNIQUE INDEX IF NOT EXISTS upahku_tarif_mulai_unik ON public.upahku_tarif (tukang_id, mulai) WHERE dicoret IS NULL;

CREATE SEQUENCE IF NOT EXISTS public.upahku_absen_versi;
CREATE TABLE IF NOT EXISTS public.upahku_absen (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tukang_id  UUID NOT NULL REFERENCES public.upahku_tukang (id),
  tanggal    DATE NOT NULL,
  sesi       TEXT NOT NULL CHECK (sesi IN ('pagi', 'siang')),
  proyek_id  TEXT NOT NULL CHECK (proyek_id <> ''), -- project_id GudanKu; namanya tidak disalin ke sini
  status     TEXT NOT NULL CHECK (status IN ('hadir', 'absen')),
  versi      BIGINT NOT NULL DEFAULT 0, -- berganti tiap perubahan, diisi trigger
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID,
  CONSTRAINT upahku_absen_satu_per_sesi UNIQUE (tukang_id, tanggal, sesi)
);
CREATE INDEX IF NOT EXISTS upahku_absen_tanggal_idx ON public.upahku_absen (tanggal);
CREATE INDEX IF NOT EXISTS upahku_absen_proyek_idx ON public.upahku_absen (proyek_id, tanggal);

-- Isi catatan SEBELUM diganti atau dikosongkan
CREATE TABLE IF NOT EXISTS public.upahku_absen_riwayat (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tukang_id   UUID NOT NULL,
  tanggal     DATE NOT NULL,
  sesi        TEXT NOT NULL,
  proyek_id   TEXT NOT NULL,
  status      TEXT NOT NULL,
  dicatat     TIMESTAMPTZ NOT NULL,
  dicatat_oleh UUID,
  diganti     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  diganti_oleh UUID
);
CREATE INDEX IF NOT EXISTS upahku_absen_riwayat_idx ON public.upahku_absen_riwayat (tukang_id, tanggal);

-- ---------------------------------------------------------------- Siapa dan kapan diisi database
CREATE OR REPLACE FUNCTION public.upahku_stempel() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    NEW.created_by := auth.uid();
  ELSE
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  END IF;
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_tarif_sebelum() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.dicoret := NULL;
  ELSIF OLD.dicoret IS NOT NULL THEN
    RAISE EXCEPTION 'Tarif ini sudah dicoret.' USING ERRCODE = 'P0001';
  ELSIF NEW.dicoret IS NOT NULL THEN
    NEW.dicoret := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_absen_catat() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    INSERT INTO public.upahku_absen_riwayat (tukang_id, tanggal, sesi, proyek_id, status, dicatat, dicatat_oleh, diganti_oleh)
    VALUES (OLD.tukang_id, OLD.tanggal, OLD.sesi, OLD.proyek_id, OLD.status, OLD.updated_at, OLD.updated_by, auth.uid());
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  NEW.versi := nextval('public.upahku_absen_versi');
  RETURN NEW;
END $$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['upahku_keahlian', 'upahku_tukang', 'upahku_tarif', 'upahku_absen'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS upahku_stempel ON public.%I', t);
    EXECUTE format('CREATE TRIGGER upahku_stempel BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.upahku_stempel()', t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS upahku_tarif_sebelum ON public.upahku_tarif;
CREATE TRIGGER upahku_tarif_sebelum BEFORE INSERT OR UPDATE ON public.upahku_tarif
  FOR EACH ROW EXECUTE FUNCTION public.upahku_tarif_sebelum();
DROP TRIGGER IF EXISTS upahku_absen_catat ON public.upahku_absen;
CREATE TRIGGER upahku_absen_catat BEFORE INSERT OR UPDATE OR DELETE ON public.upahku_absen
  FOR EACH ROW EXECUTE FUNCTION public.upahku_absen_catat();

-- ---------------------------------------------------------------- Hak akses
ALTER TABLE public.upahku_keahlian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upahku_tukang ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upahku_tarif ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upahku_absen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upahku_absen_riwayat ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.upahku_keahlian, public.upahku_tukang, public.upahku_tarif, public.upahku_absen, public.upahku_absen_riwayat
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.upahku_absen_versi FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.upahku_keahlian, public.upahku_tukang, public.upahku_tarif, public.upahku_absen, public.upahku_absen_riwayat TO authenticated;
GRANT INSERT (id, nama, aktif), UPDATE (nama, aktif) ON public.upahku_keahlian TO authenticated;
GRANT INSERT (id, nama, keahlian, telepon, aktif), UPDATE (nama, keahlian, telepon, aktif) ON public.upahku_tukang TO authenticated;
GRANT INSERT (id, tukang_id, harian, mulai), UPDATE (dicoret) ON public.upahku_tarif TO authenticated;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['upahku_keahlian', 'upahku_tukang', 'upahku_tarif', 'upahku_absen', 'upahku_absen_riwayat'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS upahku_penuh ON public.%I', t);
    EXECUTE format('CREATE POLICY upahku_penuh ON public.%I FOR ALL TO authenticated USING ((SELECT public.upahku_boleh())) WITH CHECK ((SELECT public.upahku_boleh()))', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- Simpan absen satu proyek, satu sesi
-- p_baris: [{"tukang_id": uuid, "status": "hadir" | "absen" | null, "dasar": versi yang dilihat layar | null}]
--   status null = kosongkan catatan tukang itu di proyek ini.
-- Jawaban per tukang (hasil):
--   tersimpan    catatan sekarang sama dengan yang dikirim
--   bentrok      sudah hadir di proyek lain pada sesi ini; tidak ada yang diubah
--   berubah      owner lain mengubah catatan ini setelah layar dibuka; tidak ada yang diubah
--   proyek_lain  dikirim sebagai absen, padahal sudah tercatat di proyek lain; catatan itu dibiarkan
-- Kolom lain berisi catatan yang berlaku sekarang, supaya layar bisa menyebut proyek dan pencatatnya.
CREATE OR REPLACE FUNCTION public.upahku_simpan_absen(p_proyek TEXT, p_tanggal DATE, p_sesi TEXT, p_baris JSONB)
RETURNS TABLE (tukang_id UUID, hasil TEXT, proyek_id TEXT, proyek_nama TEXT, status TEXT, versi BIGINT, oleh TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  b RECORD;
  ada public.upahku_absen%ROWTYPE;
  h TEXT;
BEGIN
  IF NOT public.upahku_boleh() THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  IF p_sesi IS NULL OR p_sesi NOT IN ('pagi', 'siang') THEN
    RAISE EXCEPTION 'Sesi harus pagi atau siang.' USING ERRCODE = '22023';
  END IF;
  IF p_tanggal IS NULL OR p_tanggal > (now() AT TIME ZONE 'Asia/Makassar')::DATE THEN
    RAISE EXCEPTION 'Absen tidak bisa diisi untuk tanggal yang belum tiba.' USING ERRCODE = '22023';
  END IF;
  IF p_baris IS NULL OR jsonb_typeof(p_baris) <> 'array' THEN
    RAISE EXCEPTION 'Daftar absen tidak terbaca.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = p_proyek AND NOT s.deleted) THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau sudah dihapus.' USING ERRCODE = '22023';
  END IF;

  -- Urut tukang_id, supaya dua owner yang menyimpan bersamaan tidak saling menunggu
  FOR b IN
    SELECT DISTINCT ON (x.tukang_id) x.tukang_id, x.status, x.dasar
    FROM jsonb_to_recordset(p_baris) AS x(tukang_id UUID, status TEXT, dasar BIGINT)
    ORDER BY x.tukang_id
  LOOP
    IF b.tukang_id IS NULL OR (b.status IS NOT NULL AND b.status NOT IN ('hadir', 'absen')) THEN
      RAISE EXCEPTION 'Daftar absen tidak terbaca.' USING ERRCODE = '22023';
    END IF;

    ada := NULL;
    SELECT a.* INTO ada FROM public.upahku_absen a
      WHERE a.tukang_id = b.tukang_id AND a.tanggal = p_tanggal AND a.sesi = p_sesi FOR UPDATE;
    IF ada.id IS NULL AND b.status IS NOT NULL AND b.dasar IS NULL THEN
      INSERT INTO public.upahku_absen (tukang_id, tanggal, sesi, proyek_id, status)
        VALUES (b.tukang_id, p_tanggal, p_sesi, p_proyek, b.status)
        ON CONFLICT ON CONSTRAINT upahku_absen_satu_per_sesi DO NOTHING;
      -- Baris ini, atau baris owner lain yang tersimpan sesaat lebih dulu
      SELECT a.* INTO ada FROM public.upahku_absen a
        WHERE a.tukang_id = b.tukang_id AND a.tanggal = p_tanggal AND a.sesi = p_sesi FOR UPDATE;
    END IF;

    IF ada.id IS NULL THEN
      -- Kosong di database: sama dengan yang diminta, atau baru saja dikosongkan owner lain
      h := CASE WHEN b.status IS NULL THEN 'tersimpan' ELSE 'berubah' END;
    ELSIF ada.proyek_id <> p_proyek THEN
      IF b.status = 'hadir' AND ada.status = 'absen' THEN
        UPDATE public.upahku_absen a SET proyek_id = p_proyek, status = 'hadir' WHERE a.id = ada.id RETURNING a.* INTO ada;
        h := 'tersimpan';
      ELSIF b.status = 'hadir' THEN
        h := 'bentrok';
      ELSIF b.status = 'absen' THEN
        h := 'proyek_lain';
      ELSE
        h := 'tersimpan'; -- memang tidak ada catatan di proyek ini
      END IF;
    ELSIF ada.status = b.status THEN
      h := 'tersimpan'; -- termasuk kiriman ulang setelah sinyal hilang
    ELSIF b.dasar IS DISTINCT FROM ada.versi THEN
      h := 'berubah';
    ELSIF b.status IS NULL THEN
      DELETE FROM public.upahku_absen a WHERE a.id = ada.id;
      ada := NULL;
      h := 'tersimpan';
    ELSE
      UPDATE public.upahku_absen a SET status = b.status WHERE a.id = ada.id RETURNING a.* INTO ada;
      h := 'tersimpan';
    END IF;

    RETURN QUERY SELECT b.tukang_id, h, ada.proyek_id,
      (SELECT s.data->>'project_name' FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = ada.proyek_id),
      ada.status, ada.versi,
      (SELECT c.full_name FROM public.app_accounts c WHERE c.auth_user_id = ada.updated_by);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.upahku_boleh(), public.upahku_stempel(), public.upahku_tarif_sebelum(), public.upahku_absen_catat(),
  public.upahku_simpan_absen(TEXT, DATE, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upahku_boleh(), public.upahku_simpan_absen(TEXT, DATE, TEXT, JSONB) TO authenticated;

COMMIT;

-- Cek hasil (hanya membaca):
-- SELECT tablename, policyname FROM pg_policies WHERE tablename LIKE 'upahku_%' ORDER BY 1;
