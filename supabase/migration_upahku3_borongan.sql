-- ============================================================================
-- UpahKu — 25 Des 2026, tahap 2: semua tulisan ke borongan
-- Jalankan di Supabase › SQL Editor SETELAH migration_upahku2.sql. Butuh izin Fariz untuk production.
-- Aman diulang. Hanya menambah fungsi dan trigger upahku_*; aplikasi lain tidak berubah.
--
--  1. Berjalan -> Selesai -> Dibayar, atau Batal. Selesai bisa dikembalikan ke Berjalan. Dibayar dan Batal terkunci.
--  2. Nilai boleh diubah sebelum dibayar, dengan alasan, dan setiap perubahan tercatat di upahku_borongan_riwayat.
--  3. Satu tukang hanya di satu borongan berjalan (usulan, menunggu jawaban Fariz).
--  4. Batal: sesi di periode yang belum dibayar kembali harian. Di periode yang sudah dibayar sesinya terkunci,
--     jadi upah hariannya masuk sebagai penyesuaian pada periode berikutnya.
--  5. Urutan kunci: baris borongan (NO KEY UPDATE, supaya tidak menahan simpan absen), lalu baris tukang urut id.
-- ============================================================================
BEGIN;

-- ---------------------------------------------------------------- Kunci status akhir
CREATE OR REPLACE FUNCTION public.upahku_jaga_borongan() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st TEXT;
BEGIN
  IF TG_TABLE_NAME = 'upahku_borongan' THEN
    st := OLD.status;
  ELSE
    SELECT b.status INTO st FROM public.upahku_borongan b
      WHERE b.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.borongan_id ELSE OLD.borongan_id END;
  END IF;
  IF st IN ('dibayar', 'batal') THEN
    RAISE EXCEPTION 'Borongan ini sudah % dan terkunci.', CASE st WHEN 'batal' THEN 'dibatalkan' ELSE 'dibayar' END USING ERRCODE = 'P0001';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS upahku_jaga_borongan ON public.upahku_borongan;
CREATE TRIGGER upahku_jaga_borongan BEFORE UPDATE OR DELETE ON public.upahku_borongan
  FOR EACH ROW EXECUTE FUNCTION public.upahku_jaga_borongan();
DROP TRIGGER IF EXISTS upahku_jaga_borongan ON public.upahku_borongan_anggota;
CREATE TRIGGER upahku_jaga_borongan BEFORE INSERT OR UPDATE OR DELETE ON public.upahku_borongan_anggota
  FOR EACH ROW EXECUTE FUNCTION public.upahku_jaga_borongan();

-- ---------------------------------------------------------------- Bantu
/* Kunci satu borongan beserta semua tukang yang tersangkut, lalu kembalikan barisnya. p_tambahan = calon anggota baru. */
CREATE OR REPLACE FUNCTION public.upahku_kunci_borongan(p_id UUID, p_tambahan UUID[] DEFAULT '{}') RETURNS public.upahku_borongan
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE;
BEGIN
  IF NOT public.upahku_boleh() THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT x.* INTO b FROM public.upahku_borongan x WHERE x.id = p_id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.upahku_tukang t
    WHERE t.id = ANY (p_tambahan)
      OR t.id IN (SELECT a.tukang_id FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id)
      OR t.id IN (SELECT s.tukang_id FROM public.upahku_absen s WHERE s.borongan_id = p_id)
    ORDER BY t.id FOR UPDATE;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public.upahku_cek_satu_borongan(p_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x RECORD;
BEGIN
  SELECT t.nama AS tukang, b.nama AS borongan INTO x
    FROM public.upahku_borongan_anggota a
    JOIN public.upahku_borongan_anggota l ON l.tukang_id = a.tukang_id AND l.borongan_id <> a.borongan_id
    JOIN public.upahku_borongan b ON b.id = l.borongan_id AND b.status = 'berjalan'
    JOIN public.upahku_tukang t ON t.id = a.tukang_id
    WHERE a.borongan_id = p_id ORDER BY t.nama LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION '% masih mengerjakan %.', x.tukang, x.borongan USING ERRCODE = 'P0001';
  END IF;
END $$;

/*
 * Samakan tanda sesi dengan isi borongan sekarang, hanya untuk yang BARU masuk cakupan, supaya tanda yang sudah
 * diubah owner per sesi tidak tertimpa. Cakupan lama: p_anggota, p_mulai, p_sampai (NULL = tanpa batas).
 * Sesi yang keluar dari cakupan kembali harian.
 */
CREATE OR REPLACE FUNCTION public.upahku_tandai_sesi(p_id UUID, p_anggota UUID[], p_mulai DATE, p_sampai DATE) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE;
  luar RECORD;
BEGIN
  SELECT x.* INTO b FROM public.upahku_borongan x WHERE x.id = p_id;
  FOR luar IN
    SELECT s.id, s.tukang_id, s.tanggal FROM public.upahku_absen s
    WHERE s.borongan_id = p_id AND (s.proyek_id <> b.proyek_id OR s.tanggal < b.tgl_mulai OR s.tanggal > COALESCE(b.tgl_selesai, 'infinity')
      OR NOT EXISTS (SELECT 1 FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id AND a.tukang_id = s.tukang_id))
  LOOP
    IF public.upahku_terkunci(luar.tukang_id, luar.tanggal) THEN
      RAISE EXCEPTION 'Sesi borongan % tanggal % sudah masuk periode yang dibayar, jadi harus tetap di borongan ini.',
        (SELECT t.nama FROM public.upahku_tukang t WHERE t.id = luar.tukang_id), to_char(luar.tanggal, 'DD-MM-YYYY') USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.upahku_absen s SET jenis = 'harian', borongan_id = NULL WHERE s.id = luar.id;
  END LOOP;
  UPDATE public.upahku_absen s SET jenis = 'borongan', borongan_id = p_id
    FROM public.upahku_borongan_anggota a
    WHERE a.borongan_id = p_id AND s.tukang_id = a.tukang_id AND s.proyek_id = b.proyek_id AND s.status = 'hadir' AND s.jenis = 'harian'
      AND s.tanggal BETWEEN b.tgl_mulai AND COALESCE(b.tgl_selesai, 'infinity')
      AND NOT (s.tukang_id = ANY (p_anggota) AND s.tanggal BETWEEN p_mulai AND COALESCE(p_sampai, 'infinity'))
      AND NOT public.upahku_terkunci(s.tukang_id, s.tanggal);
END $$;

-- ---------------------------------------------------------------- Buat dan ubah
-- p_id dibuat di layar, jadi kiriman ulang setelah sinyal hilang tidak membuat borongan kedua.
-- p_nilai_dilihat NULL = borongan baru; selain itu nilai yang dilihat di layar sebelum diubah.
-- p_tim: kepala tim yang pertama.
CREATE OR REPLACE FUNCTION public.upahku_simpan_borongan(
  p_id UUID, p_nama TEXT, p_proyek TEXT, p_nilai BIGINT, p_mulai DATE, p_tim UUID[], p_nilai_dilihat BIGINT DEFAULT NULL, p_alasan TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tim UUID[] := COALESCE(p_tim, '{}');
  b public.upahku_borongan%ROWTYPE;
  tim_lama UUID[];
  ubahan TEXT[] := '{}';
  v_nama TEXT := btrim(COALESCE(p_nama, ''));
  v_alasan TEXT := NULLIF(btrim(COALESCE(p_alasan, '')), '');
BEGIN
  b := public.upahku_kunci_borongan(p_id, tim);
  IF p_id IS NULL OR v_nama = '' OR length(v_nama) > 120 THEN
    RAISE EXCEPTION 'Isi nama pekerjaan dulu, paling panjang 120 huruf.' USING ERRCODE = '22023';
  END IF;
  IF p_nilai IS NULL OR p_nilai <= 0 OR p_nilai > 100000000000 THEN
    RAISE EXCEPTION 'Isi nilai borongan dulu.' USING ERRCODE = '22023';
  END IF;
  IF p_mulai IS NULL THEN
    RAISE EXCEPTION 'Isi tanggal mulai dulu.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(tim) = 0 OR (SELECT count(*) FROM public.upahku_tukang t WHERE t.id = ANY (tim)) <> cardinality(tim) THEN
    RAISE EXCEPTION 'Pilih kepala tim dan anggotanya dulu.' USING ERRCODE = '22023';
  END IF;
  IF p_proyek IS DISTINCT FROM b.proyek_id
    AND NOT EXISTS (SELECT 1 FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = p_proyek AND NOT s.deleted) THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau sudah dihapus.' USING ERRCODE = '22023';
  END IF;

  IF p_nilai_dilihat IS NULL THEN
    IF b.id IS NOT NULL THEN
      RETURN b.id; -- kiriman ulang
    END IF;
    INSERT INTO public.upahku_borongan (id, proyek_id, nama, nilai, kepala_id, tgl_mulai)
      VALUES (p_id, p_proyek, v_nama, p_nilai, tim[1], p_mulai) ON CONFLICT (id) DO NOTHING;
    IF NOT FOUND THEN
      RETURN p_id;
    END IF;
    INSERT INTO public.upahku_borongan_anggota (borongan_id, tukang_id) SELECT p_id, unnest(tim);
    INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian, nilai_baru) VALUES (p_id, 'dibuat', p_nilai);
    PERFORM public.upahku_cek_satu_borongan(p_id);
    PERFORM public.upahku_tandai_sesi(p_id, '{}', p_mulai, NULL);
    RETURN p_id;
  END IF;

  IF b.id IS NULL THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  END IF;
  IF b.nilai <> p_nilai_dilihat THEN
    RAISE EXCEPTION 'Nilai borongan ini baru saja berubah menjadi %. Periksa dulu, lalu simpan lagi.', public.upahku_rupiah(b.nilai) USING ERRCODE = 'P0001';
  END IF;
  IF b.nilai <> p_nilai AND v_alasan IS NULL THEN
    RAISE EXCEPTION 'Tulis alasan nilai berubah.' USING ERRCODE = '22023';
  END IF;
  IF b.tgl_selesai < p_mulai THEN
    RAISE EXCEPTION 'Tanggal mulai tidak boleh sesudah tanggal selesai.' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(a.tukang_id) INTO tim_lama FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id;
  ubahan := array_remove(ARRAY[
    CASE WHEN b.nama <> v_nama THEN 'nama' END,
    CASE WHEN b.proyek_id <> p_proyek THEN 'proyek' END,
    CASE WHEN b.tgl_mulai <> p_mulai THEN 'tanggal mulai' END,
    CASE WHEN b.kepala_id <> tim[1] OR NOT (tim_lama @> tim AND tim @> tim_lama) THEN 'tim' END], NULL);

  UPDATE public.upahku_borongan x SET nama = v_nama, proyek_id = p_proyek, nilai = p_nilai, tgl_mulai = p_mulai, kepala_id = tim[1] WHERE x.id = p_id;
  DELETE FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id AND a.tukang_id <> ALL (tim);
  INSERT INTO public.upahku_borongan_anggota (borongan_id, tukang_id) SELECT p_id, unnest(tim) ON CONFLICT DO NOTHING;
  IF b.nilai <> p_nilai THEN
    INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian, nilai_lama, nilai_baru, alasan) VALUES (p_id, 'nilai', b.nilai, p_nilai, v_alasan);
  END IF;
  IF cardinality(ubahan) > 0 THEN
    INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian, alasan) VALUES (p_id, 'diubah', array_to_string(ubahan, ', '));
  END IF;
  IF b.status = 'berjalan' THEN
    PERFORM public.upahku_cek_satu_borongan(p_id);
  END IF;
  PERFORM public.upahku_tandai_sesi(p_id, CASE WHEN b.proyek_id = p_proyek THEN tim_lama ELSE '{}' END, b.tgl_mulai, b.tgl_selesai);
  RETURN p_id;
END $$;

-- ---------------------------------------------------------------- Selesai, buka lagi, bayar, batal
CREATE OR REPLACE FUNCTION public.upahku_selesai_borongan(p_id UUID, p_tanggal DATE) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE := public.upahku_kunci_borongan(p_id);
BEGIN
  IF b.id IS NULL THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  ELSIF b.status = 'selesai' THEN
    RETURN; -- owner lain lebih dulu, atau kiriman ulang
  ELSIF p_tanggal IS NULL OR p_tanggal < b.tgl_mulai OR p_tanggal > (now() AT TIME ZONE 'Asia/Makassar')::DATE THEN
    RAISE EXCEPTION 'Tanggal selesai harus dari % sampai hari ini.', to_char(b.tgl_mulai, 'DD-MM-YYYY') USING ERRCODE = '22023';
  END IF;
  UPDATE public.upahku_borongan x SET status = 'selesai', tgl_selesai = p_tanggal WHERE x.id = p_id;
  PERFORM public.upahku_tandai_sesi(p_id, (SELECT array_agg(a.tukang_id) FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id), b.tgl_mulai, NULL);
  INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian) VALUES (p_id, 'selesai');
END $$;

CREATE OR REPLACE FUNCTION public.upahku_buka_borongan(p_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE := public.upahku_kunci_borongan(p_id);
BEGIN
  IF b.id IS NULL THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  ELSIF b.status = 'berjalan' THEN
    RETURN;
  END IF;
  UPDATE public.upahku_borongan x SET status = 'berjalan', tgl_selesai = NULL WHERE x.id = p_id;
  PERFORM public.upahku_cek_satu_borongan(p_id);
  -- Hadir sesudah tanggal selesai yang lama ikut menjadi borongan lagi
  PERFORM public.upahku_tandai_sesi(p_id, (SELECT array_agg(a.tukang_id) FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id), b.tgl_mulai, b.tgl_selesai);
  INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian) VALUES (p_id, 'dibuka');
END $$;

-- baru = FALSE: sudah dibayar lebih dulu, tidak ada pembayaran kedua
CREATE OR REPLACE FUNCTION public.upahku_bayar_borongan(p_id UUID, p_nilai_dilihat BIGINT) RETURNS TABLE (nilai BIGINT, baru BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  b public.upahku_borongan%ROWTYPE := public.upahku_kunci_borongan(p_id);
BEGIN
  IF b.id IS NULL THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  ELSIF b.status = 'dibayar' THEN
    RETURN QUERY SELECT b.nilai, FALSE;
    RETURN;
  ELSIF b.status <> 'selesai' THEN
    RAISE EXCEPTION 'Borongan ini belum ditandai selesai, jadi belum bisa dibayar.' USING ERRCODE = 'P0001';
  ELSIF p_nilai_dilihat IS DISTINCT FROM b.nilai THEN
    RAISE EXCEPTION 'Nilai borongan ini baru saja berubah menjadi %. Periksa dulu, lalu bayar lagi.', public.upahku_rupiah(b.nilai) USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.upahku_borongan x SET status = 'dibayar', dibayar_pada = clock_timestamp(),
    proyek_nama = (SELECT s.data->>'project_name' FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = x.proyek_id)
    WHERE x.id = p_id;
  INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian, nilai_baru) VALUES (p_id, 'dibayar', b.nilai);
  RETURN QUERY SELECT b.nilai, TRUE;
END $$;

-- Mengembalikan jumlah tukang yang mendapat penyesuaian di periode berikutnya
CREATE OR REPLACE FUNCTION public.upahku_batal_borongan(p_id UUID, p_alasan TEXT) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE := public.upahku_kunci_borongan(p_id);
  v_alasan TEXT := NULLIF(btrim(COALESCE(p_alasan, '')), '');
  t RECORD;
  n INT := 0;
BEGIN
  IF b.id IS NULL THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  ELSIF b.status = 'batal' THEN
    RETURN 0;
  ELSIF b.status = 'dibayar' THEN
    RAISE EXCEPTION 'Borongan ini sudah dibayar dan terkunci.' USING ERRCODE = 'P0001';
  ELSIF v_alasan IS NULL THEN
    RAISE EXCEPTION 'Tulis alasan membatalkan borongan ini.' USING ERRCODE = '22023';
  END IF;

  FOR t IN
    SELECT s.tukang_id, (SELECT w.nama FROM public.upahku_tukang w WHERE w.id = s.tukang_id) AS nama, s.proyek_id,
      count(*) AS sesi, count(*) FILTER (WHERE r.harian IS NULL) AS tanpa, round(sum(r.harian) / 2.0)::BIGINT AS nominal
    FROM public.upahku_absen s
    -- Tarif pada tanggal itu. Orang luar yang tarifnya baru diisi kemudian memakai tarif pertamanya.
    LEFT JOIN LATERAL (SELECT f.harian FROM public.upahku_tarif f WHERE f.tukang_id = s.tukang_id AND f.dicoret IS NULL
      ORDER BY (f.mulai <= s.tanggal) DESC, CASE WHEN f.mulai <= s.tanggal THEN s.tanggal - f.mulai ELSE f.mulai - s.tanggal END LIMIT 1) r ON TRUE
    WHERE s.borongan_id = p_id AND public.upahku_terkunci(s.tukang_id, s.tanggal)
    GROUP BY s.tukang_id, s.proyek_id ORDER BY s.tukang_id
  LOOP
    IF t.tanpa > 0 THEN
      RAISE EXCEPTION 'Isi tarif harian % dulu. % sesinya di periode yang sudah dibayar akan dihitung harian.', t.nama, t.sesi USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.upahku_tambahan (tukang_id, proyek_id, tanggal, jenis, nominal, keterangan, borongan_id)
      SELECT t.tukang_id, t.proyek_id, max(p.selesai) + 1, 'penyesuaian', t.nominal,
        left(format('%s sesi harian, borongan %s batal', t.sesi, b.nama), 200), p_id
      FROM public.upahku_bayar y JOIN public.upahku_periode p ON p.id = y.periode_id WHERE y.tukang_id = t.tukang_id;
    n := n + 1;
  END LOOP;

  UPDATE public.upahku_absen s SET jenis = 'harian', borongan_id = NULL
    WHERE s.borongan_id = p_id AND NOT public.upahku_terkunci(s.tukang_id, s.tanggal);
  UPDATE public.upahku_borongan x SET status = 'batal', dibatalkan_pada = clock_timestamp(), alasan_batal = v_alasan WHERE x.id = p_id;
  INSERT INTO public.upahku_borongan_riwayat (borongan_id, kejadian, alasan) VALUES (p_id, 'batal', v_alasan);
  RETURN n;
END $$;

-- ---------------------------------------------------------------- Ubah tanda satu sesi
CREATE OR REPLACE FUNCTION public.upahku_ubah_jenis_sesi(p_id UUID, p_tukang UUID, p_tanggal DATE, p_sesi TEXT, p_jenis TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.upahku_borongan%ROWTYPE := public.upahku_kunci_borongan(p_id);
BEGIN
  IF b.id IS NULL OR p_jenis IS NULL OR p_jenis NOT IN ('harian', 'borongan') THEN
    RAISE EXCEPTION 'Borongan tidak ditemukan.' USING ERRCODE = '22023';
  ELSIF b.status IN ('dibayar', 'batal') THEN
    RAISE EXCEPTION 'Borongan ini sudah % dan terkunci.', CASE b.status WHEN 'batal' THEN 'dibatalkan' ELSE 'dibayar' END USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.upahku_absen s SET jenis = p_jenis, borongan_id = CASE WHEN p_jenis = 'borongan' THEN p_id END
    WHERE s.tukang_id = p_tukang AND s.tanggal = p_tanggal AND s.sesi = p_sesi AND s.status = 'hadir' AND s.proyek_id = b.proyek_id
      AND s.tanggal BETWEEN b.tgl_mulai AND COALESCE(b.tgl_selesai, 'infinity') AND (s.borongan_id IS NULL OR s.borongan_id = p_id)
      AND EXISTS (SELECT 1 FROM public.upahku_borongan_anggota a WHERE a.borongan_id = p_id AND a.tukang_id = p_tukang);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi ini baru saja berubah. Periksa absennya dulu.' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- ---------------------------------------------------------------- Hak akses
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
    WHERE s.nspname = 'public' AND p.proname IN ('upahku_jaga_borongan', 'upahku_kunci_borongan', 'upahku_cek_satu_borongan', 'upahku_tandai_sesi',
      'upahku_simpan_borongan', 'upahku_selesai_borongan', 'upahku_buka_borongan', 'upahku_bayar_borongan', 'upahku_batal_borongan', 'upahku_ubah_jenis_sesi') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.upahku_simpan_borongan(UUID, TEXT, TEXT, BIGINT, DATE, UUID[], BIGINT, TEXT), public.upahku_selesai_borongan(UUID, DATE),
  public.upahku_buka_borongan(UUID), public.upahku_bayar_borongan(UUID, BIGINT), public.upahku_batal_borongan(UUID, TEXT),
  public.upahku_ubah_jenis_sesi(UUID, UUID, DATE, TEXT, TEXT) TO authenticated;

COMMIT;
