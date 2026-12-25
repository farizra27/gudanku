-- ============================================================================
-- UpahKu — 25 Des 2026, tahap 2: borongan, kasbon, tambahan, dan pembayaran per periode
-- Jalankan di Supabase › SQL Editor SETELAH migration_upahku1.sql. Butuh izin Fariz untuk production.
-- Aman diulang. Hanya menambah atau mengubah tabel dan fungsi upahku_*; aplikasi lain tidak berubah.
--
--  1. Hanya OWNER dan ADMIN aktif yang bisa membaca atau menulis (RLS, sama dengan tahap 1).
--  2. Pembayaran hanya lewat upahku_tandai_dibayar(): database menghitung ulang, menyimpan salinannya, lalu mengunci,
--     dalam satu transaksi. Ditekan dua kali tetap satu pembayaran.
--  3. Absen, tambahan, dan tarif yang menyentuh periode terbayar ditolak trigger. Koreksi masuk periode berikutnya.
--  4. Sisa kasbon tidak disimpan: selalu kasbon yang tidak dicoret dikurangi semua potongan.
--  5. Semua yang mengubah uang seorang tukang mengunci baris upahku_tukang lebih dulu, urut id bila lebih dari satu.
--  6. Tabel borongan dibuat di sini, tetapi ditulis lewat fungsi di migration_upahku3_borongan.sql.
-- ============================================================================
BEGIN;

-- ---------------------------------------------------------------- Borongan
CREATE TABLE IF NOT EXISTS public.upahku_borongan (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proyek_id       TEXT NOT NULL CHECK (proyek_id <> ''),
  proyek_nama     TEXT, -- disalin saat dibayar, karena proyek yang dihapus kehilangan namanya
  nama            TEXT NOT NULL CHECK (nama = btrim(nama) AND length(nama) BETWEEN 1 AND 120),
  nilai           BIGINT NOT NULL CHECK (nilai > 0 AND nilai <= 100000000000),
  kepala_id       UUID NOT NULL REFERENCES public.upahku_tukang (id),
  status          TEXT NOT NULL DEFAULT 'berjalan' CHECK (status IN ('berjalan', 'selesai', 'dibayar', 'batal')),
  tgl_mulai       DATE NOT NULL,
  tgl_selesai     DATE,
  dibayar_pada    TIMESTAMPTZ,
  dibatalkan_pada TIMESTAMPTZ,
  alasan_batal    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by      UUID,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by      UUID,
  CHECK (tgl_selesai IS NULL OR tgl_selesai >= tgl_mulai),
  CHECK (status NOT IN ('selesai', 'dibayar') OR tgl_selesai IS NOT NULL),
  CHECK ((status = 'dibayar') = (dibayar_pada IS NOT NULL)),
  CHECK ((status = 'batal') = (dibatalkan_pada IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS upahku_borongan_proyek_idx ON public.upahku_borongan (proyek_id);

-- Kepala tim ikut tercatat di sini
CREATE TABLE IF NOT EXISTS public.upahku_borongan_anggota (
  borongan_id UUID NOT NULL REFERENCES public.upahku_borongan (id),
  tukang_id   UUID NOT NULL REFERENCES public.upahku_tukang (id),
  PRIMARY KEY (borongan_id, tukang_id)
);
CREATE INDEX IF NOT EXISTS upahku_borongan_anggota_tukang_idx ON public.upahku_borongan_anggota (tukang_id);

CREATE TABLE IF NOT EXISTS public.upahku_borongan_riwayat (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  borongan_id UUID NOT NULL REFERENCES public.upahku_borongan (id),
  kejadian    TEXT NOT NULL,
  nilai_lama  BIGINT,
  nilai_baru  BIGINT,
  alasan      TEXT,
  pada        TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  oleh        UUID DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS upahku_borongan_riwayat_idx ON public.upahku_borongan_riwayat (borongan_id, id);

ALTER TABLE public.upahku_absen
  ADD COLUMN IF NOT EXISTS jenis TEXT NOT NULL DEFAULT 'harian' CHECK (jenis IN ('harian', 'borongan')),
  ADD COLUMN IF NOT EXISTS borongan_id UUID REFERENCES public.upahku_borongan (id);
ALTER TABLE public.upahku_absen DROP CONSTRAINT IF EXISTS upahku_absen_borongan_cocok;
ALTER TABLE public.upahku_absen ADD CONSTRAINT upahku_absen_borongan_cocok
  CHECK ((jenis = 'borongan') = (borongan_id IS NOT NULL) AND (jenis = 'harian' OR status = 'hadir'));
CREATE INDEX IF NOT EXISTS upahku_absen_borongan_idx ON public.upahku_absen (borongan_id) WHERE borongan_id IS NOT NULL;
ALTER TABLE public.upahku_absen_riwayat
  ADD COLUMN IF NOT EXISTS jenis TEXT NOT NULL DEFAULT 'harian',
  ADD COLUMN IF NOT EXISTS borongan_id UUID;

-- ---------------------------------------------------------------- Kasbon, tambahan, pembayaran
CREATE TABLE IF NOT EXISTS public.upahku_kasbon (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tukang_id    UUID NOT NULL REFERENCES public.upahku_tukang (id),
  tanggal      DATE NOT NULL,
  nominal      BIGINT NOT NULL CHECK (nominal > 0 AND nominal <= 1000000000),
  keterangan   TEXT NOT NULL DEFAULT '' CHECK (length(keterangan) <= 200),
  dicoret      TIMESTAMPTZ,
  dicoret_oleh UUID,
  alasan_coret TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by   UUID,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   UUID,
  CHECK (dicoret IS NULL OR length(btrim(alasan_coret)) > 0)
);
CREATE INDEX IF NOT EXISTS upahku_kasbon_tukang_idx ON public.upahku_kasbon (tukang_id, tanggal);

CREATE TABLE IF NOT EXISTS public.upahku_tambahan (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tukang_id    UUID NOT NULL REFERENCES public.upahku_tukang (id),
  proyek_id    TEXT CHECK (proyek_id <> ''), -- kosong hanya untuk bonus
  tanggal      DATE NOT NULL,
  jenis        TEXT NOT NULL CHECK (jenis IN ('lembur', 'bonus', 'penyesuaian')),
  nominal      BIGINT NOT NULL CHECK (nominal <> 0 AND abs(nominal) <= 1000000000),
  keterangan   TEXT NOT NULL CHECK (length(btrim(keterangan)) BETWEEN 1 AND 200),
  borongan_id  UUID REFERENCES public.upahku_borongan (id), -- terisi bila penyesuaian ini akibat borongan batal
  dicoret      TIMESTAMPTZ,
  dicoret_oleh UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by   UUID,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   UUID,
  CHECK (jenis = 'penyesuaian' OR nominal > 0),
  CHECK (jenis = 'bonus' OR proyek_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS upahku_tambahan_tanggal_idx ON public.upahku_tambahan (tanggal);
CREATE INDEX IF NOT EXISTS upahku_tambahan_tukang_idx ON public.upahku_tambahan (tukang_id, tanggal);

CREATE TABLE IF NOT EXISTS public.upahku_periode (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mulai      DATE NOT NULL,
  selesai    DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID,
  CHECK (selesai = mulai + 13),
  CONSTRAINT upahku_periode_tidak_tumpang EXCLUDE USING gist (daterange(mulai, selesai, '[]') WITH &&)
);

-- rincian: {"nama", "sesi_borongan", "sesi_absen",
--           "proyek": [{"proyek_id", "proyek_nama", "sesi", "harian", "lembur", "bonus", "penyesuaian", "jumlah"}],
--           "tarif":  [{"proyek_id", "tarif", "sesi"}]}
-- Jumlah semua proyek[].jumlah = upah_penuh, sebelum potong kasbon.
CREATE TABLE IF NOT EXISTS public.upahku_bayar (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  periode_id      UUID NOT NULL REFERENCES public.upahku_periode (id),
  tukang_id       UUID NOT NULL REFERENCES public.upahku_tukang (id),
  upah_penuh      BIGINT NOT NULL CHECK (upah_penuh >= 0),
  potongan_kasbon BIGINT NOT NULL CHECK (potongan_kasbon >= 0 AND potongan_kasbon <= upah_penuh),
  isi_amplop      BIGINT NOT NULL,
  rincian         JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(), -- waktu dibayar
  created_by      UUID,                               -- yang membayar
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by      UUID,
  CHECK (isi_amplop = upah_penuh - potongan_kasbon),
  CONSTRAINT upahku_bayar_sekali UNIQUE (periode_id, tukang_id)
);
CREATE INDEX IF NOT EXISTS upahku_bayar_tukang_idx ON public.upahku_bayar (tukang_id);

-- ---------------------------------------------------------------- Hitungan bantu
CREATE OR REPLACE FUNCTION public.upahku_terkunci(p_tukang UUID, p_tanggal DATE) RETURNS BOOLEAN
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.upahku_bayar b JOIN public.upahku_periode p ON p.id = b.periode_id
    WHERE b.tukang_id = p_tukang AND p_tanggal BETWEEN p.mulai AND p.selesai)
$$;

CREATE OR REPLACE FUNCTION public.upahku_sisa_kasbon(p_tukang UUID) RETURNS BIGINT
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  SELECT (COALESCE((SELECT sum(k.nominal) FROM public.upahku_kasbon k WHERE k.tukang_id = p_tukang AND k.dicoret IS NULL), 0)
        - COALESCE((SELECT sum(b.potongan_kasbon) FROM public.upahku_bayar b WHERE b.tukang_id = p_tukang), 0))::BIGINT
$$;

CREATE OR REPLACE FUNCTION public.upahku_rupiah(p BIGINT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p < 0 THEN '-' ELSE '' END || 'Rp. ' || replace(to_char(abs(p), 'FM999,999,999,999,999'), ',', '.')
$$;

/* Kunci semua yang menyangkut uang tukang ini sampai transaksi selesai. */
CREATE OR REPLACE FUNCTION public.upahku_kunci_tukang(p_tukang UUID) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n TEXT;
BEGIN
  IF NOT public.upahku_boleh() THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT t.nama INTO n FROM public.upahku_tukang t WHERE t.id = p_tukang FOR UPDATE;
  IF n IS NULL THEN
    RAISE EXCEPTION 'Tukang tidak ditemukan.' USING ERRCODE = '22023';
  END IF;
  RETURN n;
END $$;

-- ---------------------------------------------------------------- Trigger
-- Absen dan tambahan pada periode yang sudah dibayar tidak bisa ditambah, diubah, atau dihapus
CREATE OR REPLACE FUNCTION public.upahku_jaga_periode() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  terkunci BOOLEAN := FALSE;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM 1 FROM public.upahku_tukang t WHERE t.id = OLD.tukang_id FOR SHARE;
    terkunci := public.upahku_terkunci(OLD.tukang_id, OLD.tanggal);
  END IF;
  IF TG_OP <> 'DELETE' AND NOT terkunci THEN
    PERFORM 1 FROM public.upahku_tukang t WHERE t.id = NEW.tukang_id FOR SHARE;
    terkunci := public.upahku_terkunci(NEW.tukang_id, NEW.tanggal);
  END IF;
  IF terkunci THEN
    RAISE EXCEPTION 'Upah periode ini sudah dibayar dan terkunci. Koreksinya masuk periode berikutnya.' USING ERRCODE = 'P0001';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

-- Hadir di proyek borongan yang sedang dikerjakan otomatis menjadi sesi borongan. Sesudah itu jenisnya bisa diubah per sesi.
CREATE OR REPLACE FUNCTION public.upahku_absen_jenis() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status AND NEW.proyek_id = OLD.proyek_id THEN
    RETURN NEW;
  END IF;
  NEW.borongan_id := NULL;
  IF NEW.status = 'hadir' THEN
    SELECT b.id INTO NEW.borongan_id
      FROM public.upahku_borongan b JOIN public.upahku_borongan_anggota a ON a.borongan_id = b.id
      WHERE a.tukang_id = NEW.tukang_id AND b.proyek_id = NEW.proyek_id AND b.tgl_mulai <= NEW.tanggal
        AND (b.status = 'berjalan' OR (b.status IN ('selesai', 'dibayar') AND NEW.tanggal <= b.tgl_selesai))
      ORDER BY b.tgl_mulai DESC, b.id LIMIT 1;
  END IF;
  NEW.jenis := CASE WHEN NEW.borongan_id IS NULL THEN 'harian' ELSE 'borongan' END;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_absen_catat() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    INSERT INTO public.upahku_absen_riwayat (tukang_id, tanggal, sesi, proyek_id, status, jenis, borongan_id, dicatat, dicatat_oleh, diganti_oleh)
    VALUES (OLD.tukang_id, OLD.tanggal, OLD.sesi, OLD.proyek_id, OLD.status, OLD.jenis, OLD.borongan_id, OLD.updated_at, OLD.updated_by, auth.uid());
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  NEW.versi := nextval('public.upahku_absen_versi');
  RETURN NEW;
END $$;

-- Tarif berlaku sampai tarif berikutnya. Menambah atau mencoret tidak boleh mengubah hari yang sudah dibayar.
CREATE OR REPLACE FUNCTION public.upahku_tarif_sebelum() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  berikut DATE;
  p RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.dicoret := NULL;
  ELSIF OLD.dicoret IS NOT NULL THEN
    RAISE EXCEPTION 'Tarif ini sudah dicoret.' USING ERRCODE = 'P0001';
  ELSIF NEW.dicoret IS NULL THEN
    RETURN NEW;
  ELSE
    NEW.dicoret := clock_timestamp();
  END IF;
  PERFORM 1 FROM public.upahku_tukang t WHERE t.id = NEW.tukang_id FOR SHARE;
  SELECT min(r.mulai) INTO berikut FROM public.upahku_tarif r
    WHERE r.tukang_id = NEW.tukang_id AND r.dicoret IS NULL AND r.mulai > NEW.mulai;
  SELECT x.mulai, x.selesai INTO p FROM public.upahku_bayar b JOIN public.upahku_periode x ON x.id = b.periode_id
    WHERE b.tukang_id = NEW.tukang_id AND x.selesai >= NEW.mulai AND (berikut IS NULL OR x.mulai < berikut)
    ORDER BY x.selesai DESC LIMIT 1;
  IF p.mulai IS NOT NULL THEN
    RAISE EXCEPTION 'Tarif ini berlaku di periode % sampai % yang sudah dibayar. Isi tarif baru mulai % atau sesudahnya.',
      to_char(p.mulai, 'DD-MM-YYYY'), to_char(p.selesai, 'DD-MM-YYYY'), to_char(p.selesai + 1, 'DD-MM-YYYY') USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_tambahan_sebelum() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.dicoret := NULL;
    NEW.dicoret_oleh := NULL;
    NEW.keterangan := btrim(NEW.keterangan);
    IF NEW.jenis = 'lembur' AND NEW.tanggal > (now() AT TIME ZONE 'Asia/Makassar')::DATE THEN
      RAISE EXCEPTION 'Lembur tidak bisa diisi untuk tanggal yang belum tiba.' USING ERRCODE = '22023';
    END IF;
  ELSIF OLD.dicoret IS NOT NULL THEN
    RAISE EXCEPTION 'Catatan ini sudah dicoret.' USING ERRCODE = 'P0001';
  ELSIF NEW.dicoret IS NOT NULL THEN
    NEW.dicoret := clock_timestamp();
    NEW.dicoret_oleh := auth.uid();
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['upahku_borongan', 'upahku_kasbon', 'upahku_tambahan', 'upahku_periode', 'upahku_bayar'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS upahku_stempel ON public.%I', t);
    EXECUTE format('CREATE TRIGGER upahku_stempel BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.upahku_stempel()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['upahku_absen', 'upahku_tambahan'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS upahku_jaga_periode ON public.%I', t);
    EXECUTE format('CREATE TRIGGER upahku_jaga_periode BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.upahku_jaga_periode()', t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS upahku_absen_jenis ON public.upahku_absen;
CREATE TRIGGER upahku_absen_jenis BEFORE INSERT OR UPDATE ON public.upahku_absen
  FOR EACH ROW EXECUTE FUNCTION public.upahku_absen_jenis();
DROP TRIGGER IF EXISTS upahku_tambahan_sebelum ON public.upahku_tambahan;
CREATE TRIGGER upahku_tambahan_sebelum BEFORE INSERT OR UPDATE ON public.upahku_tambahan
  FOR EACH ROW EXECUTE FUNCTION public.upahku_tambahan_sebelum();

-- ---------------------------------------------------------------- Hak akses
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['upahku_borongan', 'upahku_borongan_anggota', 'upahku_borongan_riwayat', 'upahku_kasbon', 'upahku_tambahan', 'upahku_periode', 'upahku_bayar'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS upahku_penuh ON public.%I', t);
    EXECUTE format('CREATE POLICY upahku_penuh ON public.%I FOR ALL TO authenticated USING ((SELECT public.upahku_boleh())) WITH CHECK ((SELECT public.upahku_boleh()))', t);
  END LOOP;
END $$;
-- Selain tambahan, semua tabel tahap 2 hanya ditulis lewat fungsi
GRANT INSERT (id, tukang_id, proyek_id, tanggal, jenis, nominal, keterangan), UPDATE (dicoret) ON public.upahku_tambahan TO authenticated;

-- ---------------------------------------------------------------- Simpan absen
-- Sama dengan tahap 1, ditambah satu jawaban:
--   terkunci     upah tukang ini pada periode itu sudah dibayar; tidak ada yang diubah
CREATE OR REPLACE FUNCTION public.upahku_simpan_absen(p_proyek TEXT, p_tanggal DATE, p_sesi TEXT, p_baris JSONB)
RETURNS TABLE (tukang_id UUID, hasil TEXT, proyek_id TEXT, proyek_nama TEXT, status TEXT, versi BIGINT, oleh TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  b RECORD;
  ada public.upahku_absen%ROWTYPE;
  h TEXT;
  terkunci BOOLEAN;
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

    -- Pembayaran memegang kunci yang berlawanan, jadi upah tidak bisa dibayar di tengah penyimpanan ini
    PERFORM 1 FROM public.upahku_tukang t WHERE t.id = b.tukang_id FOR SHARE;
    terkunci := public.upahku_terkunci(b.tukang_id, p_tanggal);

    ada := NULL;
    SELECT a.* INTO ada FROM public.upahku_absen a
      WHERE a.tukang_id = b.tukang_id AND a.tanggal = p_tanggal AND a.sesi = p_sesi FOR UPDATE;
    IF NOT terkunci AND ada.id IS NULL AND b.status IS NOT NULL AND b.dasar IS NULL THEN
      INSERT INTO public.upahku_absen (tukang_id, tanggal, sesi, proyek_id, status)
        VALUES (b.tukang_id, p_tanggal, p_sesi, p_proyek, b.status)
        ON CONFLICT ON CONSTRAINT upahku_absen_satu_per_sesi DO NOTHING;
      -- Baris ini, atau baris owner lain yang tersimpan sesaat lebih dulu
      SELECT a.* INTO ada FROM public.upahku_absen a
        WHERE a.tukang_id = b.tukang_id AND a.tanggal = p_tanggal AND a.sesi = p_sesi FOR UPDATE;
    END IF;

    IF terkunci THEN
      h := CASE
        WHEN ada.id IS NULL AND b.status IS NULL THEN 'tersimpan'
        WHEN ada.proyek_id = p_proyek AND ada.status IS NOT DISTINCT FROM b.status THEN 'tersimpan'
        WHEN ada.proyek_id <> p_proyek AND b.status IS NULL THEN 'tersimpan'
        ELSE 'terkunci'
      END;
    ELSIF ada.id IS NULL THEN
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

-- ---------------------------------------------------------------- Kasbon
-- p_sisa_dilihat: sisa kasbon di layar. Bila sudah berubah, owner lain mungkin baru mencatat uang yang sama.
CREATE OR REPLACE FUNCTION public.upahku_catat_kasbon(p_tukang UUID, p_tanggal DATE, p_nominal BIGINT, p_keterangan TEXT, p_sisa_dilihat BIGINT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n TEXT := public.upahku_kunci_tukang(p_tukang);
  sisa BIGINT := public.upahku_sisa_kasbon(p_tukang);
  baru UUID;
BEGIN
  IF p_tanggal IS NULL OR p_tanggal > (now() AT TIME ZONE 'Asia/Makassar')::DATE THEN
    RAISE EXCEPTION 'Kasbon tidak bisa dicatat untuk tanggal yang belum tiba.' USING ERRCODE = '22023';
  END IF;
  IF p_nominal IS NULL OR p_nominal <= 0 THEN
    RAISE EXCEPTION 'Isi nominal kasbon dulu.' USING ERRCODE = '22023';
  END IF;
  IF p_sisa_dilihat IS DISTINCT FROM sisa THEN
    RAISE EXCEPTION 'Kasbon % baru saja berubah menjadi %. Periksa dulu, lalu simpan lagi.', n, public.upahku_rupiah(sisa) USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.upahku_kasbon (tukang_id, tanggal, nominal, keterangan)
    VALUES (p_tukang, p_tanggal, p_nominal, btrim(COALESCE(p_keterangan, ''))) RETURNING id INTO baru;
  RETURN baru;
END $$;

-- Hanya kasbon yang dicatat sesudah potongan terakhir tukang itu, supaya sisa tidak pernah minus
CREATE OR REPLACE FUNCTION public.upahku_atur_coret_kasbon(p_kasbon UUID, p_coret BOOLEAN, p_alasan TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t UUID;
  k public.upahku_kasbon%ROWTYPE;
BEGIN
  IF NOT public.upahku_boleh() THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT x.tukang_id INTO t FROM public.upahku_kasbon x WHERE x.id = p_kasbon;
  IF t IS NULL THEN
    RAISE EXCEPTION 'Kasbon tidak ditemukan.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.upahku_kunci_tukang(t);
  SELECT x.* INTO k FROM public.upahku_kasbon x WHERE x.id = p_kasbon;
  IF (k.dicoret IS NOT NULL) = p_coret THEN
    RETURN; -- sudah seperti yang diminta
  END IF;
  IF p_coret AND length(btrim(COALESCE(p_alasan, ''))) = 0 THEN
    RAISE EXCEPTION 'Tulis alasan mencoret kasbon ini.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.upahku_bayar b WHERE b.tukang_id = t AND b.potongan_kasbon > 0 AND b.created_at >= k.created_at) THEN
    RAISE EXCEPTION 'Kasbon ini sudah ikut dipotong dari upah. Perbaiki lewat koreksi di Bayar Upah.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.upahku_kasbon x SET
    dicoret = CASE WHEN p_coret THEN clock_timestamp() END,
    dicoret_oleh = CASE WHEN p_coret THEN auth.uid() END,
    alasan_coret = CASE WHEN p_coret THEN btrim(p_alasan) END
    WHERE x.id = p_kasbon;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_coret_kasbon(p_kasbon UUID, p_alasan TEXT) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT public.upahku_atur_coret_kasbon(p_kasbon, TRUE, p_alasan) $$;
CREATE OR REPLACE FUNCTION public.upahku_batal_coret_kasbon(p_kasbon UUID) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT public.upahku_atur_coret_kasbon(p_kasbon, FALSE, NULL) $$;

-- ---------------------------------------------------------------- Tandai dibayar
-- p_upah_dilihat dan p_kasbon_dilihat: angka di layar. Bila hitungan database berbeda, tidak ada yang dibayar.
CREATE OR REPLACE FUNCTION public.upahku_tandai_dibayar(
  p_tukang UUID, p_mulai DATE, p_selesai DATE, p_potongan BIGINT, p_upah_dilihat BIGINT, p_kasbon_dilihat BIGINT)
RETURNS TABLE (bayar_id UUID, upah_penuh BIGINT, potongan_kasbon BIGINT, isi_amplop BIGINT, baru BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  n TEXT := public.upahku_kunci_tukang(p_tukang);
  per UUID;
  penuh BIGINT;
  sisa BIGINT;
  isi JSONB;
  tanpa_tarif INT;
  catatan INT;
BEGIN
  -- Ditekan dua kali, atau owner lain lebih dulu: kembalikan pembayaran yang sudah ada
  RETURN QUERY SELECT b.id, b.upah_penuh, b.potongan_kasbon, b.isi_amplop, FALSE
    FROM public.upahku_bayar b JOIN public.upahku_periode p ON p.id = b.periode_id
    WHERE b.tukang_id = p_tukang AND p.mulai = p_mulai AND p.selesai = p_selesai;
  IF FOUND THEN
    RETURN;
  END IF;

  IF p_mulai IS NULL OR p_selesai IS DISTINCT FROM p_mulai + 13 THEN
    RAISE EXCEPTION 'Periode gajian harus 14 hari.' USING ERRCODE = '22023';
  END IF;
  IF p_selesai > (now() AT TIME ZONE 'Asia/Makassar')::DATE THEN
    RAISE EXCEPTION 'Periode ini belum selesai, jadi upahnya belum bisa dibayar.' USING ERRCODE = '22023';
  END IF;

  WITH sesi AS (
    SELECT a.proyek_id, a.jenis, a.status,
      (SELECT r.harian FROM public.upahku_tarif r
        WHERE r.tukang_id = p_tukang AND r.dicoret IS NULL AND r.mulai <= a.tanggal ORDER BY r.mulai DESC LIMIT 1) AS tarif
    FROM public.upahku_absen a WHERE a.tukang_id = p_tukang AND a.tanggal BETWEEN p_mulai AND p_selesai
  ), harian AS (
    SELECT s.proyek_id, s.tarif FROM sesi s WHERE s.status = 'hadir' AND s.jenis = 'harian'
  ), tambahan AS (
    SELECT t.proyek_id, t.jenis, t.nominal FROM public.upahku_tambahan t
    WHERE t.tukang_id = p_tukang AND t.dicoret IS NULL AND t.tanggal BETWEEN p_mulai AND p_selesai
  ), bagian AS (
    -- Satu-satunya pembulatan: total upah harian per proyek, sama dengan hitungUpah() di layar
    SELECT h.proyek_id, count(*) AS sesi, round(COALESCE(sum(h.tarif), 0) / 2.0) AS harian, 0::NUMERIC AS lembur, 0::NUMERIC AS bonus, 0::NUMERIC AS penyesuaian
      FROM harian h GROUP BY h.proyek_id
    UNION ALL
    SELECT t.proyek_id, 0, 0, COALESCE(sum(t.nominal) FILTER (WHERE t.jenis = 'lembur'), 0),
      COALESCE(sum(t.nominal) FILTER (WHERE t.jenis = 'bonus'), 0), COALESCE(sum(t.nominal) FILTER (WHERE t.jenis = 'penyesuaian'), 0)
      FROM tambahan t GROUP BY t.proyek_id
  ), proyek AS (
    SELECT g.proyek_id,
      (SELECT s.data->>'project_name' FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = g.proyek_id) AS proyek_nama,
      sum(g.sesi)::BIGINT AS sesi, sum(g.harian)::BIGINT AS harian, sum(g.lembur)::BIGINT AS lembur, sum(g.bonus)::BIGINT AS bonus,
      sum(g.penyesuaian)::BIGINT AS penyesuaian, sum(g.harian + g.lembur + g.bonus + g.penyesuaian)::BIGINT AS jumlah
    FROM bagian g GROUP BY g.proyek_id
  )
  SELECT COALESCE((SELECT sum(p.jumlah) FROM proyek p), 0)::BIGINT,
    (SELECT count(*) FROM harian h WHERE h.tarif IS NULL),
    (SELECT count(*) FROM sesi) + (SELECT count(*) FROM tambahan),
    jsonb_build_object(
      'nama', n,
      'sesi_borongan', (SELECT count(*) FROM sesi s WHERE s.jenis = 'borongan'),
      'sesi_absen', (SELECT count(*) FROM sesi s WHERE s.status = 'absen'),
      'proyek', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.proyek_id NULLS LAST) FROM proyek p), '[]'),
      'tarif', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.proyek_id, x.tarif)
        FROM (SELECT h.proyek_id, h.tarif, count(*) AS sesi FROM harian h GROUP BY 1, 2) x), '[]'))
    INTO penuh, tanpa_tarif, catatan, isi;

  IF catatan = 0 THEN
    RAISE EXCEPTION '% tidak punya catatan di periode ini.', n USING ERRCODE = 'P0001';
  END IF;
  IF tanpa_tarif > 0 THEN
    RAISE EXCEPTION 'Tarif harian % belum ada untuk % sesi.', n, tanpa_tarif USING ERRCODE = 'P0001';
  END IF;
  IF penuh < 0 THEN
    RAISE EXCEPTION 'Upah % minus %. Pindahkan sebagian koreksi ke periode berikutnya.', n, public.upahku_rupiah(-penuh) USING ERRCODE = 'P0001';
  END IF;
  sisa := public.upahku_sisa_kasbon(p_tukang);
  IF p_upah_dilihat IS DISTINCT FROM penuh OR p_kasbon_dilihat IS DISTINCT FROM sisa THEN
    RAISE EXCEPTION 'Hitungan % baru saja berubah. Periksa angka terbaru, lalu bayar lagi.', n USING ERRCODE = 'P0001';
  END IF;
  IF p_potongan IS NULL OR p_potongan < 0 OR p_potongan > LEAST(sisa, penuh) THEN
    RAISE EXCEPTION 'Potongan kasbon paling banyak %.', public.upahku_rupiah(LEAST(sisa, penuh)) USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.upahku_periode (mulai, selesai) VALUES (p_mulai, p_selesai) ON CONFLICT DO NOTHING;
  SELECT p.id INTO per FROM public.upahku_periode p WHERE p.mulai = p_mulai AND p.selesai = p_selesai;
  IF per IS NULL THEN
    RAISE EXCEPTION 'Periode ini bertumpuk dengan periode lain yang sudah dibayar.' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY INSERT INTO public.upahku_bayar AS b (periode_id, tukang_id, upah_penuh, potongan_kasbon, isi_amplop, rincian)
    VALUES (per, p_tukang, penuh, p_potongan, penuh - p_potongan, isi)
    RETURNING b.id, b.upah_penuh, b.potongan_kasbon, b.isi_amplop, TRUE;
END $$;

-- Jumlah tukang yang belum dibayar di tiap periode yang sudah selesai, untuk angka di menu.
-- p_acuan = ACUAN_PERIODE di src/lib/upahku/hitung.ts
CREATE OR REPLACE FUNCTION public.upahku_belum_dibayar(p_acuan DATE) RETURNS TABLE (mulai DATE, jumlah BIGINT)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT x.mulai, count(*) FROM (
    SELECT c.tukang_id, p_acuan + 14 * floor((c.tanggal - p_acuan) / 14.0)::INT AS mulai FROM (
      SELECT a.tukang_id, a.tanggal FROM public.upahku_absen a WHERE a.status = 'hadir'
      UNION ALL
      SELECT t.tukang_id, t.tanggal FROM public.upahku_tambahan t WHERE t.dicoret IS NULL) c
    GROUP BY 1, 2) x
  WHERE x.mulai + 13 <= (now() AT TIME ZONE 'Asia/Makassar')::DATE
    AND NOT EXISTS (SELECT 1 FROM public.upahku_bayar b JOIN public.upahku_periode p ON p.id = b.periode_id
      WHERE b.tukang_id = x.tukang_id AND p.mulai <= x.mulai + 13 AND p.selesai >= x.mulai)
  GROUP BY x.mulai ORDER BY x.mulai
$$;

-- Nama pencatat untuk layar. app_accounts sendiri tidak dibuka lebih lebar.
CREATE OR REPLACE FUNCTION public.upahku_pencatat() RETURNS TABLE (id UUID, nama TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.auth_user_id, c.full_name FROM public.app_accounts c
  WHERE public.upahku_boleh() AND c.auth_user_id IS NOT NULL AND c.role IN ('OWNER', 'ADMIN')
$$;

-- Fungsi bantu dan trigger tidak bisa dipanggil dari aplikasi
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
    WHERE s.nspname = 'public' AND p.proname IN ('upahku_terkunci', 'upahku_sisa_kasbon', 'upahku_rupiah', 'upahku_kunci_tukang', 'upahku_jaga_periode',
      'upahku_absen_jenis', 'upahku_absen_catat', 'upahku_tarif_sebelum', 'upahku_tambahan_sebelum', 'upahku_simpan_absen', 'upahku_catat_kasbon',
      'upahku_atur_coret_kasbon', 'upahku_coret_kasbon', 'upahku_batal_coret_kasbon', 'upahku_tandai_dibayar', 'upahku_belum_dibayar', 'upahku_pencatat') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.upahku_simpan_absen(TEXT, DATE, TEXT, JSONB),
  public.upahku_catat_kasbon(UUID, DATE, BIGINT, TEXT, BIGINT), public.upahku_coret_kasbon(UUID, TEXT), public.upahku_batal_coret_kasbon(UUID),
  public.upahku_tandai_dibayar(UUID, DATE, DATE, BIGINT, BIGINT, BIGINT), public.upahku_belum_dibayar(DATE), public.upahku_pencatat() TO authenticated;

COMMIT;

-- Cek hasil (hanya membaca):
-- SELECT tablename, policyname FROM pg_policies WHERE tablename LIKE 'upahku_%' ORDER BY 1;
