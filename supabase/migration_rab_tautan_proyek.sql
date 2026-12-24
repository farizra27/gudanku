-- =====================================================================
-- RaB.Ku: permission tautan klien per PROYEK, seperti Google Drive (24 Des 2026).
-- Jalankan SESUDAH migration_rab_tautan_izin.sql. Aman dijalankan ulang. Menambah 2 kolom, 1 indeks & memperbarui fungsi.
--
--  Tautan utama (is_main, maksimal satu per proyek) memegang permission proyek:
--   PUBLIC     : tautan utama bisa dibuka siapa pun, sampai expires_at bila diisi.
--   LIMITED    : tautan utama tertutup; hanya tautan per orang yang bisa dibuka.
--   RESTRICTED : SEMUA tautan proyek tertutup, termasuk tautan per orang.
--  Tautan lain (is_main = false) = tautan per orang: LIMITED, punya waktu & kunci perangkat pertama sendiri.
-- =====================================================================
BEGIN;

ALTER TABLE public.rab_client_links
  ADD COLUMN IF NOT EXISTS is_main BOOLEAN NOT NULL DEFAULT FALSE,
  -- Nama penerima tautan per orang; hanya terlihat oleh admin.
  ADD COLUMN IF NOT EXISTS recipient TEXT CHECK (char_length(recipient) <= 80);

ALTER TABLE public.rab_client_links DROP CONSTRAINT IF EXISTS rab_client_links_izin;
ALTER TABLE public.rab_client_links ADD CONSTRAINT rab_client_links_izin CHECK (
  access IN ('PUBLIC', 'LIMITED', 'RESTRICTED')
  AND (access <> 'LIMITED' OR is_main OR expires_at IS NOT NULL)
);

-- Tautan yang sudah ada: yang Public (atau bila tidak ada, yang Restricted) menjadi tautan utama proyeknya.
-- Bila proyek itu masih punya tautan Limited, tautan Restricted menjadi LIMITED supaya tidak ada klien yang mendadak tertutup;
-- tautan utamanya sendiri tetap tidak bisa dibuka.
WITH pilih AS (
  SELECT DISTINCT ON (l.rab_id) l.id, l.rab_id, l.access
    FROM public.rab_client_links l
   WHERE l.revoked_at IS NULL AND l.access <> 'LIMITED'
     AND NOT EXISTS (SELECT 1 FROM public.rab_client_links m WHERE m.rab_id = l.rab_id AND m.is_main AND m.revoked_at IS NULL)
   ORDER BY l.rab_id, (l.access = 'PUBLIC' AND (l.expires_at IS NULL OR l.expires_at > now())) DESC, l.created_at DESC
)
UPDATE public.rab_client_links t
   SET is_main = TRUE,
       access = CASE WHEN p.access = 'RESTRICTED' AND EXISTS (
                  SELECT 1 FROM public.rab_client_links x WHERE x.rab_id = p.rab_id AND x.access = 'LIMITED' AND x.revoked_at IS NULL AND x.expires_at > now())
                THEN 'LIMITED' ELSE p.access END
  FROM pilih p WHERE t.id = p.id;

CREATE UNIQUE INDEX IF NOT EXISTS rab_client_links_utama ON public.rab_client_links (rab_id) WHERE is_main AND revoked_at IS NULL;

-- p_cek = true: hanya memeriksa izin (halaman yang sedang terbuka), tanpa isi denah & tanpa menambah hitungan.
-- Balasan: {state: OK | NONE | RESTRICTED | EXPIRED | DEVICE, ...}
CREATE OR REPLACE FUNCTION public.rab_tautan_buka(p_token TEXT, p_device TEXT, p_label TEXT, p_cek BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l public.rab_client_links%ROWTYPE;
  k TEXT;
BEGIN
  -- Dikunci supaya dua perangkat yang membuka bersamaan tidak sama-sama menjadi yang pertama.
  SELECT * INTO l FROM public.rab_client_links WHERE token = p_token AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'NONE'); END IF;
  -- Restricted di tautan utama menutup semua tautan proyek ini; Limited hanya menutup tautan utamanya.
  IF l.access = 'RESTRICTED' OR (l.is_main AND l.access <> 'PUBLIC') OR EXISTS (
    SELECT 1 FROM public.rab_client_links m WHERE m.rab_id = l.rab_id AND m.is_main AND m.revoked_at IS NULL AND (m.access = 'RESTRICTED' OR (l.access = 'PUBLIC' AND m.access <> 'PUBLIC'))
  ) THEN RETURN jsonb_build_object('state', 'RESTRICTED'); END IF;
  IF l.expires_at IS NOT NULL AND l.expires_at <= now() THEN RETURN jsonb_build_object('state', 'EXPIRED'); END IF;

  IF l.access = 'LIMITED' THEN
    IF p_device IS NULL OR p_device !~ '^[A-Za-z0-9_-]{43}$' THEN RETURN jsonb_build_object('state', 'DEVICE'); END IF;
    k := encode(sha256(convert_to(p_device, 'UTF8')), 'hex');
    IF l.device_hash IS NULL THEN
      UPDATE public.rab_client_links SET device_hash = k, device_label = left(COALESCE(p_label, ''), 40), device_at = now() WHERE id = l.id;
    ELSIF l.device_hash <> k THEN
      RETURN jsonb_build_object('state', 'DEVICE');
    END IF;
  END IF;

  IF COALESCE(p_cek, FALSE) THEN
    RETURN jsonb_build_object('state', 'OK', 'left', EXTRACT(EPOCH FROM l.expires_at - now()));
  END IF;
  UPDATE public.rab_client_links SET view_count = view_count + 1, last_view_at = now() WHERE id = l.id;
  RETURN jsonb_build_object('state', 'OK', 'left', EXTRACT(EPOCH FROM l.expires_at - now()), 'title', l.title, 'updated_at', l.updated_at, 'expires_at', l.expires_at, 'snapshot', l.snapshot);
END $$;
REVOKE ALL ON FUNCTION public.rab_tautan_buka(TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rab_tautan_buka(TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- Fungsi lama (dipakai halaman yang belum dimuat ulang) hanya untuk PUBLIC, supaya bukan jalan memutar.
CREATE OR REPLACE FUNCTION public.rab_tautan_buka(p_token TEXT)
RETURNS JSONB
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.rab_client_links l
     SET view_count = view_count + 1, last_view_at = now()
   WHERE token = p_token
     AND revoked_at IS NULL
     AND access = 'PUBLIC'
     AND (expires_at IS NULL OR expires_at > now())
     AND NOT EXISTS (SELECT 1 FROM public.rab_client_links m WHERE m.rab_id = l.rab_id AND m.is_main AND m.revoked_at IS NULL AND m.access <> 'PUBLIC')
  RETURNING jsonb_build_object('title', title, 'updated_at', updated_at, 'snapshot', snapshot);
$$;

COMMIT;
NOTIFY pgrst, 'reload schema';
