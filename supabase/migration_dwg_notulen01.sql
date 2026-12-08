-- ============================================================================
-- MIGRATION: DWG Notulen 01 (Parametric DWG Builder & Master Ukuran Struktur)
-- Non-destruktif: hanya CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
-- BELUM DIJALANKAN. Jalankan di Supabase hanya setelah izin Fariz.
--
-- Catatan arsitektur:
--  * Data RaB online disimpan lewat sync_records (JSONB). Model denah DWG hidup di
--    RabHeader.site (RabSiteModel), jadi tabel dwg_projects TIDAK dibuat (akan bentrok/dobel).
--    Kolom is_synced_to_rab / has_unpushed_dwg_changes / unit_multiplier / unit_mirror_mode
--    dikelola di dalam RabSiteModel.
--  * rab_work_items dibuat oleh migration_rab_notulen1.sql (harus sudah dijalankan lebih dulu).
-- ============================================================================

-- 1. Master Ukuran Struktur (Settings > Master Data > Master Ukuran Struktur)
CREATE TABLE IF NOT EXISTS public.master_structure_sizes (
    structure_size_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    component_type VARCHAR(60) NOT NULL, -- CAKAR_AYAM | KOLOM_INDUK | KOLOM_TANAM | KOLOM_PRAKTIS | DAK | DINDING | BALOK_INDUK | BALOK_GANTUNG | RING_BALOK | BALOK_ANAK | SLOOF
    template_name VARCHAR(120) NOT NULL,
    length_cm NUMERIC(10, 2) NOT NULL DEFAULT 0,
    width_cm NUMERIC(10, 2) NOT NULL DEFAULT 0,
    height_cm NUMERIC(10, 2) NOT NULL DEFAULT 0,
    extra_specs JSONB DEFAULT '{}'::jsonb, -- mis. dudukan kiri/kanan balok gantung
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Auto-merge: ukuran identik tidak boleh duplikat
    UNIQUE (component_type, length_cm, width_cm, height_cm)
);

-- 2. Audit rumus volume & pelacakan perubahan pada rab_work_items
ALTER TABLE public.rab_work_items
    ADD COLUMN IF NOT EXISTS dwg_source_ref VARCHAR(100) NULL,
    ADD COLUMN IF NOT EXISTS volume_formula_text TEXT NULL,
    ADD COLUMN IF NOT EXISTS previous_volume NUMERIC(12, 3) NULL,
    ADD COLUMN IF NOT EXISTS is_volume_updated BOOLEAN NOT NULL DEFAULT FALSE;
