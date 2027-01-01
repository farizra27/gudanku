-- ============================================================================
-- GudanKu — Pertanyaan keamanan disimpan & dicocokkan di server
-- Jalankan di Supabase › SQL Editor SETELAH kode aplikasinya online. Aman diulang.
--
--  1. Jawaban disimpan sebagai hash bcrypt di tabel tersendiri. Tabel ini tidak bisa dibaca atau
--     ditulis akun mana pun (termasuk ADMIN) maupun service_role; hanya lewat fungsi di bawah.
--  2. Fungsi gk_keamanan_* hanya untuk server aplikasi (service_role), bukan browser.
--  3. Percobaan dibatasi 5 kali per 15 menit per akun, dihitung di database.
--  4. Pertanyaan dan tanda "sudah diatur" di record `users` selalu diisi dari tabel ini.
--  5. Isian lama DIHAPUS PERMANEN; semua pengguna diminta mengisi ulang.
-- ============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.gk_pertanyaan_keamanan (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pertanyaan_1 TEXT NOT NULL,
  jawaban_1    TEXT NOT NULL,
  pertanyaan_2 TEXT NOT NULL,
  jawaban_2    TEXT NOT NULL,
  diubah       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gk_percobaan_keamanan (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mulai        TIMESTAMPTZ NOT NULL,
  jumlah       INT NOT NULL
);

ALTER TABLE public.gk_pertanyaan_keamanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gk_percobaan_keamanan ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gk_pertanyaan_keamanan, public.gk_percobaan_keamanan FROM PUBLIC, anon, authenticated, service_role;

-- Catat satu percobaan SEBELUM diperiksa (satu perintah, jadi percobaan serentak tetap terhitung).
-- Hasil: sisa percobaan sesudah ini; -1 bila jatah sudah habis. tunggu = detik sampai boleh lagi.
CREATE OR REPLACE FUNCTION public.gk_keamanan_coba(p_uid UUID) RETURNS TABLE (sisa INT, tunggu INT)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.gk_percobaan_keamanan AS c (auth_user_id, mulai, jumlah)
  VALUES (p_uid, now(), 1)
  ON CONFLICT (auth_user_id) DO UPDATE SET
    jumlah = CASE WHEN c.mulai <= now() - interval '15 minutes' THEN 1 ELSE LEAST(c.jumlah + 1, 6) END,
    mulai  = CASE WHEN c.mulai <= now() - interval '15 minutes' THEN now() ELSE c.mulai END
  RETURNING 5 - c.jumlah, GREATEST(1, ceil(extract(epoch FROM c.mulai + interval '15 minutes' - now())))::INT
$$;

-- Verifikasi berhasil: hitungan dimulai dari nol lagi.
CREATE OR REPLACE FUNCTION public.gk_keamanan_lolos(p_uid UUID) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.gk_percobaan_keamanan WHERE auth_user_id = p_uid
$$;

-- 'tidak_perlu' (belum diatur / dimatikan Owner), 'kurang' (tidak menjawab), 'benar', atau 'salah'.
CREATE OR REPLACE FUNCTION public.gk_keamanan_cocok(p_uid UUID, p_nomor INT, p_jawaban TEXT) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  h TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sync_records
    WHERE table_name = 'app_settings' AND row_id = 'enable_security_questions' AND NOT deleted AND data->>'value' = 'false'
  ) THEN
    RETURN 'tidak_perlu';
  END IF;
  SELECT CASE p_nomor WHEN 1 THEN k.jawaban_1 WHEN 2 THEN k.jawaban_2 END INTO h
  FROM public.gk_pertanyaan_keamanan k WHERE k.auth_user_id = p_uid;
  IF NOT FOUND THEN RETURN 'tidak_perlu'; END IF;
  IF h IS NULL OR COALESCE(p_jawaban, '') = '' THEN RETURN 'kurang'; END IF;
  RETURN CASE WHEN extensions.crypt(encode(extensions.digest(p_jawaban, 'sha256'), 'hex'), h) = h THEN 'benar' ELSE 'salah' END;
END $$;

CREATE OR REPLACE FUNCTION public.gk_keamanan_sudah_diatur(p_uid UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.gk_pertanyaan_keamanan WHERE auth_user_id = p_uid)
$$;

-- p_ganti = FALSE: hanya boleh mengisi untuk pertama kali (FALSE dikembalikan bila ternyata sudah ada).
CREATE OR REPLACE FUNCTION public.gk_keamanan_simpan(p_uid UUID, p_t1 TEXT, p_j1 TEXT, p_t2 TEXT, p_j2 TEXT, p_ganti BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  h1 TEXT;
  h2 TEXT;
BEGIN
  IF COALESCE(p_t1, '') = '' OR COALESCE(p_t2, '') = '' OR COALESCE(p_j1, '') = '' OR COALESCE(p_j2, '') = '' THEN
    RAISE EXCEPTION 'Pertanyaan dan jawaban wajib diisi.';
  END IF;
  -- sha256 dulu karena bcrypt hanya membaca 72 byte pertama
  h1 := extensions.crypt(encode(extensions.digest(p_j1, 'sha256'), 'hex'), extensions.gen_salt('bf', 10));
  h2 := extensions.crypt(encode(extensions.digest(p_j2, 'sha256'), 'hex'), extensions.gen_salt('bf', 10));
  INSERT INTO public.gk_pertanyaan_keamanan AS k (auth_user_id, pertanyaan_1, jawaban_1, pertanyaan_2, jawaban_2)
  VALUES (p_uid, p_t1, h1, p_t2, h2)
  ON CONFLICT (auth_user_id) DO UPDATE SET
    pertanyaan_1 = EXCLUDED.pertanyaan_1, jawaban_1 = EXCLUDED.jawaban_1,
    pertanyaan_2 = EXCLUDED.pertanyaan_2, jawaban_2 = EXCLUDED.jawaban_2, diubah = now()
  WHERE p_ganti;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  -- Trigger sync_records mengisi pertanyaan & tanda "sudah diatur" untuk semua perangkat
  UPDATE public.sync_records s SET data = s.data FROM public.app_accounts a
  WHERE a.auth_user_id = p_uid AND s.table_name = 'users' AND s.row_id = a.app_user_id;
  RETURN TRUE;
END $$;

CREATE OR REPLACE FUNCTION public.gk_keamanan_hapus(p_uid UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.gk_pertanyaan_keamanan WHERE auth_user_id = p_uid;
  UPDATE public.sync_records s SET data = s.data FROM public.app_accounts a
  WHERE a.auth_user_id = p_uid AND s.table_name = 'users' AND s.row_id = a.app_user_id;
END $$;

REVOKE ALL ON FUNCTION
  public.gk_keamanan_coba(UUID), public.gk_keamanan_lolos(UUID), public.gk_keamanan_cocok(UUID, INT, TEXT),
  public.gk_keamanan_sudah_diatur(UUID), public.gk_keamanan_simpan(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN),
  public.gk_keamanan_hapus(UUID)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.gk_keamanan_coba(UUID), public.gk_keamanan_lolos(UUID), public.gk_keamanan_cocok(UUID, INT, TEXT),
  public.gk_keamanan_sudah_diatur(UUID), public.gk_keamanan_simpan(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN),
  public.gk_keamanan_hapus(UUID)
TO service_role;

-- SECURITY DEFINER supaya trigger bisa membaca tabel yang tertutup. auth.uid() tetap pengirim aslinya.
CREATE OR REPLACE FUNCTION public.gk_sync_records_before_write() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  t1 TEXT;
  t2 TEXT;
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := auth.uid();
  IF NEW.table_name = 'users' THEN
    NEW.data := NEW.data - 'password' - 'password_display' - 'security_answer_1' - 'security_answer_2';
    IF NOT NEW.deleted THEN
      SELECT k.pertanyaan_1, k.pertanyaan_2 INTO t1, t2
      FROM public.gk_pertanyaan_keamanan k JOIN public.app_accounts a ON a.auth_user_id = k.auth_user_id
      WHERE a.app_user_id = NEW.row_id;
      NEW.data := NEW.data || jsonb_build_object(
        'security_question_1', t1, 'security_question_2', t2, 'has_set_security_questions', t1 IS NOT NULL);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.gk_sync_records_before_write() FROM PUBLIC, anon, authenticated;

-- Hapus isian lama lewat trigger di atas; updated_at baru membuat semua perangkat mengambil versi terbaru.
UPDATE public.sync_records SET data = data
WHERE table_name = 'users' AND data ?| ARRAY['security_answer_1', 'security_answer_2'];

COMMIT;

-- Data API langsung mengenal fungsi baru
NOTIFY pgrst, 'reload schema';

-- Cek hasil (harus 0):
-- SELECT count(*) FROM public.sync_records WHERE data ?| ARRAY['security_answer_1', 'security_answer_2'];
