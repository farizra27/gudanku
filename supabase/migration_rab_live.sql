-- ============================================================================
-- RaB.Ku — 24 Des 2026: Bagikan (izin per proyek ala Figma) + Live View/Edit
-- Jalankan SETELAH migration_rab_notulen1.sql dan migration_role_staff_rab.sql.
-- Aman dijalankan berulang. Tidak ada data lama yang diubah atau dihapus.
--
-- Tingkat akses satu proyek: 3 = Pemilik, 2 = Bisa edit, 1 = Hanya lihat, 0 = tidak ada akses.
--  * OWNER & ADMIN selalu 3.
--  * STAFF_RAB: undangan per email (rab_share_members) → akses tim (rab_shares.team_access) → bawaan 2.
--    Jadi sebelum izin diatur, semua Staff RaB.Ku tetap bisa mengedit seperti sekarang.
--  * Tamu tanpa akun tidak mendapat akses apa pun lewat migration ini.
--
-- Pengaman:
--  1. sync_records: policy RESTRICTIVE tambahan, hanya berpengaruh untuk STAFF_RAB.
--  2. realtime.messages: channel privat 'rab:<rab_id>:live|ops', hanya untuk yang login.
--     'live' = kursor & daftar hadir (cukup bisa melihat), 'ops' = perubahan data (harus bisa edit).
-- ============================================================================

-- 1. Tabel -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rab_shares (
  project_id  TEXT PRIMARY KEY,
  team_access SMALLINT NOT NULL DEFAULT 2 CHECK (team_access IN (0, 1, 2)),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rab_share_members (
  project_id TEXT NOT NULL,
  email      TEXT NOT NULL CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1),
  level      SMALLINT NOT NULL CHECK (level IN (0, 1, 2, 3)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, email)
);

-- 2. Fungsi akses --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gk_rab_level(p TEXT) RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN a.role IN ('OWNER', 'ADMIN') THEN 3
    WHEN a.role = 'STAFF_RAB' THEN COALESCE(
      (SELECT m.level FROM public.rab_share_members m WHERE m.project_id = p AND m.email = lower(btrim(a.email))),
      (SELECT s.team_access FROM public.rab_shares s WHERE s.project_id = p),
      2)
    ELSE 0
  END
  FROM (SELECT 1) one
  LEFT JOIN public.app_accounts a ON a.auth_user_id = auth.uid() AND a.is_active
$$;

/* Proyek pemilik satu record rab_*. NULL = tidak terikat proyek / induknya belum terkirim. */
CREATE OR REPLACE FUNCTION public.gk_rab_project_of(t TEXT, d JSONB) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE t
    WHEN 'rab_headers' THEN d->>'project_id'
    WHEN 'rab_work_items' THEN public.gk_stored('rab_headers', d->>'rab_id')->>'project_id'
    WHEN 'rab_addendums' THEN public.gk_stored('rab_headers', d->>'rab_id')->>'project_id'
    WHEN 'rab_rap_breakdowns' THEN
      public.gk_stored('rab_headers', public.gk_stored('rab_work_items', d->>'work_item_id')->>'rab_id')->>'project_id'
    WHEN 'rab_addendum_items' THEN
      public.gk_stored('rab_headers', public.gk_stored('rab_addendums', d->>'addendum_id')->>'rab_id')->>'project_id'
  END
$$;

CREATE OR REPLACE FUNCTION public.gk_rab_row_ok(t TEXT, d JSONB, need INT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p TEXT;
BEGIN
  IF t NOT IN ('rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_addendums', 'rab_addendum_items') THEN
    RETURN TRUE;
  END IF;
  p := public.gk_rab_project_of(t, d);
  RETURN p IS NULL OR public.gk_rab_level(p) >= need;
END $$;

/* Boleh masuk (w = FALSE) / mengirim (w = TRUE) di channel realtime ini? */
CREATE OR REPLACE FUNCTION public.gk_rab_topic_ok(topic TEXT, w BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  id   TEXT := split_part(topic, ':', 2);
  part TEXT := split_part(topic, ':', 3);
  p    TEXT;
BEGIN
  IF split_part(topic, ':', 1) <> 'rab' OR part NOT IN ('live', 'ops') OR id = '' THEN RETURN FALSE; END IF;
  p := public.gk_stored('rab_headers', id)->>'project_id';
  IF p IS NULL THEN RETURN FALSE; END IF;
  RETURN public.gk_rab_level(p) >= CASE WHEN w AND part = 'ops' THEN 2 ELSE 1 END;
END $$;

/* Tingkat akses saya untuk proyek yang izinnya pernah diatur (proyek lain = bawaan). */
CREATE OR REPLACE FUNCTION public.gk_rab_my_levels() RETURNS TABLE (project_id TEXT, level INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.project_id, public.gk_rab_level(x.project_id)
  FROM (SELECT s.project_id FROM public.rab_shares s UNION SELECT m.project_id FROM public.rab_share_members m) x
  WHERE public.gk_rab_is_owner()
$$;

-- 3. RLS tabel izin ------------------------------------------------------------
ALTER TABLE public.rab_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_share_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rab_shares_read ON public.rab_shares;
CREATE POLICY rab_shares_read ON public.rab_shares FOR SELECT TO authenticated USING (public.gk_rab_level(project_id) >= 1);
DROP POLICY IF EXISTS rab_shares_insert ON public.rab_shares;
CREATE POLICY rab_shares_insert ON public.rab_shares FOR INSERT TO authenticated WITH CHECK (public.gk_rab_level(project_id) >= 3);
DROP POLICY IF EXISTS rab_shares_update ON public.rab_shares;
CREATE POLICY rab_shares_update ON public.rab_shares FOR UPDATE TO authenticated
  USING (public.gk_rab_level(project_id) >= 3) WITH CHECK (public.gk_rab_level(project_id) >= 3);

DROP POLICY IF EXISTS rab_share_members_read ON public.rab_share_members;
CREATE POLICY rab_share_members_read ON public.rab_share_members FOR SELECT TO authenticated USING (public.gk_rab_level(project_id) >= 1);
DROP POLICY IF EXISTS rab_share_members_insert ON public.rab_share_members;
CREATE POLICY rab_share_members_insert ON public.rab_share_members FOR INSERT TO authenticated WITH CHECK (public.gk_rab_level(project_id) >= 3);
DROP POLICY IF EXISTS rab_share_members_update ON public.rab_share_members;
CREATE POLICY rab_share_members_update ON public.rab_share_members FOR UPDATE TO authenticated
  USING (public.gk_rab_level(project_id) >= 3) WITH CHECK (public.gk_rab_level(project_id) >= 3);
DROP POLICY IF EXISTS rab_share_members_delete ON public.rab_share_members;
CREATE POLICY rab_share_members_delete ON public.rab_share_members FOR DELETE TO authenticated USING (public.gk_rab_level(project_id) >= 3);

REVOKE ALL ON public.rab_shares, public.rab_share_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.rab_shares TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_share_members TO authenticated;
GRANT ALL ON public.rab_shares, public.rab_share_members TO service_role;

REVOKE ALL ON FUNCTION public.gk_rab_level(TEXT), public.gk_rab_project_of(TEXT, JSONB), public.gk_rab_row_ok(TEXT, JSONB, INT),
  public.gk_rab_topic_ok(TEXT, BOOLEAN), public.gk_rab_my_levels()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gk_rab_level(TEXT), public.gk_rab_row_ok(TEXT, JSONB, INT), public.gk_rab_my_levels(),
  public.gk_rab_topic_ok(TEXT, BOOLEAN) TO authenticated, service_role;

-- 4. sync_records: hanya membatasi STAFF_RAB -------------------------------------
DROP POLICY IF EXISTS gk_rab_share_select ON public.sync_records;
CREATE POLICY gk_rab_share_select ON public.sync_records AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_row_ok(table_name, data, 1));
DROP POLICY IF EXISTS gk_rab_share_insert ON public.sync_records;
CREATE POLICY gk_rab_share_insert ON public.sync_records AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_row_ok(table_name, data, 2));
DROP POLICY IF EXISTS gk_rab_share_update ON public.sync_records;
CREATE POLICY gk_rab_share_update ON public.sync_records AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_row_ok(table_name, data, 2))
  WITH CHECK (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_row_ok(table_name, data, 2));

-- 4b. Tautan 3D klien: Staff hanya mengelola tautan proyek yang bisa ia edit (klien tetap lewat rab_tautan_buka) ---
CREATE OR REPLACE FUNCTION public.gk_rab_id_ok(rab TEXT, need INT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.gk_rab_row_ok('rab_headers', public.gk_stored('rab_headers', rab), need)
$$;
REVOKE ALL ON FUNCTION public.gk_rab_id_ok(TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gk_rab_id_ok(TEXT, INT) TO authenticated, service_role;
DO $cl$
BEGIN
  IF to_regclass('public.rab_client_links') IS NULL THEN RETURN; END IF;
  DROP POLICY IF EXISTS gk_rab_share_links ON public.rab_client_links;
  CREATE POLICY gk_rab_share_links ON public.rab_client_links AS RESTRICTIVE FOR ALL TO authenticated
    USING (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_id_ok(rab_id, 2))
    WITH CHECK (NOT (SELECT public.gk_is_rab_only()) OR public.gk_rab_id_ok(rab_id, 2));
END $cl$;

-- 5. Channel realtime --------------------------------------------------------------
DO $rt$
BEGIN
  IF to_regclass('realtime.messages') IS NULL THEN
    RAISE NOTICE 'realtime.messages belum ada — lewati (Live tidak aktif).';
    RETURN;
  END IF;
  EXECUTE 'DROP POLICY IF EXISTS gk_rab_live_read ON realtime.messages';
  EXECUTE $p$CREATE POLICY gk_rab_live_read ON realtime.messages FOR SELECT TO authenticated
    USING (extension IN ('broadcast', 'presence') AND public.gk_rab_topic_ok((SELECT realtime.topic()), FALSE))$p$;
  EXECUTE 'DROP POLICY IF EXISTS gk_rab_live_send ON realtime.messages';
  EXECUTE $p$CREATE POLICY gk_rab_live_send ON realtime.messages FOR INSERT TO authenticated
    WITH CHECK (extension IN ('broadcast', 'presence') AND public.gk_rab_topic_ok((SELECT realtime.topic()), TRUE))$p$;
END $rt$;
