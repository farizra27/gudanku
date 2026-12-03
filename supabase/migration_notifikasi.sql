-- ============================================================================
-- GudanKu — Update 3 Des 2026: Notifikasi top bar (tanda "sudah dibaca" per akun)
-- Jalankan di Supabase › SQL Editor SETELAH migrasi sebelumnya.
-- Aman dijalankan berulang. Tidak ada DROP TABLE; data lama tidak berubah.
--
--  1. Kolom app_accounts.notif_read_at (TIMESTAMPTZ, boleh kosong).
--  2. Fungsi gk_set_my_notif_read_at(TIMESTAMPTZ): akun yang login menyimpan waktu notifikasi
--     terakhir yang sudah dibaca (hanya baris milik sendiri; nilai tidak pernah mundur).
--
-- Catatan: isi notifikasi diambil dari data yang sudah ada di sync_records (tanpa tabel baru).
-- Master Area tersimpan di room_masters / project_rooms (kolom JSON kind) — tidak perlu SQL.
-- Bila migrasi ini belum dijalankan, aplikasi tetap jalan: tanda baca hanya tersimpan di HP itu.
-- ============================================================================

DO $notif$
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'Tabel app_accounts belum ada — lewati (jalankan migration_online1.sql dulu).';
    RETURN;
  END IF;

  ALTER TABLE public.app_accounts ADD COLUMN IF NOT EXISTS notif_read_at TIMESTAMPTZ;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_set_my_notif_read_at(p_read_at TIMESTAMPTZ) RETURNS TIMESTAMPTZ
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE
      v TIMESTAMPTZ := LEAST(COALESCE(p_read_at, now()), now() + interval '1 day');
    BEGIN
      IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Harus login untuk menyimpan status notifikasi.' USING ERRCODE = '42501';
      END IF;
      UPDATE public.app_accounts
        SET notif_read_at = GREATEST(COALESCE(notif_read_at, v), v), updated_at = now()
        WHERE auth_user_id = auth.uid() AND is_active;
      RETURN v;
    END;
    $body$;
  $fn$;

  REVOKE ALL ON FUNCTION public.gk_set_my_notif_read_at(TIMESTAMPTZ) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.gk_set_my_notif_read_at(TIMESTAMPTZ) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_notif_read_at(TIMESTAMPTZ) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_notif_read_at(TIMESTAMPTZ) TO service_role;
  END IF;
END;
$notif$;

NOTIFY pgrst, 'reload schema';
