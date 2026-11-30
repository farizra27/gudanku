-- ============================================================================
-- GudanKu — Migrasi NOTULEN 7: Preferensi Ukuran Font Per-User (font_scale)
-- ----------------------------------------------------------------------------
-- * Non-destruktif & aman dijalankan ulang: hanya ADD COLUMN IF NOT EXISTS,
--   CREATE OR REPLACE FUNCTION, dan GRANT. TIDAK ADA DROP TABLE.
-- * Jalankan di Supabase Dashboard → SQL Editor (sumber: Primary Database),
--   SETELAH migration_online1.sql → migration_online1_grants.sql → migration_notulen6.sql.
-- * Nilai yang didukung: 'SMALL' (83,3% / teks isi 10px), 'NORMAL' (91,7% / teks isi 11px, bawaan),
--   'LARGE' (115%), 'XLARGE' (130%).
--
-- Pemetaan ke model online:
--   Users.font_scale         → kolom tabel relasional users (schema.sql) bila ada.
--                              Di mode online, record users dari Dexie tersimpan di
--                              sync_records (data JSONB) sehingga field font_scale ikut
--                              tersinkron ke semua HP tanpa perubahan kolom.
--   app_accounts.font_scale  → salinan per akun login, dibaca saat login di HP baru agar
--                              ukuran font langsung benar sebelum sinkron pertama selesai.
--                              Browser hanya bisa mengubah baris miliknya sendiri lewat
--                              fungsi gk_set_my_font_scale() (app_accounts tetap read-only).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. Kolom font_scale (users relasional + app_accounts)
-- ---------------------------------------------------------------------------
DO $n7$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'app_accounts'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS font_scale VARCHAR(20) NOT NULL DEFAULT %L',
        t, 'NORMAL'
      );
      -- CHECK 4 nilai. Bila versi awal (3 nilai, tanpa SMALL) sudah terpasang, constraint
      -- diganti (hanya constraint, bukan tabel; data tidak tersentuh).
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = t || '_font_scale_check' AND conrelid = ('public.' || t)::regclass
          AND pg_get_constraintdef(oid) NOT LIKE '%SMALL%'
      ) THEN
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, t || '_font_scale_check');
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = t || '_font_scale_check' AND conrelid = ('public.' || t)::regclass
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (font_scale IN (%L, %L, %L, %L))',
          t, t || '_font_scale_check', 'SMALL', 'NORMAL', 'LARGE', 'XLARGE'
        );
      END IF;
    ELSE
      RAISE NOTICE 'Tabel public.% belum ada: kolom font_scale dilewati.', t;
    END IF;
  END LOOP;
END;
$n7$;

-- ---------------------------------------------------------------------------
-- B. Fungsi: user yang login menyimpan ukuran font akunnya sendiri
--    (SECURITY DEFINER karena app_accounts tidak punya policy tulis untuk browser)
-- ---------------------------------------------------------------------------
DO $n7fn$
BEGIN
  IF to_regclass('public.app_accounts') IS NULL THEN
    RAISE NOTICE 'app_accounts belum ada: fungsi gk_set_my_font_scale dilewati (jalankan migration_online1.sql dulu bila memakai mode online).';
    RETURN;
  END IF;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.gk_set_my_font_scale(p_scale TEXT) RETURNS TEXT
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE
      v TEXT := upper(trim(COALESCE(p_scale, '')));
    BEGIN
      IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Harus login untuk menyimpan ukuran font.' USING ERRCODE = '42501';
      END IF;
      IF v NOT IN ('SMALL', 'NORMAL', 'LARGE', 'XLARGE') THEN
        RAISE EXCEPTION 'Ukuran font tidak dikenal: %', p_scale USING ERRCODE = '22023';
      END IF;
      UPDATE public.app_accounts
        SET font_scale = v, updated_at = now()
        WHERE auth_user_id = auth.uid() AND is_active;
      RETURN v;
    END;
    $body$;
  $fn$;

  -- C. Hak akses eksplisit (proyek Supabase baru tidak memberi GRANT otomatis)
  REVOKE ALL ON FUNCTION public.gk_set_my_font_scale(TEXT) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.gk_set_my_font_scale(TEXT) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_font_scale(TEXT) TO authenticated;
    GRANT SELECT ON public.app_accounts TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.gk_set_my_font_scale(TEXT) TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_accounts TO service_role;
  END IF;
END;
$n7fn$;

DO $n7users$
BEGIN
  IF to_regclass('public.users') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE ON public.users TO service_role;
  END IF;
END;
$n7users$;

-- Selesai. Ringkasan:
--   * Kolom baru : users.font_scale, app_accounts.font_scale (VARCHAR(20) DEFAULT 'NORMAL', CHECK 4 nilai).
--   * Fungsi baru: gk_set_my_font_scale(TEXT) — authenticated & service_role.
--   * Tabel Dexie: tidak ada tabel baru (field users.font_scale ikut SYNC_TABLES 'users').
