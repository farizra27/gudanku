-- ============================================================================
-- RaB.Ku — 25 Des 2026: Access Permission untuk Proyek dan Pemilik Rumah (Public / Limited / Restricted)
-- Jalankan SETELAH migration_rab_live.sql dan migration_material_specs.sql. Aman dijalankan berulang.
-- Tidak ada data lama yang diubah atau dihapus: semua proyek yang belum diatur tetap Public.
--
--  PUBLIC     = Admin/Owner dan semua Staff RaB.Ku (boleh lihat/edit mengikuti Bagikan).
--  LIMITED    = Admin/Owner dan email yang diundang.
--  RESTRICTED = hanya Admin/Owner. Proyek dan Pemilik Rumahnya tidak terlihat oleh Staff RaB.Ku.
--  Proyek yang dibuat Staff RaB.Ku (created_role = 'STAFF_RAB') selalu PUBLIC.
--
-- Staff RaB.Ku sekarang boleh membuat proyek dari RaB.Ku dan mengubah proyek buatan Staff (tidak boleh menghapus).
-- ============================================================================

-- 1. Kolom & tabel -------------------------------------------------------------
-- NULL = belum diatur: PUBLIC, atau LIMITED bila Bagikan "Semua Staff" = Tidak ada akses (team_access = 0).
ALTER TABLE public.rab_shares ADD COLUMN IF NOT EXISTS access TEXT;
ALTER TABLE public.rab_shares DROP CONSTRAINT IF EXISTS rab_shares_access_check;
ALTER TABLE public.rab_shares ADD CONSTRAINT rab_shares_access_check CHECK (access IN ('PUBLIC', 'LIMITED', 'RESTRICTED'));

CREATE TABLE IF NOT EXISTS public.rab_owner_access (
  owner_key  TEXT PRIMARY KEY CHECK (owner_key <> ''),
  access     TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (access IN ('PUBLIC', 'LIMITED', 'RESTRICTED')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.rab_owner_members (
  owner_key  TEXT NOT NULL CHECK (owner_key <> ''),
  email      TEXT NOT NULL CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1),
  level      SMALLINT NOT NULL CHECK (level IN (1, 2)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_key, email)
);

-- 2. Fungsi --------------------------------------------------------------------
/* Sama dengan ownerKey() di src/lib/projectFacets.ts. */
CREATE OR REPLACE FUNCTION public.gk_rab_owner_key(name TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$ SELECT lower(regexp_replace(btrim(COALESCE(name, ''), E' \t\r\n'), '\s+', ' ', 'g')) $$;

CREATE OR REPLACE FUNCTION public.gk_rab_level(p TEXT) RETURNS INT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me    RECORD;
  mail  TEXT;
  prj   JSONB;
  s     public.rab_shares%ROWTYPE;
  own   INT;
  mode  TEXT;
  okey  TEXT;
  group_level INT;
BEGIN
  SELECT a.role, a.email INTO me FROM public.app_accounts a WHERE a.auth_user_id = auth.uid() AND a.is_active;
  IF me.role IN ('OWNER', 'ADMIN') THEN RETURN 3; END IF;
  IF me.role IS DISTINCT FROM 'STAFF_RAB' THEN RETURN 0; END IF;
  mail := lower(btrim(me.email));
  prj := public.gk_stored('projects', p);
  SELECT * INTO s FROM public.rab_shares x WHERE x.project_id = p;
  SELECT m.level INTO own FROM public.rab_share_members m WHERE m.project_id = p AND m.email = mail;

  IF COALESCE(prj->>'created_role', '') <> 'STAFF_RAB' THEN
    mode := COALESCE(s.access, CASE WHEN s.team_access = 0 THEN 'LIMITED' ELSE 'PUBLIC' END);
    IF mode = 'RESTRICTED' THEN RETURN 0; END IF;
    okey := public.gk_rab_owner_key(prj->>'owner_name');
    CASE COALESCE((SELECT o.access FROM public.rab_owner_access o WHERE o.owner_key = okey), 'PUBLIC')
      WHEN 'RESTRICTED' THEN RETURN 0;
      WHEN 'LIMITED' THEN
        SELECT m.level INTO group_level FROM public.rab_owner_members m WHERE m.owner_key = okey AND m.email = mail;
        -- Diundang ke Pemilik Rumah, atau langsung ke proyek ini.
        IF COALESCE(own, group_level, 0) = 0 THEN RETURN 0; END IF;
      ELSE NULL;
    END CASE;
    IF mode = 'LIMITED' THEN RETURN COALESCE(own, 0); END IF;
  END IF;
  RETURN COALESCE(own, group_level, NULLIF(s.team_access, 0), 2);
END $$;

/* Proyek pemilik satu record. NULL = tidak terikat proyek / induknya belum terkirim. */
CREATE OR REPLACE FUNCTION public.gk_rab_project_of(t TEXT, d JSONB) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE t
    WHEN 'projects' THEN d->>'project_id'
    WHEN 'project_rooms' THEN d->>'project_id'
    WHEN 'project_progress_instances' THEN d->>'project_id'
    WHEN 'project_task_checklists' THEN public.gk_stored('project_progress_instances', d->>'instance_id')->>'project_id'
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
  IF t NOT IN ('projects', 'project_rooms', 'project_progress_instances', 'project_task_checklists',
               'rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_addendums', 'rab_addendum_items') THEN
    RETURN TRUE;
  END IF;
  p := public.gk_rab_project_of(t, d);
  RETURN p IS NULL OR public.gk_rab_level(p) >= need;
END $$;

/* Staff RaB.Ku: proyek baru atas namanya sendiri, atau ubahan proyek yang memang dibuat Staff. Tidak boleh menghapus. */
CREATE OR REPLACE FUNCTION public.gk_rab_project_write_ok(rid TEXT, d JSONB, del BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cur RECORD;
BEGIN
  IF del OR d->>'project_id' IS DISTINCT FROM rid OR d->>'origin_app' IS DISTINCT FROM 'RABKU'
     OR d->>'created_role' IS DISTINCT FROM 'STAFF_RAB' OR d->>'created_by' IS NULL THEN
    RETURN FALSE;
  END IF;
  SELECT s.data, s.deleted INTO cur FROM public.sync_records s WHERE s.table_name = 'projects' AND s.row_id = rid;
  IF NOT FOUND THEN RETURN d->>'created_by' = public.gk_my_app_user_id(); END IF;
  RETURN NOT cur.deleted AND cur.data->>'created_role' = 'STAFF_RAB' AND cur.data->>'created_by' = d->>'created_by';
END $$;

/* Tingkat akses saya untuk semua proyek (proyek yang tidak disebut = bawaan). */
CREATE OR REPLACE FUNCTION public.gk_rab_my_levels() RETURNS TABLE (project_id TEXT, level INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.project_id, public.gk_rab_level(x.project_id)
  FROM (SELECT s.project_id FROM public.rab_shares s
        UNION SELECT m.project_id FROM public.rab_share_members m
        UNION SELECT r.row_id FROM public.sync_records r WHERE r.table_name = 'projects' AND NOT r.deleted AND public.gk_is_rab_only()) x
  WHERE public.gk_rab_is_owner()
$$;

REVOKE ALL ON FUNCTION public.gk_rab_owner_key(TEXT), public.gk_rab_project_write_ok(TEXT, JSONB, BOOLEAN), public.gk_rab_project_of(TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gk_rab_project_write_ok(TEXT, JSONB, BOOLEAN) TO authenticated, service_role;

-- 3. RLS tabel izin Pemilik Rumah: hanya Owner & Admin ----------------------------
ALTER TABLE public.rab_owner_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_owner_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rab_owner_access_admin ON public.rab_owner_access;
CREATE POLICY rab_owner_access_admin ON public.rab_owner_access FOR ALL TO authenticated
  USING ((SELECT public.gk_my_role()) IN ('OWNER', 'ADMIN')) WITH CHECK ((SELECT public.gk_my_role()) IN ('OWNER', 'ADMIN'));
DROP POLICY IF EXISTS rab_owner_members_admin ON public.rab_owner_members;
CREATE POLICY rab_owner_members_admin ON public.rab_owner_members FOR ALL TO authenticated
  USING ((SELECT public.gk_my_role()) IN ('OWNER', 'ADMIN')) WITH CHECK ((SELECT public.gk_my_role()) IN ('OWNER', 'ADMIN'));
REVOKE ALL ON public.rab_owner_access, public.rab_owner_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_owner_access, public.rab_owner_members TO authenticated;
GRANT ALL ON public.rab_owner_access, public.rab_owner_members TO service_role;

-- 4. sync_records: Staff RaB.Ku boleh menulis proyek buatan Staff -------------------
DROP POLICY IF EXISTS gk_rab_only_insert ON public.sync_records;
CREATE POLICY gk_rab_only_insert ON public.sync_records AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    NOT public.gk_is_rab_only()
    OR table_name LIKE 'rab\_%'
    OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
    OR table_name = 'materials'
    OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    OR (table_name = 'projects' AND public.gk_rab_project_write_ok(row_id, data, deleted))
  );
DROP POLICY IF EXISTS gk_rab_only_update ON public.sync_records;
CREATE POLICY gk_rab_only_update ON public.sync_records AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    NOT public.gk_is_rab_only()
    OR table_name LIKE 'rab\_%'
    OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
    OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    OR (table_name = 'projects' AND public.gk_rab_project_write_ok(row_id, data, deleted))
  )
  WITH CHECK (
    NOT public.gk_is_rab_only()
    OR table_name LIKE 'rab\_%'
    OR table_name IN ('master_structure_sizes', 'master_finishing_assets', 'master_material_specs')
    OR (table_name = 'users' AND row_id = public.gk_my_app_user_id())
    OR (table_name = 'projects' AND public.gk_rab_project_write_ok(row_id, data, deleted))
  );
