-- =====================================================================
-- RaB.Ku: Tautan 3D hanya-lihat untuk klien (24 Des 2026)
-- Aman dijalankan ulang. Hanya MENAMBAH 1 tabel & 1 fungsi; tabel dan aturan lama tidak diubah.
--
-- Cara kerjanya:
--  1. rab_client_links menyimpan SALINAN denah (tanpa harga, catatan & isi RAB) per tautan.
--     Hanya OWNER, ADMIN & STAFF_RAB yang bisa membaca/menulis tabelnya. Tamu (anon) tidak punya akses tabel.
--  2. Klien membuka tautan lewat fungsi rab_tautan_buka(token): 1 token = 1 salinan denah.
--     Tautan yang dicabut, kedaluwarsa, atau salah token tidak mengembalikan apa pun.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.rab_client_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 32 byte acak dari browser (base64url, 43 huruf): tidak bisa ditebak.
  token TEXT NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
  rab_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  view_count INTEGER NOT NULL DEFAULT 0,
  last_view_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS rab_client_links_rab_idx ON public.rab_client_links (rab_id, created_at DESC);

ALTER TABLE public.rab_client_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rab_client_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_client_links TO authenticated;

DROP POLICY IF EXISTS rab_client_links_rab ON public.rab_client_links;
CREATE POLICY rab_client_links_rab ON public.rab_client_links FOR ALL TO authenticated
  USING (public.gk_rab_is_owner()) WITH CHECK (public.gk_rab_is_owner());

-- Sama dengan tabel lain: akun khusus KasKu selalu ditolak.
DO $$
BEGIN
  IF to_regprocedure('public.gk_is_kasku_only()') IS NOT NULL THEN
    DROP POLICY IF EXISTS gk_block_kasku_only ON public.rab_client_links;
    CREATE POLICY gk_block_kasku_only ON public.rab_client_links AS RESTRICTIVE FOR ALL TO authenticated
      USING (NOT public.gk_is_kasku_only()) WITH CHECK (NOT public.gk_is_kasku_only());
  END IF;
END $$;

-- Satu-satunya pintu untuk klien (tanpa login).
CREATE OR REPLACE FUNCTION public.rab_tautan_buka(p_token TEXT)
RETURNS JSONB
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.rab_client_links
     SET view_count = view_count + 1, last_view_at = now()
   WHERE token = p_token
     AND revoked_at IS NULL
     AND (expires_at IS NULL OR expires_at > now())
  RETURNING jsonb_build_object('title', title, 'updated_at', updated_at, 'snapshot', snapshot);
$$;
REVOKE ALL ON FUNCTION public.rab_tautan_buka(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rab_tautan_buka(TEXT) TO anon, authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
