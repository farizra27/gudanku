-- ============================================================================
-- GudanKu — Update 3 Des 2026: role ADMIN
-- Jalankan di Supabase › SQL Editor (Primary Database) SETELAH migrasi sebelumnya.
-- Aman dijalankan berulang. Tidak ada DROP TABLE; data lama tidak dihapus.
--
--  1. app_accounts.role boleh berisi 'ADMIN' (constraint CHECK lama diganti).
--  2. RLS gk_can_write: ADMIN = akses tulis penuh (sama seperti OWNER).
--     Definisi fungsi yang sedang aktif dibaca lalu hanya baris OWNER yang diperluas,
--     sehingga aturan dari migrasi Notulen 6 / 8 / 8.1 tetap utuh.
--  3. Akun dani@gudanku.id menjadi ADMIN (app_accounts + record users di sync_records
--     agar semua HP ikut menampilkan role baru).
-- ============================================================================

DO $$
DECLARE
  c RECORD;
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'Tabel app_accounts belum ada — lewati (jalankan migration_online1.sql dulu).';
    RETURN;
  END IF;
  -- Hapus constraint CHECK role yang lama (nama bisa berbeda), lalu pasang yang baru.
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.app_accounts'::regclass
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.app_accounts DROP CONSTRAINT %I', c.conname);
  END LOOP;
  ALTER TABLE public.app_accounts
    ADD CONSTRAINT app_accounts_role_check CHECK (role IN ('ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR'));
END $$;

DO $$
DECLARE
  def TEXT;
BEGIN
  IF to_regprocedure('public.gk_can_write(text, text, jsonb, boolean)') IS NULL THEN
    RAISE NOTICE 'Fungsi gk_can_write belum ada — lewati.';
    RETURN;
  END IF;
  SELECT pg_get_functiondef('public.gk_can_write(text, text, jsonb, boolean)'::regprocedure) INTO def;
  IF position('''ADMIN''' IN def) > 0 THEN
    RAISE NOTICE 'gk_can_write sudah mengenal ADMIN — lewati.';
    RETURN;
  END IF;
  IF position('gk_my_role() = ''OWNER'' THEN TRUE' IN def) = 0 THEN
    RAISE EXCEPTION 'Pola OWNER di gk_can_write tidak ditemukan — hubungi pengembang, tidak ada yang diubah.';
  END IF;
  def := replace(def, 'gk_my_role() = ''OWNER'' THEN TRUE', 'gk_my_role() IN (''OWNER'', ''ADMIN'') THEN TRUE');
  EXECUTE def;
END $$;

DO $$
DECLARE
  uid TEXT;
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.app_accounts
     SET role = 'ADMIN', updated_at = now()
   WHERE lower(email) = 'dani@gudanku.id'
  RETURNING app_user_id INTO uid;
  IF uid IS NULL THEN
    RAISE NOTICE 'Akun dani@gudanku.id tidak ditemukan — role tidak diubah.';
    RETURN;
  END IF;
  IF to_regclass('public.sync_records') IS NOT NULL THEN
    UPDATE public.sync_records
       SET data = jsonb_set(data, '{role}', '"ADMIN"')
     WHERE table_name = 'users' AND row_id = uid;
  END IF;
  RAISE NOTICE 'dani@gudanku.id (%) sekarang ADMIN.', uid;
END $$;

-- Cek hasil:
-- SELECT email, role, is_active FROM public.app_accounts ORDER BY role, email;
