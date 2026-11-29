-- ============================================================================
-- GudanKu Konstruksi v2 — Seed Data Awal (Sesuai SPEC.md Bagian 6)
-- ============================================================================

-- 1. Users (OWNER, ADMIN_GUDANG, MANDOR: Pak Wayan & Pak Made)
INSERT INTO users (user_id, full_name, email, role, phone, is_active) VALUES
  ('00000000-0000-4000-8000-000000000001', 'Bapak Hendra', 'owner@gudanku.id', 'OWNER', '0812-3800-1001', TRUE),
  ('00000000-0000-4000-8000-000000000002', 'Raka Pratama', 'gudang@gudanku.id', 'ADMIN_GUDANG', '0813-3911-2002', TRUE),
  ('00000000-0000-4000-8000-000000000003', 'Pak Wayan', 'wayan@gudanku.id', 'MANDOR', '0817-8833-4004', TRUE),
  ('00000000-0000-4000-8000-000000000004', 'Pak Made', 'made@gudanku.id', 'MANDOR', '0819-9922-3003', TRUE)
ON CONFLICT (user_id) DO NOTHING;

-- 2. Assets (Aset sehat + 3 unit aset rusak sesuai SPEC.md)
INSERT INTO assets (
  asset_id, asset_name, size, qty_total, purchase_date, qty_damaged, service_date,
  status, last_location, previous_location, last_carrier, category, purchase_price, damage_detail
) VALUES
  ('AST-CKL-001', 'Cangkul', 'Ukuran Besar', 10, '2025-05-10', 0, NULL,
   'Sehat', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', 'Alat Gali Manual', 125000, NULL),
  ('AST-WTP-001', 'Waterpass Laser Bosch', '30 Meter', 2, '2025-09-05', 0, NULL,
   'Sehat', 'Proyek Gatsu', 'Gudang Utama', 'Pak Made', 'Alat Ukur', 3400000, NULL),
  ('AST-MLN-001', 'Mesin Molen Tiger 500L', '500 Liter', 2, '2024-08-20', 0, NULL,
   'Sehat', 'Gudang Utama', 'Proyek Gatsu', 'Raka Pratama', 'Alat Cor Beton', 11500000, NULL),
  ('AST-GRD-001', 'Gerinda Tangan Makita', '4 Inch (100 mm)', 3, '2025-04-12', 1, '2026-11-26',
   'Rusak', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', 'Alat Potong Listrik', 950000, 'Motor Terbakar'),
  ('AST-MLN-002', 'Mesin Molen #2', '500 Liter', 1, '2024-09-14', 1, '2026-11-25',
   'Rusak', 'Gudang Utama', 'Proyek Gatsu', 'Raka Pratama', 'Alat Cor Beton', 11200000, 'Selang Bocor'),
  ('AST-WTP-002', 'Waterpass Laser #2', '30 Meter', 1, '2025-02-18', 1, '2026-11-24',
   'Rusak', 'Gudang Utama', 'Gudang Utama', 'Pak Wayan', 'Alat Ukur', 3200000, 'Kalibrasi Miring')
ON CONFLICT (asset_id) DO NOTHING;

-- Unit Satuan (Asset_Units)
INSERT INTO asset_units (unit_id, asset_id, color, condition_status, arrival_status, current_location, previous_location, last_carrier, damage_detail, service_date, purchase_date, purchase_price) VALUES
  ('CKLORG001-01', 'AST-CKL-001', 'Hitam', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-02', 'AST-CKL-001', 'Hitam', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-03', 'AST-CKL-001', 'Hitam', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-04', 'AST-CKL-001', 'Hitam', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-05', 'AST-CKL-001', 'Hitam', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-06', 'AST-CKL-001', 'Biru', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-07', 'AST-CKL-001', 'Biru', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-08', 'AST-CKL-001', 'Biru', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-09', 'AST-CKL-001', 'Biru', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('CKLORG001-10', 'AST-CKL-001', 'Biru', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-05-10', 125000),
  ('BSCNVY001', 'AST-WTP-001', 'Navy', 'Sehat', 'Normal', 'Proyek Gatsu', 'Gudang Utama', 'Pak Made', NULL, NULL, '2025-09-05', 3400000),
  ('BSCNVY002', 'AST-WTP-001', 'Navy', 'Sehat', 'Normal', 'Proyek Gatsu', 'Gudang Utama', 'Pak Made', NULL, NULL, '2025-09-05', 3400000),
  ('TGRORG500-01', 'AST-MLN-001', 'Orange', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Raka Pratama', NULL, NULL, '2024-08-20', 11500000),
  ('TGRORG500-02', 'AST-MLN-001', 'Orange', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Raka Pratama', NULL, NULL, '2024-08-20', 11500000),
  ('GRDTRK100-01', 'AST-GRD-001', 'Toska', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-04-12', 950000),
  ('GRDTRK100-02', 'AST-GRD-001', 'Toska', 'Sehat', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', NULL, NULL, '2025-04-12', 950000),
  ('GRDTRK100-03', 'AST-GRD-001', 'Toska', 'Rusak', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Pak Made', 'Motor Terbakar', '2026-11-26', '2025-04-12', 950000),
  ('MLNORG500-01', 'AST-MLN-002', 'Orange', 'Rusak', 'Normal', 'Gudang Utama', 'Proyek Gatsu', 'Raka Pratama', 'Selang Bocor', '2026-11-25', '2024-09-14', 11200000),
  ('WTPMRH030-01', 'AST-WTP-002', 'Merah', 'Rusak', 'Normal', 'Gudang Utama', 'Gudang Utama', 'Pak Wayan', 'Kalibrasi Miring', '2026-11-24', '2025-02-18', 3200000)
ON CONFLICT (unit_id) DO NOTHING;

-- 3. Materials (Material bertingkat: Isi Cutter Kenko L-150 & Batu Gerinda Potong Resibon + Material Struktur/Finishing)
INSERT INTO materials (
  material_id, material_name, size, purchase_unit, packs_per_box, pcs_per_pack,
  qty_initial_purchased, qty_remaining, remaining_unit, purchase_date, qty_damaged,
  service_date, status, project_location, category, min_stock_alert, harga_beli_terakhir
) VALUES
  ('MAT-CTR-001', 'Isi Cutter Kenko L-150', '18 mm (Besar)', 'Box', 10, 5,
   2, 12, 'Pack', '2026-11-10', 0,
   NULL, 'Sehat', 'Gudang Utama', 'Consumable Finishing', 20, 185000),
  ('MAT-RSB-001', 'Batu Gerinda Potong Resibon', '105 x 1.2 x 16 mm', 'Box', 20, 25,
   2, 350, 'Biji', '2026-11-15', 0,
   NULL, 'Sehat', 'Gudang Utama', 'Consumable Besi & Keramik', 100, 750000),
  ('MAT-SMN-001', 'Semen Tiga Roda 50kg', '50 kg', 'Sak', 1, 1,
   100, 10, 'Sak', '2026-11-20', 0,
   NULL, 'Stok Menipis', 'Gudang Utama', 'Material Struktur', 35, 65000),
  ('MAT-CAT-001', 'Cat Tembok Dulux', '20 Liter / Pail', 'Dus', 1, 1,
   20, 0, 'Dus', '2026-11-18', 0,
   NULL, 'Sehat', 'Gudang Utama', 'Material Finishing', 5, 1450000),
  ('MAT-KRM-001', 'Keramik Roman 40x40', '40 x 40 cm (Isi 6)', 'Dus', 1, 6,
   50, 12, 'Biji', '2026-11-19', 0,
   NULL, 'Sehat', 'Gudang Utama', 'Material Lantai', 30, 135000)
ON CONFLICT (material_id) DO NOTHING;

INSERT INTO material_stocks (stock_id, material_id, stock_source, origin_project_id, rack_location, qty_available) VALUES
  ('10000000-0000-4000-8000-000000000001', 'MAT-CTR-001', 'SISA_PROYEK', NULL, 'Rak Sisa S-01', 60), -- 12 Pack = 60 Biji
  ('10000000-0000-4000-8000-000000000002', 'MAT-CTR-001', 'STOK_BARU',   NULL, 'Rak A-02',      40),
  ('10000000-0000-4000-8000-000000000003', 'MAT-RSB-001', 'SISA_PROYEK', NULL, 'Rak Sisa S-02', 350),
  ('10000000-0000-4000-8000-000000000004', 'MAT-RSB-001', 'STOK_BARU',   NULL, 'Rak B-01',      500),
  ('10000000-0000-4000-8000-000000000005', 'MAT-SMN-001', 'SISA_PROYEK', NULL, 'Pallet Sisa P-1', 10),
  ('10000000-0000-4000-8000-000000000006', 'MAT-SMN-001', 'STOK_BARU',   NULL, 'Zona Pallet 1',  20),
  ('10000000-0000-4000-8000-000000000007', 'MAT-CAT-001', 'STOK_BARU',   NULL, 'Rak Cat C-01',   12),
  ('10000000-0000-4000-8000-000000000008', 'MAT-KRM-001', 'SISA_PROYEK', NULL, 'Rak Sisa S-04',  12),
  ('10000000-0000-4000-8000-000000000009', 'MAT-KRM-001', 'STOK_BARU',   NULL, 'Rak Keramik D-1', 180)
ON CONFLICT (stock_id) DO NOTHING;

-- 4. Master Tasks & Master Progres Kerja
INSERT INTO task_masters (task_master_id, task_name, task_detail, estimated_duration_days) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Pembersihan Lahan', 'Pembersihan semak, puing, dan perataan permukaan tanah area tapak bangunan.', 2),
  ('20000000-0000-4000-8000-000000000002', 'Pemasangan Bouwplank', 'Penarikan benang as bangunan dan penentuan elevasi nol memakai waterpass laser.', 2),
  ('20000000-0000-4000-8000-000000000003', 'Galian Pondasi', 'Penggalian jalur pondasi batu kali & telapak sesuai gambar kerja struktur.', 2),
  ('20000000-0000-4000-8000-000000000004', 'Pengecoran Sloof & Kolom', 'Perakitan bekisting, pembesian, serta pengadukan & pengecoran beton K-225.', 5),
  ('20000000-0000-4000-8000-000000000005', 'Pengecoran Ring Balok & Dak', 'Pengecoran balok atas dan pelat lantai menggunakan mesin molen cor.', 5),
  ('20000000-0000-4000-8000-000000000006', 'Pemasangan Keramik Lantai', 'Pemasangan dan pemotongan keramik lantai 40x40 cm beserta pengisian nat.', 4),
  ('20000000-0000-4000-8000-000000000007', 'Pengecatan Dinding Interior & Eksterior', 'Aplikasi cat dasar alkali sealer dan 2 lapis cat tembok finishing.', 4),
  ('20000000-0000-4000-8000-000000000008', 'Inspeksi Akhir & Serah Terima', 'Pengecekan kerataan elevasi akhir, pembersihan area, dan checklist serah terima.', 2)
ON CONFLICT (task_master_id) DO NOTHING;

INSERT INTO task_master_requirements (task_req_id, task_master_id, item_type, asset_id, material_id, item_name, item_size, qty_required, unit) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'ASET', 'AST-CKL-001', NULL, 'Cangkul', 'Ukuran Besar', 5, 'Unit'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'ASET', 'AST-WTP-001', NULL, 'Waterpass Laser Bosch', '30 Meter', 1, 'Unit'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 'ASET', 'AST-CKL-001', NULL, 'Cangkul', 'Ukuran Besar', 5, 'Unit'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 'ASET', 'AST-MLN-001', NULL, 'Mesin Molen Tiger 500L', '500 Liter', 1, 'Unit'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000004', 'MATERIAL', NULL, 'MAT-SMN-001', 'Semen Tiga Roda 50kg', '50 kg', 40, 'Sak'),
  ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000005', 'ASET', 'AST-MLN-001', NULL, 'Mesin Molen Tiger 500L', '500 Liter', 1, 'Unit'),
  ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000005', 'MATERIAL', NULL, 'MAT-SMN-001', 'Semen Tiga Roda 50kg', '50 kg', 30, 'Sak'),
  ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000006', 'MATERIAL', NULL, 'MAT-KRM-001', 'Keramik Roman 40x40', '40 x 40 cm (Isi 6)', 120, 'Biji'),
  ('30000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000006', 'MATERIAL', NULL, 'MAT-RSB-001', 'Batu Gerinda Potong Resibon', '105 x 1.2 x 16 mm', 25, 'Biji'),
  ('30000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000007', 'MATERIAL', NULL, 'MAT-CAT-001', 'Cat Tembok Dulux', '20 Liter / Pail', 8, 'Dus'),
  ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000007', 'MATERIAL', NULL, 'MAT-CTR-001', 'Isi Cutter Kenko L-150', '18 mm (Besar)', 2, 'Pack'),
  ('30000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000008', 'ASET', 'AST-WTP-001', NULL, 'Waterpass Laser Bosch', '30 Meter', 1, 'Unit')
ON CONFLICT (task_req_id) DO NOTHING;

INSERT INTO work_progress_masters (progress_master_id, sequence_order, progress_name, duration_days, description) VALUES
  ('40000000-0000-4000-8000-000000000001', 1, 'Persiapan Lokasi', 6, 'Fase awal persiapan lahan, bouwplank, dan galian pondasi.'),
  ('40000000-0000-4000-8000-000000000002', 2, 'Pekerjaan Struktur', 10, 'Pekerjaan beton bertulang, sloof, kolom, dan ring balok.'),
  ('40000000-0000-4000-8000-000000000003', 3, 'Pekerjaan Finishing', 8, 'Pemasangan keramik lantai dan pengecatan dinding.'),
  ('40000000-0000-4000-8000-000000000004', 4, 'Serah Terima & Pembersihan', 2, 'Pemeriksaan akhir kualitas pekerjaan sebelum serah terima.')
ON CONFLICT (progress_master_id) DO NOTHING;

INSERT INTO progress_task_mappings (mapping_id, progress_master_id, task_master_id, task_order) VALUES
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 2),
  ('50000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 3),
  ('50000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000004', 1),
  ('50000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000005', 2),
  ('50000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000006', 1),
  ('50000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000007', 2),
  ('50000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000008', 1)
ON CONFLICT (mapping_id) DO NOTHING;

-- 5. Projects (Proyek Gatsu BERJALAN + Proyek Goa Gong TERJADWAL)
INSERT INTO projects (
  project_id, project_name, owner_name, address, land_area_m2, banner_photo_url, start_date, estimated_end_date, pic_mandor_id, status
) VALUES
  ('PRJ-2026-01', 'Proyek Gatsu', 'Bapak Hendra', 'Jl. Gatot Subroto Tengah, Denpasar', 150, NULL,
   '2026-11-20', '2027-02-28', '00000000-0000-4000-8000-000000000004', 'BERJALAN'),
  ('PRJ-2026-04', 'Proyek Goa Gong', 'Bapak Hendra', 'Jl. Goa Gong No. 18, Jimbaran, Kuta Selatan', 200, NULL,
   '2026-12-27', '2027-04-30', '00000000-0000-4000-8000-000000000003', 'TERJADWAL')
ON CONFLICT (project_id) DO NOTHING;

-- Instance Progres Fase 1 otomatis aktif untuk Proyek Gatsu
INSERT INTO project_progress_instances (
  instance_id, project_id, progress_master_id, sequence_order, progress_name, started_at, due_date, status
) VALUES
  ('60000000-0000-4000-8000-000000000001', 'PRJ-2026-01', '40000000-0000-4000-8000-000000000001',
   1, 'Persiapan Lokasi', '2026-11-20', '2026-11-26', 'AKTIF')
ON CONFLICT (instance_id) DO NOTHING;

INSERT INTO project_task_checklists (
  checklist_id, instance_id, task_master_id, task_name, task_detail, tools_used, estimated_duration_days, is_done
) VALUES
  ('70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   'Pembersihan Lahan', 'Pembersihan semak, puing, dan perataan permukaan tanah area tapak bangunan.', 'Cangkul (5 Unit)', 2, TRUE),
  ('70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002',
   'Pemasangan Bouwplank', 'Penarikan benang as bangunan dan penentuan elevasi nol memakai waterpass laser.', 'Waterpass Laser Bosch (1 Unit)', 2, FALSE),
  ('70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003',
   'Galian Pondasi', 'Penggalian jalur pondasi batu kali & telapak sesuai gambar kerja struktur.', 'Cangkul (5 Unit)', 2, FALSE)
ON CONFLICT (checklist_id) DO NOTHING;

-- 6. Log Mutasi Aset & Material + Permintaan Approval Awal
INSERT INTO asset_movements (
  movement_id, batch_id, asset_id, movement_type, from_location, to_location,
  handed_by, received_by, confirmation_status, qty_moved, notes, created_at
) VALUES
  ('80000000-0000-4000-8000-000000000001', 'SJ-20261120-01', 'AST-WTP-001', 'KELUAR_PROYEK', 'Gudang Utama', 'Proyek Gatsu',
   'Raka Pratama', 'Pak Made', 'TERKONFIRMASI', 1, 'Pengiriman alat ukur bouwplank Proyek Gatsu', '2026-11-20T08:30:00+08:00'),
  ('80000000-0000-4000-8000-000000000002', 'SJ-20261126-01', 'AST-GRD-001', 'MASUK_SERVIS', 'Proyek Gatsu', 'Gudang Utama',
   'Pak Made', 'Raka Pratama', 'TERKONFIRMASI', 1, 'Kembali dari Proyek Gatsu kondisi motor terbakar', '2026-11-26T14:20:00+08:00')
ON CONFLICT (movement_id) DO NOTHING;

INSERT INTO asset_disposal_requests (
  request_id, asset_id, requested_status, requested_by, reason, approval_status
) VALUES
  ('90000000-0000-4000-8000-000000000001', 'AST-GRD-001', 'Dibuang', '00000000-0000-4000-8000-000000000002',
   'Angker & stator terbakar parah, biaya perbaikan melebihi unit baru.', 'PENDING')
ON CONFLICT (request_id) DO NOTHING;

INSERT INTO material_transactions (
  trx_id, batch_id, stock_id, material_id, trx_type, project_id, quantity, unit_price, pic_user_id, confirmation_status, notes, created_at
) VALUES
  ('91000000-0000-4000-8000-000000000001', 'SUP-20261120-01', '10000000-0000-4000-8000-000000000006', 'MAT-SMN-001',
   'MASUK_SUPPLIER', NULL, 50, 65000, '00000000-0000-4000-8000-000000000002', 'TERKONFIRMASI',
   'Masuk 50 Sak Semen Tiga Roda dari supplier', '2026-11-20T09:00:00+08:00'),
  ('91000000-0000-4000-8000-000000000002', 'SJ-20261125-02', '10000000-0000-4000-8000-000000000004', 'MAT-RSB-001',
   'KELUAR_PROYEK', 'PRJ-2026-01', 25, 1500, '00000000-0000-4000-8000-000000000002', 'TERKONFIRMASI',
   'Kirim 1 Pack (25 Biji) batu gerinda Resibon ke Proyek Gatsu', '2026-11-25T15:40:00+08:00')
ON CONFLICT (trx_id) DO NOTHING;
