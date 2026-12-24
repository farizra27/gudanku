-- =====================================================================
-- RaB.Ku: permission tautan klien (24 Des 2026). Jalankan SESUDAH migration_rab_tautan_klien.sql.
-- Aman dijalankan ulang. Hanya menambah 4 kolom & 1 fungsi; tautan yang sudah ada tetap PUBLIC dengan batas waktu lamanya.
--
--  PUBLIC     : siapa pun yang memegang tautan. Batas waktu boleh kosong.
--  LIMITED    : wajib punya batas waktu, dan hanya perangkat PERTAMA yang membukanya yang bisa membuka lagi.
--  RESTRICTED : tidak bisa dibuka lewat tautan.
--  Lewat expires_at, PUBLIC & LIMITED diperlakukan sebagai RESTRICTED (dihitung saat dibuka, jadi tidak butuh jadwal).
-- =====================================================================
BEGIN;

ALTER TABLE public.rab_client_links
  ADD COLUMN IF NOT EXISTS access TEXT NOT NULL DEFAULT 'PUBLIC',
  -- sha256 kunci perangkat pertama; kunci aslinya hanya ada di perangkat klien. NULL = belum dibuka / sudah dilepas.
  ADD COLUMN IF NOT EXISTS device_hash TEXT,
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS device_at TIMESTAMPTZ;

ALTER TABLE public.rab_client_links DROP CONSTRAINT IF EXISTS rab_client_links_izin;
ALTER TABLE public.rab_client_links ADD CONSTRAINT rab_client_links_izin CHECK (
  access IN ('PUBLIC', 'LIMITED', 'RESTRICTED')
  AND (access <> 'LIMITED' OR expires_at IS NOT NULL)
);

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
  IF l.access = 'RESTRICTED' THEN RETURN jsonb_build_object('state', 'RESTRICTED'); END IF;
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
  UPDATE public.rab_client_links
     SET view_count = view_count + 1, last_view_at = now()
   WHERE token = p_token
     AND revoked_at IS NULL
     AND access = 'PUBLIC'
     AND (expires_at IS NULL OR expires_at > now())
  RETURNING jsonb_build_object('title', title, 'updated_at', updated_at, 'snapshot', snapshot);
$$;

COMMIT;
NOTIFY pgrst, 'reload schema';
