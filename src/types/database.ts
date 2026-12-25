export type UserRole = 'OWNER' | 'ADMIN' | 'ADMIN_GUDANG' | 'MANDOR' | 'STAFF_RAB' | 'STAFF_KASKU';

export interface UserRecord {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  phone: string;
  password?: string;
  is_active: boolean;
  created_at: string;
  // Notulen 5: Security Question & password yang bisa ditampilkan (permintaan user)
  // Mode online: jawaban hanya ada di server (tabel gk_pertanyaan_keamanan). security_answer_* hanya dipakai mode lokal.
  security_question_1?: string | null;
  security_answer_1?: string | null;
  security_question_2?: string | null;
  security_answer_2?: string | null;
  password_display?: string | null;
  has_password?: boolean; // Mode online: password ada di Supabase Auth (tidak disimpan di data)
  has_set_security_questions?: boolean;
  // Notulen 6: izin lihat & input harga per akun ADMIN_GUDANG (default TRUE; hanya OWNER yang mengubah)
  can_view_prices?: boolean;
  // Notulen 7: preferensi ukuran font per user (SMALL 83,3%, NORMAL 91,7% = teks isi 11px, LARGE 115%, XLARGE 130%)
  font_scale?: FontScale;
  // Update 3 Des 2026 22:44: ukuran font per jenis perangkat (HP / Tablet / PC). Kosong = pakai font_scale.
  font_scale_by_device?: Partial<Record<DeviceClass, FontScale>> | null;
  // Notulen 8.1: preferensi tema per user (Users.theme_mode)
  theme_mode?: ThemeMode;
  // QA 11 Des 2026: kontras per jenis perangkat (HP / Tablet / PC). Kosong = Normal.
  contrast_by_device?: Partial<Record<DeviceClass, ContrastLevel>> | null;
  // 15 Des 2026: Skala UI (zoom seluruh tampilan) per jenis perangkat untuk monitor < 1920x1080. Kosong = 100%.
  ui_scale_by_device?: Partial<Record<DeviceClass, UiScale>> | null;
}

export type FontScale = 'SMALL' | 'NORMAL' | 'LARGE' | 'XLARGE';
/** Update 3 Des 2026 22:44: jenis perangkat menurut lebar layar (HP < 768px, Tablet 768–1279px, PC ≥ 1280px). */
export type DeviceClass = 'MOBILE' | 'TABLET' | 'DESKTOP';
/** Notulen 8.1: Mode Siang / Mode Malam / Otomatis mengikuti matahari terbit & terbenam. */
export type ThemeMode = 'LIGHT' | 'DARK' | 'AUTO_SUNRISE_SUNSET';
/** QA 11 Des 2026: tingkat kontras tampilan (Normal = bawaan). */
export type ContrastLevel = 'NORMAL' | 'HIGH' | 'MAX';
/** 15 Des 2026: Skala UI. AUTO = menyesuaikan ukuran jendela (acuan 1920x1080), angka = persen tetap. */
export type UiScale = 'AUTO' | 75 | 80 | 85 | 90 | 95 | 100;

// Notulen 5: Multi-Gudang
export interface WarehouseRecord {
  warehouse_id: string;
  warehouse_name: string; // UNIQUE — dipakai juga sebagai label lokasi barang (current_location / location_name)
  address: string | null;
  pic_name: string | null;
  is_default: boolean;
  created_at: string;
  // Notulen 11: link Google Maps (tombol Pin Lokasi di Detail Riwayat Mutasi → navigasi rute)
  google_maps_url?: string | null;
}

// Notulen 5: Master Posisi Akurat (GUDANG = per gudang, PROYEK = shared lintas proyek)
export type PositionScope = 'GUDANG' | 'PROYEK';
export interface AccuratePosition {
  position_id: string;
  scope_type: PositionScope;
  warehouse_id: string | null; // wajib untuk GUDANG, NULL untuk PROYEK
  position_name: string;
  created_at: string;
}

// Notulen 5: Riwayat Harga manual / eksternal (External_Price_References)
// Notulen 10: 'HARGA_AWAL' = entri dari menu Edit Harga Awal (Master Data › Master Barang)
/**
 * Update 4 Des 2026: penanda data hasil Impor (Excel/CSV/Google Sheet) atau dibuat cepat dari form lain.
 * Disimpan di record itu sendiri (ikut tersinkron di sync_records, tanpa migrasi SQL).
 */
export type ImportSourceKind = 'FILE' | 'GOOGLE_SHEET' | 'QUICK_CREATE';
export interface ImportInfo {
  batch_id: string;
  source: ImportSourceKind;
  /** nama file (.xlsx/.csv), link Google Sheet, atau asal form (mis. "Master Task: Pengecoran") */
  source_label: string;
  imported_at: string;
  imported_by: string | null;
  batch_created: number;
  batch_skipped: number;
  /** diisi saat data diubah manual setelah diimpor */
  edited_at?: string | null;
}

export type PriceSourceCategory = 'TRANSAKSI_MANUAL' | 'GOOGLE_SHEET' | 'EXCEL' | 'INTERNET' | 'HARGA_AWAL';
export type DiscountStatus = 'MEMBER_DISCOUNT' | 'NO_DISCOUNT' | 'UNKNOWN';
export interface PriceReference {
  ref_id: string;
  item_type: 'ASET' | 'MATERIAL';
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  price: number;
  store_name: string;
  price_date: string; // ISO timestamp / YYYY-MM-DD
  source_category: PriceSourceCategory;
  is_member_discount: boolean;
  discount_percent: number | null;
  discount_status: DiscountStatus;
  source_url: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  import_info?: ImportInfo | null;
}

export type ItemType = 'ASET' | 'MATERIAL';

export interface TaskMaster {
  task_master_id: string;
  task_name: string;
  task_detail: string | null;
  estimated_duration_days: number; // selalu dalam hari (dipakai semua perhitungan jadwal)
  scale_by_land_area: boolean;
  created_at: string;
  // Notulen 11: task hasil input manual dari Opname (filter "Input Manual" di Master Task)
  is_manual_opname_input?: boolean;
  manual_input_at?: string | null;
  merged_into_task_id?: string | null;
  // Notulen 8: satuan input Durasi Standar (data lama tanpa field = HARI)
  duration_unit?: DurationUnit;
  duration_value?: number;
  // Update 2 Des 2026 (PR Master Ruangan): dasar hitung luas pekerjaan untuk opname
  area_basis?: AreaBasis | null;
  // Update 3 Des 2026: Master Sub-Task (berurutan; is_parallel = boleh jalan bersamaan dengan sub-task sebelumnya)
  subtasks?: MasterSubTask[] | null;
  // LEGACY (Update 3 Des 2026): dependensi antar task. Sejak 4 Des 2026 diganti urutan/paralel di
  // Master Progres Kerja (ProgressTaskMapping.task_order + is_parallel). Data lama dibiarkan, tidak dipakai lagi.
  depends_on_task_ids?: string[] | null;
  // Update 3 Des 2026 21:00: Ruangan/Area (Master Ruangan & Area) tempat task dikerjakan (bisa > 1)
  room_master_ids?: string[] | null;
  import_info?: ImportInfo | null;
  /** Update 5 Des 2026: task diulang & diawasi per ruangan (Acian, Plesteran, Pengecatan, ...). undefined = default dari nama task. */
  repeat_per_room?: boolean | null;
}

export interface MasterSubTask {
  subtask_id: string;
  name: string;
  is_parallel?: boolean;
  // Update 3 Des 2026 21:00: tautan ke Master Sub-task global (sub-task reusable, nama unik)
  subtask_master_id?: string | null;
  // Update 3 Des 2026 21:00: Ruangan/Area (Master Ruangan & Area) tempat sub-task ini dikerjakan (bisa > 1)
  room_master_ids?: string[] | null;
}

/** Master Sub-task GLOBAL (nama unik, bisa dipakai di banyak Master Task). */
export interface SubtaskMaster {
  subtask_master_id: string;
  subtask_name: string;
  subtask_detail?: string | null;
  created_at: string;
  updated_at?: string | null;
}

/** Salinan sub-task di task proyek (punya status centang sendiri). */
export interface ProjectSubTask extends MasterSubTask {
  is_done: boolean;
  completed_at: string | null;
  completed_by: string | null;
}

/** Dasar hitung luas pekerjaan sebuah task (opname proyek). */
export type AreaBasis = 'LANTAI' | 'DINDING' | 'PLAFON' | 'METER_LARI' | 'LUAS_TANAH' | 'MANUAL';
export type WallSide = 'A' | 'B' | 'C' | 'D';

export type RoomKind = 'RUANGAN' | 'AREA';

/** Update 3 Des 2026 22:44: Master Lantai GLOBAL (Lantai 1, Lantai 2, Basement, Rooftop, ...), induk Ruangan & Area di proyek. */
export interface FloorMaster {
  floor_master_id: string;
  floor_name: string;
  sort_order: number; // urutan tampil (Basement di bawah Lantai 1, dst.)
  created_at: string;
}

/** Master Ruangan GLOBAL: hanya nama, bisa dipakai ulang di proyek lain. */
export interface RoomMaster {
  room_master_id: string;
  room_name: string;
  is_manual_input?: boolean;
  // Update 3 Des 2026: Master Area (pekerjaan luar ruangan: taman, kolam, ground tank, dek atap). Data lama = RUANGAN.
  kind?: RoomKind;
  created_at: string;
}

/**
 * Ruangan di sebuah proyek (ukuran per proyek). Sisi dinding: A & C = sisi panjang, B & D = sisi lebar.
 * openings_m2 = luas pintu/jendela per sisi (opsional) sebagai pengurang luas dinding.
 */
export interface ProjectRoom {
  project_room_id: string;
  project_id: string;
  room_master_id: string;
  room_name: string;
  length_m: number;
  width_m: number;
  height_m: number;
  openings_m2?: Partial<Record<WallSide, number>> | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  // Update 3 Des 2026: Area luar ruangan. height_m = kedalaman/tinggi (opsional);
  // manual_area_m2 = luas manual untuk bentuk tak beraturan (menggantikan P × L bila diisi).
  kind?: RoomKind;
  manual_area_m2?: number | null;
  // Update 3 Des 2026 22:44: lantai tempat ruangan/area ini (opsional; data lama = tanpa lantai)
  floor_master_id?: string | null;
  // Update 4 Des 2026 20:49: ruangan bentuk U/T/L = ruangan utama (P × L) ± potongan.
  segments?: RoomSegment[] | null;
  /** Keliling manual (m) untuk bentuk gabungan; menggantikan perkiraan otomatis bila diisi. */
  manual_perimeter_m?: number | null;
}

/** Potongan tambahan / pengurang ruangan (bentuk U, T, L). */
export interface RoomSegment {
  segment_id: string;
  op: 'ADD' | 'SUB';
  /** Panjang sisi yang menempel ke ruangan utama (m). */
  length_m: number;
  /** Lebar yang menonjol keluar (ADD) / masuk ke dalam (SUB) (m). */
  width_m: number;
  /** Khusus SUB: potongan di sudut (keliling tetap) atau di tengah sisi (keliling + 2 × lebar). */
  position?: 'SUDUT' | 'TENGAH' | null;
  label?: string | null;
}

/** Ruangan yang dikerjakan pada satu opname (disimpan di transaksi). */
export interface OpnameRoomEntry {
  project_room_id: string;
  room_name: string;
  sides: WallSide[]; // kosong = semua sisi / seluruh ruangan
  area: number; // m² (atau m untuk METER_LARI)
}

export type DurationUnit = 'HARI' | 'MINGGU' | 'BULAN';

export interface TaskMasterRequirement {
  task_req_id: string;
  task_master_id: string;
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  qty_required: number;
  unit: string;
}

export interface WorkProgressMaster {
  progress_master_id: string;
  sequence_order: number;
  progress_name: string;
  duration_days: number;
  description: string | null;
  created_at: string;
  import_info?: ImportInfo | null;
  /** Update 5 Des 2026: label Lantai fase (dari Master Lantai), mis. Fase 5 = Struktur Kolom Lantai 2. Opsional. */
  floor_master_id?: string | null;
}

export interface ProgressTaskMapping {
  mapping_id: string;
  progress_master_id: string;
  task_master_id: string;
  task_order: number;
  // Update 4 Des 2026: true = dikerjakan bareng task sebelumnya (nomor langkah sama). Task pertama selalu langkah 1.
  is_parallel?: boolean;
}

export interface ProgressMasterRequirement {
  req_master_id: string;
  progress_master_id: string;
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  // Update 4 Des 2026: jumlah tidak lagi diisi (tiap proyek beda luas). Data lama tetap tersimpan, tidak dipakai.
  qty_required: number;
  unit: string;
  // Update 4 Des 2026: kebutuhan langsung progres bisa "diinduk"-kan ke salah satu task di progres yang sama
  parent_task_master_id?: string | null;
}

export type ProjectStatus = 'TERJADWAL' | 'BERJALAN' | 'SELESAI';

export interface ProjectRecord {
  project_id: string;
  project_name: string;
  owner_name: string;
  address: string; // opsional (bisa string kosong)
  google_maps_link: string | null; // opsional
  land_area_m2: number | null;
  banner_photo_url: string | null;
  start_date: string;
  estimated_end_date: string | null;
  pic_mandor_id?: string | null; // legacy optional compatibility
  status: ProjectStatus;
  created_at: string;
  /**
   * QA 11 Des 2026: database proyek dipakai bersama semua aplikasi. Asal pembuatan proyek;
   * kosong = GUDANKU (data lama). Hapus proyek hanya boleh di aplikasi asalnya.
   */
  origin_app?: 'GUDANKU' | 'RABKU' | 'UPAHKU';
  /** Revisi 25 Des 2026: kecamatan (Denpasar & Badung). Kosong = ditebak dari alamat (lihat projectFacets.ts). */
  district?: string | null;
  /** Revisi 25 Des 2026: jumlah lantai rumah. Kosong = dari denah RAB. */
  storeys?: number | null;
  /** Revisi 25 Des 2026: pembuat proyek & rolenya. Buatan STAFF_RAB = Access Permission selalu Public. */
  created_by?: string | null;
  created_role?: UserRole | null;
}

// DITUNDA = fase berikutnya yang sempat dibuka lalu dikembalikan lewat "Ulangi Progress" (centang task tetap tersimpan)
export type ProgressInstanceStatus = 'AKTIF' | 'MENUNGGU_KONFIRMASI_OWNER' | 'SELESAI' | 'DITUNDA';

export interface ProjectProgressInstance {
  instance_id: string;
  project_id: string;
  progress_master_id: string;
  sequence_order: number;
  progress_name: string;
  started_at: string;
  due_date: string;
  status: ProgressInstanceStatus;
  owner_confirmed_at: string | null;
}

export interface ProjectTaskChecklist {
  checklist_id: string;
  instance_id: string;
  task_master_id: string;
  task_name: string;
  task_detail: string | null;
  tools_used: string | null;
  estimated_duration_days: number;
  scale_by_land_area?: boolean;
  is_done: boolean;
  completed_at: string | null;
  completed_by: string | null;
  // Update 3 Des 2026: sub-task & dependensi (disalin dari Master Task saat fase dibuat, bisa diedit per proyek)
  subtasks?: ProjectSubTask[] | null;
  depends_on_task_ids?: string[] | null; // LEGACY: tidak dipakai lagi sejak 4 Des 2026 (urutan dari Master Progres Kerja)
  added_mid_phase?: boolean; // ditambahkan saat progres sudah berjalan
  // Update 3 Des 2026 21:00: Ruangan/Area task (disalin dari Master Task, bisa diubah per proyek)
  room_master_ids?: string[] | null;
  // Update 5 Des 2026: pengawasan per ruangan (task selesai bila semua ruangan sudah dicentang)
  repeat_per_room?: boolean | null;
  room_checks?: ProjectTaskRoomCheck[] | null;
}

/** Update 5 Des 2026: centang satu ruangan proyek pada task "Ulangi per Ruangan". */
export interface ProjectTaskRoomCheck {
  project_room_id: string;
  is_done: boolean;
  completed_at: string | null;
  completed_by: string | null;
}

export type AssetStatus = 'Sehat' | 'Rusak' | 'Dibuang' | 'Hilang';

export interface AssetRecord {
  asset_id: string; // Master SKU ID, e.g. MSN-TGR-500, ALT-BSC-001
  asset_name: string;
  size: string;
  qty_total: number;
  purchase_date: string;
  qty_damaged: number;
  service_date: string | null;
  status: AssetStatus | 'Servis';
  last_location: string;
  previous_location: string | null;
  last_carrier: string | null;
  category: string;
  purchase_price: number;
  damage_detail: string | null;
  photo_url: string | null;
  updated_at: string;
  // Notulen 3: Alat Stand-by Proyek (mewarisi Master_Categories.is_default_standby saat SKU dibuat)
  is_project_standby?: boolean;
  category_id?: string | null;
  // Notulen 5: Recycle Bin (Super Delete) & data dummy QA
  is_archived?: boolean;
  archived_at?: string | null;
  is_dummy?: boolean;
  // Notulen 9: Aset bertipe Set (1 ID = 1 set lengkap) + skala satuan dari Master Skala Satuan
  is_set?: boolean;
  set_contents?: string | null; // rincian isi kelengkapan, misal "1x Mesin Bor, 2x Baterai, 1x Charger"
  unit_scale_id?: string | null;
  // Notulen 10: Harga Awal (Master Data › Master Barang › Edit Harga Awal) — ikut tercatat di Riwayat Harga
  initial_price?: number;
  initial_price_date?: string | null;
  // Update 2 Des 2026 15:15: SKU hasil Lepas Induk barang Isi Kelengkapan Set (nama dinormalkan, misal "kabel massa").
  // Barang dengan nama sama yang lepas berikutnya masuk ke SKU ini juga.
  set_origin_name?: string | null;
  import_info?: ImportInfo | null;
}

export interface AssetUnit {
  unit_id: string; // 1 ID = 1 fisik barang, e.g. TGRORG500-01, BSCNVY001
  asset_id: string; // FK -> AssetRecord.asset_id (Master SKU)
  color: string;
  condition_status: AssetStatus;
  arrival_status: 'Normal' | 'Baru Tiba';
  current_location: string; // 'Gudang Utama' or project_name
  previous_location: string | null;
  last_carrier: string | null;
  damage_detail: string | null;
  service_date: string | null;
  purchase_date: string;
  purchase_price: number;
  photo_url: string | null;
  // Notulen 8.1: foto kerusakan dari "Catat Rusak" (media NON-produk, retensi 24 jam setelah dilihat Owner)
  damage_photo_url?: string | null;
  // Notulen 11: asal foto unit — UPLOAD (foto asli diunggah) / SAMPLE (foto sampel saat input). Kosong = data lama.
  photo_source?: 'UPLOAD' | 'SAMPLE' | null;
  updated_at: string;
  // Notulen 3 & 4: S/N opsional per unit + Nama Toko / Supplier (riwayat harga per unit)
  serial_number?: string | null;
  supplier_name?: string | null;
  entry_source?: EntrySource | null; // Update 3 Des 2026: Sumber Barang
  // Notulen 5
  is_dummy?: boolean;
  warehouse_id?: string | null; // terisi bila unit berada di gudang
  position_detail?: string | null; // Posisi Akurat
  // Notulen 6: unit sedang "Dalam Perjalanan" (current_location = TRANSIT) menunggu Cross-Check Bongkar Muat
  transit_batch_id?: string | null;
  transit_destination?: string | null;
  transit_position?: string | null;
  // Notulen 8: perbaikan diajukan ADMIN_GUDANG, menunggu ACC OWNER (unit tetap 'Rusak' sampai di-ACC).
  // UI menampilkan status sementara "Menunggu ACC Servis" bila field ini terisi.
  repair_pending_id?: string | null;
  // Notulen 9: Super Delete per unit (hanya unit Hilang / Dibuang) → Recycle Bin. Riwayat tetap tersimpan.
  is_archived?: boolean;
  archived_at?: string | null;
  // Update 2 Des 2026: status per barang di dalam Unit Set (isi kelengkapan SKU Set), key = UnitSetItem.key.
  // Barang yang belum pernah diubah dianggap 'Sehat'. Riwayat perubahan di set_item_log (maks 50 terbaru).
  set_item_status?: Record<string, UnitSetItemState> | null;
  set_item_log?: UnitSetItemLog[] | null;
  // Update 2 Des 2026 (b): unit Consumable yang dimasukkan ke Unit Set unit lain (misal Mata Bor → Mesin Drill).
  // Unit ini tidak tampil sendiri di SKU Aset; statusnya di set disimpan di set_item_status unit induk (key "unit:<id>").
  parent_set_unit_id?: string | null;
  // Update 2 Des 2026 12:51: Lepas Induk — induk terakhir, alasan (Tidak butuh / Rusak / Hilang / lainnya) & waktu.
  set_detached_from?: string | null;
  set_detached_reason?: string | null;
  set_detached_at?: string | null;
  // Dependensi: unit ini bergantung pada unit / Unit Set lain (misal Mata Bor → Mesin Drill)
  dependency_unit_ids?: string[] | null;
  // Update 2 Des 2026 15:15: barang Isi Kelengkapan Set (key teks, misal "kabel massa#1") yang sudah dilepas
  // dari unit induk ini dan menjadi unit aset sendiri. Hanya berlaku untuk unit induk ini.
  set_removed_keys?: string[] | null;
  // Update 2 Des 2026 21:19: riwayat Edit Harga / Input Harga Awal Beli unit (seperti data inflasi), terbaru di depan.
  price_log?: UnitPriceLog[] | null;
  // Update 2 Des 2026 21:21: riwayat Edit Spesifikasi / Ukuran (unit pindah ke SKU dengan ukuran baru)
  spec_log?: UnitSpecLog[] | null;
  // Update 2 Des 2026 20:52: Merk unit (khusus kategori Consumables). Tidak memecah SKU; bisa dicari di search bar Aset.
  brand?: string | null;
}

export interface UnitSpecLog {
  from_sku: string;
  to_sku: string;
  from_size: string;
  to_size: string;
  at: string;
  by: string;
}

export interface UnitPriceLog {
  from_price: number;
  to_price: number;
  from_date: string | null;
  to_date: string | null;
  at: string;
  by: string; // user_id
}

export type UnitSetItemStatus = 'Sehat' | 'Rusak' | 'Servis' | 'Dibuang';

export interface UnitSetItemState {
  status: UnitSetItemStatus;
  updated_at: string;
  updated_by: string | null;
}

export interface UnitSetItemLog {
  key: string;
  label: string;
  from: UnitSetItemStatus;
  to: UnitSetItemStatus;
  at: string;
  by: string | null;
}

export type AssetMovementType =
  | 'KELUAR_PROYEK'
  | 'KEMBALI_GUDANG'
  | 'TRANSFER_PROYEK'
  | 'MASUK_SERVIS'
  | 'SELESAI_SERVIS'
  | 'HAPUS_ASET'
  | 'MASUK_SUPPLIER'
  | 'TRANSFER_GUDANG';

export type CrosscheckStatus = 'MENUNGGU_CROSSCHECK' | 'SESUAI' | 'SELISIH';
export type ConfirmationStatus = 'MENUNGGU_KONFIRMASI' | 'TERKONFIRMASI';
export type MutationDirection = 'MASUK' | 'KELUAR' | 'REFUND';

export interface AssetMovement {
  movement_id: string;
  batch_id: string | null;
  asset_id: string;
  unit_id?: string | null;
  direction?: MutationDirection;
  movement_type: AssetMovementType;
  from_location: string;
  to_location: string;
  handed_by: string; // UI label: Dihitung Oleh
  received_by: string; // UI label: Pembawa Barang
  confirmation_status: ConfirmationStatus;
  qty_moved: number;
  evidence_photo_url: string | null;
  signature_url: string | null;
  notes: string | null;
  created_at: string;
  // Notulen 6: hasil Cross-Check Bongkar Muat per item (unit aset: 1 / 0)
  crosscheck_status?: CrosscheckStatus;
  qty_sent?: number;
  qty_received_good?: number;
  qty_missing?: number;
  qty_damaged?: number;
  po_item_id?: string | null;
  // Notulen 11: Posisi Akurat di lokasi tujuan, diedit dari Detail Riwayat Mutasi
  accurate_position_id?: string | null;
  accurate_position_name?: string | null;
}

export interface AssetDisposalRequest {
  request_id: string;
  asset_id: string;
  unit_id?: string | null;
  requested_status: 'Dibuang' | 'Hilang';
  requested_by: string;
  reason: string;
  evidence_photo_url: string | null;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approved_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

// Notulen 9: satuan beli fleksibel dari Master Skala Satuan (Kubik, Botol, Kaleng, Pail, Kg, Set, ...).
// 4 nilai lama tetap dikenali; string lain diperbolehkan.
export type PurchaseUnit = 'Box' | 'Dus' | 'Sak' | 'Pickup' | (string & {});
export type RemainingUnit = 'Pack' | 'Biji' | 'Dus' | 'Box' | 'Sak' | 'Pickup';
export type MaterialStatus = 'Sehat' | 'Stok Menipis' | 'Sebagian Rusak' | 'Dibuang' | 'Hilang';

export interface MaterialRecord {
  material_id: string;
  material_name: string;
  size: string;
  purchase_unit: PurchaseUnit;
  packs_per_box: number;
  pcs_per_pack: number;
  qty_initial_purchased: number;
  total_pcs_initial: number;
  qty_remaining: number;
  remaining_unit: RemainingUnit;
  purchase_date: string;
  qty_damaged: number;
  service_date: string | null;
  status: MaterialStatus;
  project_location: string;
  category: string;
  color_motif: string | null;
  motif_photo_url: string | null;
  // Notulen 11: asal foto material — UPLOAD / SAMPLE. Kosong = data lama.
  photo_source?: 'UPLOAD' | 'SAMPLE' | null;
  min_stock_alert: number;
  harga_beli_terakhir: number;
  updated_at: string;
  // Notulen 3 & 4
  is_fifo?: boolean; // Metode FIFO (material bisa mengeras / kedaluwarsa)
  factory_code?: string | null; // Kode Pabrik / Kode Keramik / Motif (pembeda ID material)
  category_id?: string | null;
  // Notulen 9: skala satuan berjenjang (nilai dari master, tetap bisa diedit per barang/merk/toko).
  // Tingkat 1 = purchase_unit; tingkat 2 = level_2_unit (isi = packs_per_box); tingkat 3 = level_3_unit
  // (isi = pcs_per_pack, disalin juga ke conv_2_to_3). Data lama tanpa field: "Pack" & "Biji".
  unit_scale_id?: string | null;
  level_2_unit?: string | null;
  level_3_unit?: string | null;
  conv_2_to_3?: number | null;
  custom_conversion_note?: string | null; // misal "1 Botol = 0,5 Liter" (konversi pecahan / catatan toko)
  // Notulen 9: Super Delete Master Material berstok 0 → Recycle Bin
  is_archived?: boolean;
  archived_at?: string | null;
  // Notulen 10: Harga Awal (Master Data › Master Barang › Edit Harga Awal) — ikut tercatat di Riwayat Harga
  initial_price?: number;
  initial_price_date?: string | null;
  /** Update 5 Des 2026 (RaB.Ku Daftar Belanja): lama pesan sampai barang datang, dalam hari. Kosong = 1 hari. */
  lead_time_days?: number | null;
  import_info?: ImportInfo | null;
  /** Update 10 Des 2026: konversi tidak pasti (hebel, kayu): stok dihitung di satuan terkecil, Masuk Suplier isi dua satuan. */
  uncertain_conversion?: boolean | null;
}

/** Notulen 9: Master_Unit_Scales — templat satuan beli & konversi berjenjang (1–3 tingkat). */
export type UnitScaleScope = 'MATERIAL' | 'ASET';
export interface MasterUnitScale {
  scale_id: string; // UUID
  scale_name: string; // UNIQUE
  item_scope: UnitScaleScope;
  level_1_unit: string;
  level_2_unit: string | null;
  default_l1_to_l2: number | null;
  level_3_unit: string | null;
  default_l2_to_l3: number | null;
  notes: string | null;
  created_at: string;
  // Notulen 10: daftar satuan bebas untuk skala "Manual" (Box, Sak, Pickup, Batang, Lembar, ...)
  custom_units?: string[] | null;
  /** Update 10 Des 2026: "Konversi tidak pasti — hitung nyata saat datang" (hebel Kubik → Biji). */
  uncertain_conversion?: boolean | null;
}

export interface MaterialStock {
  stock_id: string;
  material_id: string;
  stock_source: 'STOK_BARU' | 'SISA_PROYEK';
  origin_project_id: string | null;
  location_name?: string; // 'Gudang Utama' atau nama proyek
  rack_location: string;
  qty_available: number;
  updated_at: string;
  // Notulen 4: setiap penambahan material = 1 batch terpisah
  entry_date?: string; // Tanggal Masuk (YYYY-MM-DD) — dasar urutan FIFO
  purchase_price?: number; // Harga beli per Satuan Beli pada batch ini
  supplier_name?: string | null; // Nama Toko / Supplier
  entry_source?: EntrySource | null; // Update 3 Des 2026: Sumber Barang
  position_detail?: string | null; // Posisi Akurat (misal "di gudang bagian depan")
  qty_received?: number; // Jumlah awal batch (satuan dasar)
  received_at?: string; // Timestamp batch dicatat (badge "Stok Baru" 24 jam)
  warehouse_id?: string | null; // Notulen 5: terisi bila batch berada di gudang
  // Notulen 6: jumlah yang masih "Dalam Perjalanan" (belum masuk qty_available sampai Cross-Check)
  qty_in_transit?: number;
  transit_batch_id?: string | null;
  // Update 10 Des 2026 (Skala di Masuk Suplier): satuan & jumlah yang diketik di nota, plus jumlah
  // satuan tingkat 1 nyata untuk barang "hitung nyata saat datang" (hebel: 10 Kubik = 832 Biji).
  input_unit?: string | null;
  input_qty?: number | null;
  l1_qty?: number | null;
}

export type MaterialTrxType =
  | 'MASUK_SUPPLIER'
  | 'KELUAR_PROYEK'
  | 'RETUR_SISA_PROYEK'
  | 'PENYESUAIAN_OPNAME'
  | 'TRANSFER_GUDANG'
  | 'OPNAME_PROYEK'; // opname saldo material di proyek (wajib terkait task berjalan)

export interface MaterialTransaction {
  trx_id: string;
  batch_id: string | null;
  stock_id: string;
  material_id: string;
  direction?: MutationDirection;
  trx_type: MaterialTrxType;
  project_id: string | null;
  quantity: number;
  unit_price: number;
  pic_user_id: string;
  confirmation_status: ConfirmationStatus;
  document_photo_url: string | null;
  signature_url: string | null;
  notes: string | null;
  created_at: string;
  // Notulen 6: hasil Cross-Check Bongkar Muat per item (satuan dasar)
  crosscheck_status?: CrosscheckStatus;
  qty_sent?: number;
  qty_received_good?: number;
  qty_missing?: number;
  qty_damaged?: number;
  po_item_id?: string | null;
  // Opname material di proyek: task berjalan yang memakai material ini
  task_checklist_id?: string | null;
  task_name?: string | null;
  // Notulen 11: Posisi Akurat di lokasi tujuan, diedit dari Detail Riwayat Mutasi
  accurate_position_id?: string | null;
  accurate_position_name?: string | null;
  // Notulen 11: opname proyek dengan task input manual (aturan task berjalan OFF)
  task_master_id?: string | null;
  // Update 2 Des 2026: luas area yang dikerjakan saat opname proyek (Panjang x Lebar, meter) — database untuk RaB.Ku
  area_length_m?: number | null;
  area_width_m?: number | null;
  area_m2?: number | null;
  // Update 2 Des 2026: kalimat pemakaian opname proyek ("4 Lembar telah digunakan untuk melakukan ...")
  usage_note?: string | null;
  // PR Master Ruangan: ruangan yang dikerjakan + dasar hitung luas + total luas/panjang
  area_basis?: AreaBasis | null;
  opname_rooms?: OpnameRoomEntry[] | null;
  work_area_total?: number | null;
  // Update 3 Des 2026: stok sebelum & sesudah opname (satuan dasar) — sorotan Riwayat Mutasi & Riwayat Opname
  qty_before?: number | null;
  qty_after?: number | null;
  // Update 10 Des 2026 (Skala di Masuk Suplier): lihat MaterialStock.input_unit / input_qty / l1_qty
  input_unit?: string | null;
  input_qty?: number | null;
  l1_qty?: number | null;
  // Update 10 Des 2026: Edit Nama Task opname (nama lama, siapa & kapan diubah)
  task_renamed_from?: string | null;
  task_renamed_by?: string | null;
  task_renamed_at?: string | null;
  // Update 16 Des 2026: Edit Jumlah opname (perlu TTD Owner/Admin) — riwayat perubahan jumlah
  qty_edits?: OpnameQtyEdit[] | null;
}

/** Update 16 Des 2026: satu perubahan jumlah opname (Stok Setelah) beserta TTD penyetuju. */
export interface OpnameQtyEdit {
  from_after: number;
  to_after: number;
  reason: string;
  edited_by: string;
  approved_by: string;
  signature_url: string;
  at: string;
}

export interface SuratJalanBatch {
  batch_id: string;
  batch_type: 'KELUAR_PROYEK' | 'RETUR_PROYEK' | 'MASUK_SUPPLIER' | 'TRANSFER_PROYEK' | 'TRANSFER_GUDANG';
  origin_location?: string | null; // Notulen 5: lokasi asal (gudang / proyek)
  destination_location?: string | null; // Notulen 5: lokasi tujuan (gudang / proyek)
  direction?: MutationDirection;
  items_summary?: string | null;
  project_id: string | null;
  handed_by: string; // Dihitung Oleh
  received_by: string; // Pembawa Barang
  asset_count: number;
  material_count: number;
  total_units_moved: number;
  confirmation_status: ConfirmationStatus;
  evidence_photo_url: string | null;
  signature_url: string | null;
  notes: string | null;
  created_at: string;
  // Notulen 6: Cross-Check Bongkar Muat di lokasi tujuan. Batch lama (tanpa field) = sudah selesai.
  crosscheck_status?: CrosscheckStatus;
  crosscheck_pic_name?: string | null;
  crosscheck_verified_by?: string | null;
  crosscheck_photo_url?: string | null;
  crosscheck_notes?: string | null;
  crosscheck_at?: string | null;
  po_id?: string | null; // Masuk Suplier yang ditautkan ke PO
  invoice_number?: string | null; // No. nota / invoice supplier (3-way matching)
  // Update 3 Des 2026: Sumber Barang saat Tambah Aset/Material (judul notifikasi). Kosong = data lama / Masuk Suplier.
  entry_source?: EntrySource | null;
}

/** Update 3 Des 2026: Sumber Barang di Tambah Aset/Material. */
export type EntrySource = 'PEMBELIAN_BARU' | 'STOK_AWAL' | 'SUPLIER';

export type CategoryType = 'ASET' | 'MATERIAL';

export interface MasterCategory {
  category_id: string;
  category_name: string;
  category_type: CategoryType;
  prefix_code: string; // 3 huruf, UNIQUE, dikunci setelah disimpan
  is_default_standby: boolean;
  auto_keywords: string; // dipisah koma
  rack_note: string | null;
  created_at: string;
}

export interface AssetRepairRecord {
  repair_id: string;
  unit_id: string;
  asset_id: string;
  receipt_photo_url: string; // Foto/Dokumen Nota Pembelian Part
  proof_video_url: string; // Bukti Video alat kembali sehat
  repair_place: string; // Nama Tempat Perbaikan / Pembelian Part
  repair_cost: number;
  notes: string | null;
  repaired_by: string;
  created_at: string;
  // Notulen 8: alur ACC servis (data lama tanpa field = APPROVED)
  approval_status?: RepairApprovalStatus;
  submitted_by?: string | null; // user_id pengaju
  approved_by?: string | null; // user_id OWNER yang ACC / menolak
  approved_at?: string | null;
  rejection_note?: string | null;
}

export type RepairApprovalStatus = 'MENUNGGU_ACC_OWNER' | 'APPROVED' | 'REJECTED';

export interface ProjectUnitRequest {
  request_id: string;
  project_id: string;
  asset_id: string;
  qty_extra: number;
  note: string | null;
  requested_by: string;
  status: 'AKTIF' | 'DIBATALKAN';
  created_at: string;
}

export interface OfflineSyncQueueItem {
  queue_id: string;
  action_type: string;
  summary: string;
  operations: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }>;
  status: 'PENDING' | 'SYNCED_LOCAL' | 'SYNCED_SUPABASE' | 'ERROR';
  attempts: number;
  last_error: string | null;
  created_at: string;
  synced_at: string | null;
}

export interface AppMetaEntry {
  key: string;
  value: string | boolean;
}

export interface AppDatabaseSnapshot {
  users: UserRecord[];
  task_masters: TaskMaster[];
  task_master_requirements: TaskMasterRequirement[];
  work_progress_masters: WorkProgressMaster[];
  progress_task_mappings: ProgressTaskMapping[];
  progress_master_requirements: ProgressMasterRequirement[];
  projects: ProjectRecord[];
  project_progress_instances: ProjectProgressInstance[];
  project_task_checklists: ProjectTaskChecklist[];
  assets: AssetRecord[];
  asset_units: AssetUnit[];
  asset_movements: AssetMovement[];
  asset_disposal_requests: AssetDisposalRequest[];
  materials: MaterialRecord[];
  material_stocks: MaterialStock[];
  material_transactions: MaterialTransaction[];
  surat_jalan_batches: SuratJalanBatch[];
  offline_sync_queue: OfflineSyncQueueItem[];
  master_categories: MasterCategory[];
  asset_repairs: AssetRepairRecord[];
  project_unit_requests: ProjectUnitRequest[];
  warehouses: WarehouseRecord[];
  accurate_positions: AccuratePosition[];
  price_references: PriceReference[];
  // Notulen 6
  proc_suppliers: ProcSupplier[];
  proc_purchase_requests: ProcPurchaseRequest[];
  proc_pr_items: ProcPrItem[];
  proc_purchase_orders: ProcPurchaseOrder[];
  proc_po_items: ProcPoItem[];
  proc_po_receipt_links: ProcPoReceiptLink[];
  unloading_discrepancies: UnloadingDiscrepancy[];
  // Notulen 8.1
  media_retention_logs: MediaRetentionLog[];
  // Notulen 9
  master_unit_scales: MasterUnitScale[];
  // PR Master Ruangan
  room_masters: RoomMaster[];
  project_rooms: ProjectRoom[];
  // Update 3 Des 2026 21:00
  subtask_masters: SubtaskMaster[];
  floor_masters: FloorMaster[];
  meta: Record<string, string | boolean>;
}

/** Notulen 8.1: kategori media NON-produk yang terhapus otomatis 24 jam setelah dilihat/diunduh OWNER. */
export type MediaCategory =
  | 'NOTA_PEMBELIAN'
  | 'BUKTI_SERVIS'
  | 'VIDEO_SERVIS'
  | 'BUKTI_MUTASI'
  | 'BUKTI_CROSSCHECK'
  | 'FOTO_RUSAK';

/** Notulen 8.1: Media_Retention_Logs (Foto Produk SKU/Material TIDAK pernah dicatat di sini). */
export interface MediaRetentionLog {
  media_id: string; // UUID
  bucket_name: string; // 'inline' = data URL di dalam record; selain itu nama bucket Supabase Storage
  file_path: string; // unik: '<source_table>/<source_record_id>/<source_column>' atau path di bucket
  public_url: string | null; // URL storage (null untuk media inline)
  media_category: MediaCategory;
  source_table: string;
  source_record_id: string;
  source_column: string;
  owner_first_viewed_at: string | null;
  scheduled_delete_at: string | null;
  is_deleted: boolean;
  deleted_at?: string | null;
  last_viewed_by?: string | null;
  created_at: string;
}

export interface DeduplicatedRequirement {
  key: string;
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  qty_required: number;
  unit: string;
  sources: string[];
}

export interface ProjectRequirementStatus extends DeduplicatedRequirement {
  qty_at_project: number;
  is_fulfilled: boolean;
  // TERSEDIA_DI_PROYEK = unit Sehat SKU tsb sudah ada di proyek (Smart Stock Check, tidak memicu Urgent)
  urgency_status: 'URGENT' | 'TERPENUHI' | 'TERSEDIA_DI_PROYEK';
  qty_extra_requested?: number;
  is_standby?: boolean;
}

export interface IdleReturnSuggestion {
  key: string;
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  qty_at_project: number;
  unit: string;
  project_id: string;
  project_name: string;
  reason: string;
}

// Mode Online: antrean kunci record yang berubah di HP ini & belum terkirim ke Supabase (sync_records).
export interface SyncOutboxEntry {
  key: string; // `${table}|${row_id}`
  table_name: string;
  row_id: string;
  queued_at: string;
}

// ============================================================================
// Notulen 6: Modul Pembelian (/pembelian) — referensi langsung ke master existing
// ============================================================================
export type PaymentType = 'TUNAI' | 'TRANSFER_LANGSUNG' | 'TEMPO';

export interface ProcSupplier {
  supplier_id: string;
  supplier_name: string;
  pic_name: string | null;
  whatsapp_phone: string | null;
  default_payment_type: PaymentType;
  default_tempo_days: number;
  bank_info: string | null;
  address: string | null;
  created_at: string;
}

export type PrStatus = 'MENUNGGU_OWNER' | 'DISETUJUI' | 'DITOLAK' | 'JADI_PO';
export interface ProcPurchaseRequest {
  pr_id: string;
  pr_number: string; // UNIQUE
  project_id: string | null;
  source_type: 'URGENT_GUDANG' | 'MANUAL';
  requested_by: string; // users.user_id
  status: PrStatus;
  needed_date: string | null;
  notes: string | null;
  created_at: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export interface ProcPrItem {
  pr_item_id: string;
  pr_id: string;
  item_type: ItemType;
  material_id: string | null;
  sku_id: string | null; // assets.asset_id
  custom_item_name: string | null;
  qty_requested: number;
  unit: string;
}

export type PoStatus = 'DRAFT' | 'DIKIRIM' | 'DITERIMA_SEBAGIAN' | 'SELESAI' | 'DIBATALKAN';
export interface ProcPurchaseOrder {
  po_id: string;
  po_number: string; // UNIQUE
  pr_id: string | null;
  supplier_id: string;
  project_id: string | null;
  delivery_warehouse_id: string | null;
  payment_method: PaymentType;
  tempo_days: number;
  due_date: string | null;
  grand_total: number;
  status: PoStatus;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface ProcPoItem {
  po_item_id: string;
  po_id: string;
  material_id: string | null;
  sku_id: string | null;
  item_name: string;
  qty_ordered: number; // Material: Satuan Beli; Aset: Unit
  qty_received: number;
  agreed_unit_price: number;
}

export interface ProcPoReceiptLink {
  link_id: string;
  po_id: string;
  po_item_id: string;
  surat_jalan_code: string; // surat_jalan_batches.batch_id
  qty_received: number;
  invoice_number: string | null;
  invoice_photo_url: string | null;
  matching_status: 'SESUAI' | 'SELISIH';
  created_at: string;
}

export type DiscrepancyType = 'KURANG_KIRIM' | 'RUSAK_SAAT_BONGKAR';
export interface UnloadingDiscrepancy {
  discrepancy_id: string;
  mutation_id: string; // surat_jalan_batches.batch_id
  po_id: string | null;
  item_type: ItemType;
  sku_id: string | null;
  unit_id: string | null;
  material_id: string | null;
  discrepancy_type: DiscrepancyType;
  qty_expected: number;
  qty_actual_good: number;
  qty_variance: number;
  photo_url: string | null;
  notes: string | null;
  is_resolved_by_owner: boolean;
  resolved_at?: string | null;
  resolved_note?: string | null;
  created_at: string;
}
