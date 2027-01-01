/**
 * RaB.Ku (/rab) — tipe data Modul 1 (RAB Notulen 01–04).
 * Sama persis dengan tabel di supabase/migration_rab_notulen1.sql. Di aplikasi disimpan di Dexie v8
 * (tabel rab_*) dan dicerminkan ke sync_records (OWNER-only lewat RLS).
 */

export type RabStatus = 'DRAFT' | 'LOCKED';
export type RapMode = 'CEPAT' | 'RINCI';
/** Stabilo baris: FIX hijau, PERKIRAAN kuning, CEK_HARGA merah. */
export type HighlightStatus = 'FIX' | 'PERKIRAAN' | 'CEK_HARGA';
export type CostCategory = 'MATERIAL' | 'ALAT' | 'UPAH' | 'SUBKON';
export type WorkMasterSource = 'EXCEL_IMPORT' | 'PROJECT_RAB';
export type AddendumStatus = 'DRAFT' | 'APPROVED';
export type AddendumChangeType = 'TAMBAH' | 'KURANG';
/**
 * Jenis baris lembar RAB ala Excel (Update 5 Des 2026): judul Bagian (A, B, C), Sub-bagian (A.1),
 * Item pekerjaan, dan baris Catatan. Data lama tanpa row_type = ITEM.
 */
export type RabRowType = 'BAGIAN' | 'SUB' | 'ITEM' | 'CATATAN';

export interface RabHeader {
  id: string;
  project_id: string;
  rab_code: string;
  revision_no: number;
  revision_label: string | null;
  is_active_revision: boolean;
  status: RabStatus;
  /** Dana cadangan tak terduga (%) — HANYA sisi modal RAP, tidak pernah tampil ke klien. */
  contingency_pct: number;
  enable_management_fee: boolean;
  management_fee_pct: number;
  enable_ppn: boolean;
  ppn_pct: number;
  client_target_price: number | null;
  discount_mode_a_enabled: boolean;
  discount_mode_b_amount: number;
  notes: string | null;
  locked_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Lokal (tidak ada kolom SQL): fase yang dikonfirmasi Owner "memang tidak dikerjakan" saat Pre-Lock. */
  skipped_phase_ids?: string[];
  /**
   * Lokal (tidak ada kolom SQL): 1 = baris sudah diurutkan sebagai satu lembar global ala Excel
   * (sort_order berlaku untuk seluruh RAB, bukan per tab fase). Data lama dikonversi saat dibuka.
   */
  sheet_layout?: 1;
  /** Lokal: model ruangan & ukuran (Tahap 2) untuk volume otomatis. Ikut tersalin ke revisi baru. */
  site?: RabSiteModel;
  /** Waktu denah (site) terakhir diubah; kosong di data sebelum 25 Des 2026. */
  site_at?: string;
  /**
   * Lokal (Tahap 4): centang "sudah dibeli" Daftar Belanja, kunci = `${faseId|-}|m:${material_id}` atau
   * `|n:${nama}|${satuan}`. Boleh diubah setelah LOCKED (operasional, bukan angka kontrak). Bahan untuk
   * aplikasi keuangan nanti.
   */
  shopping_checked?: Record<string, { at: string; by: string | null; qty: number; unit: string; cost: number }>;
  /** Menu Belanja (lokal): harga & jumlah yang diisi pengguna, kunci = `${nama}|${satuan}`. Bukan angka RAB. */
  buy_sheet?: RabBuySheet;
  /**
   * QA 11 Des 2026 (lokal): versi/draft. Semua header satu proyek = versi yang bisa diedit (Kunci RAB &
   * Simpan Revisi Baru dihapus). `revision_label` = nama versi inputan user. `approved_at` = versi
   * ditandai disetujui (tampil di kartu Dashboard; Addendum aktif). RAB LOCKED lama dianggap disetujui.
   */
  approved_at?: string | null;
  /** QA 11 Des 2026: waktu terakhir tombol Simpan ditekan (badge Tersimpan / Belum disimpan). */
  saved_at?: string | null;
  /** QA 11 Des 2026: tab lembar (Tab 1 = default, id 'main'). Baris memakai RabWorkItem.tab_id. */
  tabs?: RabSheetTab[];
  /** Batch 26 (lokal): isian surat penawaran klien (kop, termin, syarat). Bukan angka RAB, jadi boleh diubah di versi Disetujui. */
  offer?: RabOffer;
}

/** `unit` = satuan beli harga itu; `src` = asal harga, mis. "WhatsApp toko". */
export interface RabBuyPrice {
  price: number;
  unit: string;
  src?: string;
  at: string;
}
export interface RabBuySheet {
  price?: Record<string, RabBuyPrice>;
  qty?: Record<string, number>;
}

/** Batch 26: isian PDF penawaran klien. Kosong = memakai bawaan. */
export interface RabOffer {
  company?: RabOfferCompany;
  number?: string;
  /** Kepada Yth. Kosong = pemilik proyek. */
  to?: string;
  subject?: string;
  /** Masa berlaku penawaran & lama pekerjaan (hari). */
  valid_days?: number;
  work_days?: number;
  /** LENGKAP = lampiran rincian tiap pekerjaan; kosong = ringkas per Bagian. */
  detail?: 'LENGKAP';
  terms?: RabOfferTerm[];
  bank?: string;
  notes?: string;
  signer?: string;
  signer_role?: string;
}
export interface RabOfferCompany {
  name?: string;
  address?: string;
  /** Telepon, email, dll. dalam satu baris. */
  contact?: string;
  /** Logo kecil (data URL PNG). */
  logo?: string;
}
export interface RabOfferTerm {
  label: string;
  pct: number;
}

export interface RabSheetTab {
  id: string;
  name: string;
}

/** Sisi dinding ruangan: Luar (2 muka), Dempet ruang (bata dibagi 2), Dempet tetangga (1 muka). */
/** TERBUKA = dinding dihapus karena ruangan menyatu dengan ruangan sebelah (tanpa bata/plester). */
export type WallSide = 'LUAR' | 'DEMPET_RUANG' | 'DEMPET_TETANGGA' | 'TERBUKA';

export interface RabUnitType {
  id: string;
  name: string;
  /** Jumlah unit kembar (rumah deret). Volume ruangan dikali angka ini. */
  count: number;
}

/**
 * Revisi 10 Des malam: Area yang memakai tampilan, fitur & pengaturan Ruangan (Area = ruangan + setting Area).
 * Hitungan RAB Area tetap lewat pekerjaan Area (rabExterior/rabAreaStruct) + dinding sisi yang tidak Tanpa Dinding.
 */
export interface RabRoomArea {
  kind: RabAreaKind;
  roof?: GarageRoof;
  glass_w?: number;
  glass_h?: number;
  opts?: RabAreaOpts;
}

export interface RabRoom {
  /** Revisi 20 Des: Balok Lantai untuk dak di atas ruangan ini (balok di puncak dinding ruangan). false = OFF; kosong = ON. */
  slab_beam?: boolean;
  /** Update 23 Des: nomor sisi yang Balok Lantainya dimatikan sendiri-sendiri (ruangan tetap ON). Kosong = semua sisi berbalok. */
  slab_beam_off?: number[];
  /** Revisi 20 Des: warna cat dinding (mode 3D Dicat). */
  paint?: RabRoomPaint;
  id: string;
  /** Revisi 10 Des malam: diisi = ruangan ini adalah Area (sub-tab Area). Kosong = ruangan biasa. */
  area?: RabRoomArea;
  /** Toggle View: sembunyikan dari kanvas/pratinjau (dan ekspor). Hanya tampilan, hitungan tetap. */
  view_hidden?: boolean;
  /** Toggle View: sembunyikan dari ekspor PDF/DXF saja. */
  export_hidden?: boolean;
  name: string;
  /** Nomor lantai (1, 2, ...) atau null bila satu lantai. */
  floor: number | null;
  unit_type_id: string | null;
  /** Panjang (m) = sisi kanan & kiri. */
  length: number;
  /** Lebar (m) = sisi depan & belakang. */
  width: number;
  /** Tinggi dinding (m). */
  height: number;
  /**
   * Urutan: depan, kanan, belakang, kiri (4 sisi). Notulen 02 T3b: ruangan banyak sisi (poly N titik, N ≠ 4)
   * punya N sisi; sisi ke-i = Pi → P(i+1).
   */
  sides: WallSide[];
  /** Data lama: jumlah pintu/jendela ukuran bawaan. Diganti `openings` sejak tipe bukaan. */
  doors: number;
  windows: number;
  /** Bukaan per tipe (pintu/jendela dengan ukuran masing-masing). Kosong = pakai doors/windows lama. */
  openings?: RabRoomOpening[];
  /** Segmen dinding yang dihapus/dibuka di tiap sisi (rentang relatif 0..panjang sisi dalam m). */
  open_segments?: Partial<Record<number, [number, number][]>>;
  /** Tinggi bukaan tanpa pintu per sisi (m dari lantai) untuk sisi/ruas yang dibuka. Kosong = terbuka penuh (rabOpenHead). */
  open_head?: Record<number, number>;
  /** Ada dak beton di atas ruangan? Kosong = otomatis (ada lantai di atasnya & bukan balkon). */
  slab?: boolean;
  /** Putaran ruangan di denah (derajat, searah jarum jam, poros di tengah ruangan). Kosong/0 = tidak diputar (Tahap 3). */
  rot?: number;
  /**
   * Bentuk bebas 4 titik sudut (m, relatif x/y, sebelum diputar) untuk sisi miring / tidak siku (Tahap 3).
   * Urutan P0 depan-kiri, P1 depan-kanan, P2 belakang-kanan, P3 belakang-kiri. Kosong = kotak lebar × panjang.
   */
  poly?: [number, number][];
  /** Revisi 14 Des: radius sudut per titik (indeks titik poligon → 0..100 %). Kosong = sudut tajam (data lama). */
  corner_r?: Record<number, number>;
  /** Revisi 14 Des: Dinding Tambahan yang memanjangkan sisi ruangan (dak tidak ikut bertambah). Kosong = tidak ada. */
  extra_walls?: RabExtraWall[];
  /** Update 22 Des: lampu ruangan (tab Kelistrikan). */
  lamps?: RabLampGroup[];
  /** Update 22 Des: saklar, stopkontak, Rumah MCB & meteran di dinding ruangan ini. */
  elec?: RabElecDevice[];
  /** Revisi 15 Des: rooftop tambahan di lantai Rooftop (atap sendiri). Kosong = bukan rooftop tambahan. */
  roof?: RabRoof;
  /** Revisi 15 Des: tinggi dinding/parapet per sisi (m) — rooftop. Kosong = tinggi ruangan. */
  side_h?: Record<number, number>;
  /** Update 22 Des malam: bentuk dinding per sisi (diedit di 3D): titik [sepanjang sisi 0..1, tinggi 0..1; minus = di bawah lantai]. */
  wall_shape?: Partial<Record<number, [number, number][]>>;
  /** Lisplang beton di sisi dak ruangan ini (lihat rabLisplang.ts). Kosong = ikut pengaturan lantai. */
  lisp?: Partial<Record<number, RabLispSide>>;
  /** Bidang roster di dinding, Dinding Tambahan & parapet ruangan ini. */
  rosters?: RabRosterPanel[];
  /** Ornamen arch di muka dinding ruangan. */
  arches?: RabArch[];
  /** Kaca mati sudut di titik sudut ruangan ini (lihat rabCornerGlass.ts). */
  corner_glass?: RabCornerGlass[];
  /** Revisi 15 Des: ruangan di lantai Rooftop (ruang jemur, santai, dll.) beratap ringan. */
  top_roof?: { material: TopRoofMaterial; space?: 'INDOOR' | 'SEMI' | 'OUTDOOR' };
  /** DWG Notulen 01 T3: id ruangan induk bila ini Ruang Ekstra yang digabung (Merge). Kosong = berdiri sendiri. */
  merged_into_id?: string | null;
  /**
   * DWG Notulen 01 T3: poligon Dak Ruangan Dalam terpisah dari dinding (titik berlabel, meter relatif x/y ruangan).
   * Kosong = dak mengikuti kotak/poligon ruangan.
   */
  inner_slab_polygon?: { k: string; x: number; y: number }[];
  /** Void (lubang di dak ruangan): poligon relatif x/y ruangan. Luas dak = dak ruangan - void. Kosong = perilaku lama. */
  voids?: RabVoid[];
  /** Revisi 10 Des malam: "Sisi Terbuka" (sisi tetap TERBUKA untuk hitungan dinding) + railing/parapet/kaca. */
  open_edges?: Record<number, RabEdgeFinish>;
  /** Revisi 10 Des malam: railing di tepi garis luar dak (inner_slab_polygon) yang menghadap void. */
  dak_rail?: Record<number, RabEdgeFinish>;
  /** Posisi di denah (m): pojok kiri-belakang. Kosong = ditata otomatis. */
  x?: number;
  y?: number;
  /**
   * Notulen 02 revisi 4: peil lantai ruangan terhadap ±0,00 (m, negatif = lebih rendah, mis. −0,50).
   * Kosong/0 = sejajar ±0,00 (perilaku lama).
   */
  peil?: number;
  /** Lantai miring (garasi): sisi bibir luar + peil di bibir itu (m). Peil berubah linear dari sisi dalam ke bibir. */
  peil_slope?: {
    side: number;
    lip: number;
    /** QA 18 Des: titik tumpu kelandaian (tetap saat beda tinggi diubah): bibir, tengah, atau sisi terjauh (bawaan). */
    anchor?: 'LIP' | 'MID' | 'FAR';
    /**
     * Revisi 20 Des: anchor point awal kelandaian — garis melintang sejajar sisi bibir, berjarak `start` m dari bibir.
     * Antara bibir dan garis ini lantai miring; di seberangnya datar di peil ruangan. Kosong = sisi terjauh (miring penuh).
     */
    start?: number;
    /**
     * Revisi 20 Des: acuan `start` (perataan anchor): LIP = jarak dari sisi bibir (bawaan), FAR = jarak dari sisi
     * seberang, MID = geser dari tengah (+ ke arah sisi seberang). Posisi tetap ikut acuan saat ukuran ruangan berubah.
     */
    start_ref?: 'LIP' | 'MID' | 'FAR';
  };
  /** Penahan tanah per sisi untuk ruangan yang lebih rendah. */
  retain?: RabRetainSide[];
  /**
   * Revisi 20 Des: sisi (indeks) yang sloof perbatasannya dengan ruangan lain (peil berbeda) ikut turun ke elevasi
   * ruangan rendah ini. Kosong = sloof perbatasan tetap di elevasi ruangan yang lebih tinggi.
   */
  sloof_drop?: number[];
  /** Revisi 20 Des: elevasi atas sloof di sisi bibir lantai miring (m relatif ±0,00 ruangan, ≤ 0). Kosong = ikut bibir. */
  sloof_lip?: number;
  /** Hitung galian tanah ruangan rendah (luas × kedalaman rata-rata). Kosong = ya. */
  peil_galian?: boolean;
  /** Update 10 Des: milik unit berbeda ke-k (hasil "Jadikan Unit Berbeda"). Kosong = unit asli. */
  unit_k?: number;
  /** Revisi 17 Des: pasangan lantai/keramik (tebal dari dak). Kosong = jenis bawaan proyek. */
  floor_finish?: RabRoomFloorFinish;
  /** Batch 22: keramik ruangan ini. Kosong = ikut keramik rumah (RabSiteModel.floor_tile). */
  floor_tile?: RabFloorTile;
  /** 31 Des: keramik dinding ruangan ini sendiri. Kosong = kamar mandi ikut RabSiteModel.wall_tile, ruangan lain tanpa keramik dinding. */
  wall_tile?: RabWallTile;
  /** Kamar mandi ini sengaja tanpa keramik dinding. */
  wall_tile_off?: boolean;
  /** 29 Des: Area berlantai rumput (menggantikan keramik). `h` = tinggi helai, `t` = tebal tanah subur (m); kosong = bawaan jenisnya. */
  floor_grass?: { mat: 'GAJAH_MINI' | 'JEPANG' | 'SINTETIS'; h?: number; t?: number; color?: string };
  /** Revisi 17 Des: Ceiling Clearance (cm) = jarak bawah balok induk ke plafon. Kosong = 0 (plafon di bawah balok). */
  ceiling_cm?: number;
  /** Update 22 Des malam #2: true = tidak ikut Ceiling Clearance universal (RabSiteModel.universal). */
  ceiling_free?: boolean;
  /** Update 22 Des malam #2: warna cat plafon level dasar (#rrggbb). Kosong = putih. */
  ceil_color?: string;
  /** Update 22 Des malam #2: level plafon tambahan (dual / triple level). Yang lebih akhir menang bila bertumpuk. */
  ceil_levels?: RabCeilLevel[];
  /** Update 22 Des malam #2: LED strip putih / RGB. */
  leds?: RabLedStrip[];
  /** Batch 21: panel kisi kayu & rak dinding. */
  wall_decor?: RabWallDecor[];
  /** Kamar mandi: shower screen kaca, niche (ceruk) dinding, dan tinggi waterproofing dinding (lihat rabBath.ts). */
  screens?: RabShowerScreen[];
  niches?: RabWallNiche[];
  /** Tinggi waterproofing dinding dari lantai (cm): semua sisi & per sisi. Kosong = tinggi naik dinding proyek. */
  wp?: { cm?: number; sides?: Record<number, number> };
}

/** Batch 21: SLAT = panel kisi kayu, SHELF = rak dinding. Kosong = ukuran bawaan. */
/** Sisi kotak shower screen dilihat dari dinding tempatnya: L = awal sisi, F = depan, R = akhir sisi. */
export type ScreenEdge = 'L' | 'F' | 'R';
/** Shower screen kaca: kotak w (sepanjang dinding) × d (keluar dinding). Sisi yang menempel dinding otomatis tanpa kaca. */
export interface RabShowerScreen {
  id: string;
  side: number;
  /** Tepi kotak dari titik awal as sisi (m). */
  off: number;
  w: number;
  d: number;
  /** Tinggi kaca (m). Kosong = 2,0. */
  h?: number;
  /** Sisi yang sengaja dibiarkan tanpa kaca (walk-in). */
  open?: ScreenEdge[];
  /** Pintu di salah satu sisi: s = jarak dari ujung kiri sisi itu (m). slide = pintu geser. */
  door?: { on: ScreenEdge; s: number; w: number; slide?: boolean };
  /** Tebal kaca (mm). Kosong = 8. */
  mm?: number;
  glass?: 'BENING' | 'BURAM';
  /** Warna profil & engsel. Kosong = hitam. */
  frame?: string;
  /** Tanggul lantai di bawah kaca (cm). Kosong = tanpa. */
  curb?: number;
}
/** Niche (ceruk) di dinding: off & z = tepi kiri & bawah (m). */
export interface RabWallNiche {
  id: string;
  side: number;
  off: number;
  z: number;
  w: number;
  h: number;
  /** Kedalaman (m). Kosong = 0,09. */
  deep?: number;
  /** Jumlah ambalan di dalamnya. */
  n?: number;
  color?: string;
}

export interface RabWallDecor {
  id: string;
  kind: 'SLAT' | 'SHELF';
  /** Indeks sisi ruangan. */
  side: number;
  /** Jarak dari titik awal sisi (as dinding) & lebar benda di dinding (m). */
  off?: number;
  len?: number;
  /** Tepi bawah dari lantai ruangan & tinggi (m). */
  z?: number;
  h?: number;
  /** Tebal panel / dalam rak (m). */
  depth?: number;
  /** Warna kayu (#rrggbb). */
  color?: string;
  /** SLAT: lebar kisi & sela (m). */
  slat_w?: number;
  slat_gap?: number;
  /** SHELF: jumlah papan & tegakan di kedua ujung. */
  n?: number;
  box?: boolean;
  /** LED: garis tegak di sela kisi (n garis) / di bawah tiap papan rak. Kosong = tanpa LED. */
  led?: Pick<RabLedStrip, 'rgb' | 'watt' | 'kelvin' | 'kelvin_free' | 'watt_free' | 'n'>;
}

/** LEVEL = tepi level plafon, WALL_TOP = pertemuan dinding & plafon, WALL_H = mendatar di dinding, WALL_V = tegak di dinding. */
export type RabLedPlace = 'LEVEL' | 'WALL_TOP' | 'WALL_H' | 'WALL_V';

export interface RabLedStrip {
  id: string;
  place: RabLedPlace;
  /** LEVEL: id level plafon. */
  level?: string;
  /** WALL_TOP: sisi yang dipasangi. Kosong = semua sisi berdinding. */
  sides?: number[];
  /** WALL_H / WALL_V: indeks sisi ruangan. */
  side?: number;
  /** Jarak dari titik awal sisi (as dinding) ke awal strip / garis tegak pertama (m). Kosong = penuh / di tengah. */
  off?: number;
  /** Elevasi dari lantai ruangan: WALL_H = strip, WALL_V = ujung bawah (m). */
  z?: number;
  /** WALL_H: panjang; WALL_V: tinggi (m). Kosong = penuh. */
  len?: number;
  /** WALL_V: jumlah garis & jarak antar-garis (m). */
  n?: number;
  gap?: number;
  /** WALL_H: cahaya ke atas (bawaan ke bawah). */
  up?: boolean;
  /** RGB: warna cahaya (#rrggbb). Kosong = LED putih memakai Kelvin. */
  rgb?: string;
  /** Daya per meter (W). Kosong = 10. */
  watt?: number;
  kelvin?: number;
  kelvin_free?: boolean;
  /** true = tidak ikut watt universal. */
  watt_free?: boolean;
}

/** RING = bingkai keliling, ISLAND = pulau tengah, SIDE = sepanjang satu sisi, FREE = dots. */
export type RabCeilLevelKind = 'RING' | 'ISLAND' | 'SIDE' | 'FREE';

/** Update 22 Des malam #2: satu level plafon di ruangan. */
export interface RabCeilLevel {
  id: string;
  kind: RabCeilLevelKind;
  /** Selisih dari level dasar (cm): + = turun, − = naik (paling tinggi sampai bawah balok). */
  drop_cm: number;
  /** RING/SIDE: lebar; ISLAND: jarak dari dinding (m, dari muka dalam dinding). Kosong = 0,5. */
  w?: number;
  /** SIDE: indeks sisi ruangan. */
  side?: number;
  /** FREE: dots relatif pojok kotak pembatas ruangan (m), sama dengan void & lampu. */
  pts?: [number, number][];
  /** Warna cat bidang datar & sisi tegak. Kosong = warna level dasar / warna bidang datarnya. */
  color?: string;
  side_color?: string;
}

export type RetainKind = 'SLOOF' | 'BETON' | 'BATU_KALI';

/** Penahan tanah di sisi ke-`side` ruangan rendah. Tinggi = beda peil rata-rata dua ujung sisi. */
export interface RabRetainSide {
  side: number;
  kind: RetainKind;
  /** Lebar (m) untuk SLOOF/BETON. Kosong = lebar sloof struktur / 0,20 m. */
  w?: number;
  /** Lebar atas & bawah batu kali (m). Kosong = 0,30 / 0,60. */
  w_top?: number;
  w_bot?: number;
}

export type SwingHand = 'LEFT' | 'RIGHT';
export type SwingDir = 'IN' | 'OUT';
export type DoorVariant = 'SWING' | 'SLIDING' | 'BARN' | 'DOUBLE_SWING' | 'PIVOT' | 'BIFOLD' | 'SECTIONAL' | 'SECT_SIDE' | 'ROLLING' | 'TILT' | 'CANOPY';
/** 28 Des: tampilan panel Pintu Garasi Indoor. */
export type GaragePanel = 'POLOS' | 'GARIS' | 'KOTAK' | 'KOTAK_JENDELA' | 'KACA' | 'PAPAN';
export type WindowVariant = 'STANDARD' | 'SWING_H' | 'SWING_V' | 'DOUBLE_SWING' | 'CUSTOM';

/** 28 Des (jendela kustom): jenis satu kotak kaca. */
export type PaneKind = 'MATI' | 'SWING' | 'ATAS' | 'BAWAH' | 'POROS_V' | 'POROS_H' | 'LIPAT' | 'GESER';
/**
 * Susunan kaca jendela kustom, dilihat dari DALAM ruangan. Ber-`k` = dibagi (X = kiri ke kanan, Z = atas ke bawah);
 * tanpa `k` = satu kaca. `s` = ukuran searah pembagian induknya (m); bila jumlahnya beda dari ukuran tipe, dipakai sebagai perbandingan.
 */
export interface RabPane {
  s?: number;
  d?: 'X' | 'Z';
  k?: readonly RabPane[];
  v?: PaneKind;
  /** Sisi engsel (SWING, LIPAT) atau arah geser (GESER). */
  hand?: SwingHand;
  dir?: SwingDir;
  /** Desainer Panel: isian bagian ini (hanya di RabPanelDesign.root). */
  f?: RabPanelFill;
}

export type PanelFillKind = 'BILAH' | 'PAPAN' | 'PLAT' | 'PERFORASI' | 'LASER' | 'KACA' | 'KOSONG';
export type LaserMotif = 'DAUN' | 'BINTANG' | 'SEGITIGA' | 'HEKSAGON' | 'GARIS' | 'GELOMBANG' | 'LINGKARAN';
export type PanelMat = 'BESI' | 'ALUMINIUM' | 'KAYU' | 'WPC';
/** Isian satu bagian panel. Ukuran dalam meter; kosong = bawaan jenisnya (lihat rabPanel.ts). */
export interface RabPanelFill {
  k: PanelFillKind;
  mat?: PanelMat;
  color?: string;
  /** Arah bilah/papan: H = mendatar, V = tegak. */
  dir?: 'H' | 'V';
  /** Lebar bilah/papan, ukuran lubang perforasi, atau ukuran motif cutting laser. */
  w?: number;
  /** Celah antar bilah, atau sisa plat di antara lubang (perforasi, cutting laser). */
  gap?: number;
  /** Kaca buram. */
  frost?: boolean;
  /** 28 Des: motif & tebal plat (mm) cutting laser. */
  motif?: LaserMotif;
  mm?: number;
  /** 28 Des: tali air & bevel (hanya isian PLAT). */
  groove?: RabGroove;
}

/** Garis bebas tali air: dots dalam pecahan bidang bagiannya (x dari kiri dilihat dari luar, z dari bawah, 0..1). */
export interface RabGrooveLine {
  pts: readonly { x: number; z: number }[];
  closed?: boolean;
}
/** 28 Des: tali air & bevel; susunan & nama mengikuti spesifikasi grooveConfig dari Fariz. Ukuran dalam mm, sudut dalam derajat. */
export interface RabGroove {
  /** POLA = berulang menurut layoutAndArray; BEBAS = garis dari `lines`; OFF = disimpan tetapi tidak dipakai. */
  mode: 'OFF' | 'POLA' | 'BEBAS';
  /** bevelAngle diukur dari garis tegak lurus muka panel. */
  profile: { type: 'U_GROOVE' | 'V_GROOVE' | 'TRAPEZOID'; width: number; depth: number; bevelAngle: number; cornerRadius: number };
  spanAndCaps: { lengthMode: 'FULL' | 'CUSTOM'; customLength: number; endCapStyle: 'FLAT' | 'TAPERED' };
  layoutAndArray: {
    orientation: 'HORIZONTAL' | 'VERTICAL' | 'DIAGONAL';
    diagonalAngle: number;
    /** Diagonal dicerminkan di tengah bidang. */
    chevron?: boolean;
    distributionMode: 'FIXED_SPACING' | 'EQUAL_DIVISION';
    spacing: number;
    count: number;
    edgeMargin: number;
    alignment: 'START' | 'CENTER' | 'END';
    /** Geseran pola: X ke kanan, Y ke bawah. */
    offsetX: number;
    offsetY: number;
  };
  visual: { innerColor: string };
  lines?: readonly RabGrooveLine[];
  /** false = hanya di muka luar. */
  both?: boolean;
}

/** 28 Des: Desainer Panel. Rangka hollow yang dibagi bebas, tiap bagian punya isian sendiri. Dilihat dari LUAR. */
export interface RabPanelDesign {
  /** Desain disimpan tetapi tidak dipakai (kembali ke tampilan standar). */
  off?: true;
  root: RabPane;
  /** Rangka: muka × dalam (m), tebal dinding hollow (mm). */
  frame: { w: number; d: number; mm: number; mat: 'BESI' | 'ALUMINIUM' | 'KAYU'; color: string; /** Rangka di dalam daun: muka daun rata, rangkanya tidak terlihat. */ flush?: boolean; /** 28 Des: garis luar bebas (dots), pecahan lebar & tinggi bukaan 0..1 (x dari kiri dilihat dari luar, z dari bawah). Kosong = kotak. */ pts?: readonly { x: number; z: number }[] };
}

/** Gagang pintu: LEVER (tuas), KNOB (bulat), PULL (batang tarik), SMART (kunci digital). NONE = pintu ini tanpa gagang. */
export type DoorHandleKind = 'LEVER' | 'KNOB' | 'PULL' | 'SMART';
export interface RabDoorHandle {
  kind: DoorHandleKind | 'NONE';
  /** Warna (hex). Kosong = hitam doff. */
  color?: string;
  /** Tinggi tengah gagang dari bawah daun (m). Kosong = 1,05. */
  h?: number;
  /** PULL: panjang batang (m). Kosong = 0,6. */
  len?: number;
  /** PULL: batang pipih, bukan bulat. */
  flat?: true;
}

/** Pengaturan posisi & arah per unit bukaan di sepanjang dindingnya. */
export interface RabOpeningPlacement {
  /** Jarak dari titik awal dinding ke tepi luar kusen terdekat (m). Kosong = auto-center. */
  offset?: number;
  /** Mirror arah ayun kiri/kanan (atau arah geser pintu geser). */
  hand?: SwingHand;
  /** Arah ayun ke dalam atau ke luar ruangan. */
  dir?: SwingDir;
  /** Revisi 17 Des: Topian / kanopi beton di atas bukaan ini (hanya di dinding Luar). */
  topian?: RabTopian;
  /** Revisi 17 Des: elevasi sisi bawah jendela ini dari lantai jadi (m). Kosong = ikut tipe jendela. */
  sill?: number;
  /** 28 Des: grup jendela di dinding ini. Letaknya berurutan mulai dari anggota pertama, berjarak `gap` (m, −0,05 = satu kusen bersama). */
  group?: string;
  gap?: number;
  /** Revisi 22 Des #2 (pagar, 29 Des juga pintu garasi): elevasi kaki dari ±0,00 lantainya (m). Kosong = otomatis rata lantai miring. */
  elev?: number;
  /** Gagang pintu unit ini sendiri; dipakai bila universalnya mati atau `handle_free` (diputus dari universal). */
  handle?: RabDoorHandle;
  handle_free?: true;
}

/** Bukaan di ruangan. side = sisi tempat bukaan (0 depan, 1 kanan, 2 belakang, 3 kiri). */
export interface RabRoomOpening {
  type_id: string;
  count: number;
  side?: number;
  /** Penempatan & arah tiap unit bukaan (indeks 0..count-1). */
  placements?: RabOpeningPlacement[];
}

/** Revisi 10 Des malam: furnitur bergambar & meja beton (berpusat di x,y; P = w, L = l). */
export type FurnitureKind = 'KASUR_110' | 'KASUR_120' | 'KASUR_180' | 'SOFA_1' | 'SOFA_PANJANG' | 'MEJA_BUNDAR' | 'MEJA_PANJANG' | 'MEJA_KOTAK' | 'WC' | 'KOMPOR' | 'SINK_DAPUR' | 'MEJA_BETON' | 'DINDING_MEJA' | 'ASET' | 'WASTAFEL' | 'SHOWER' | 'KRAN' | 'TOWER_AIR' | 'KRAN_WC' | 'WATER_HEATER';
/** Alat dinding yang elevasinya bisa diatur universal. */
export type RabFixtureZKind = 'KRAN' | 'SHOWER' | 'KRAN_WC' | 'WATER_HEATER';
/** Bagian jaringan pipa otomatis yang ukurannya bisa diatur. */
export type RabPipePart = 'SUPPLY' | 'MAIN' | 'BRANCH' | 'WC' | 'FLOOR_DRAIN' | 'WASTAFEL';

export interface RabFurniture {
  id: string;
  kind: FurnitureKind;
  floor: number | null;
  x: number;
  y: number;
  rot?: number;
  w?: number;
  l?: number;
  /** Meja beton: tebal pelat (m), bawaan 0,08. */
  t?: number;
  /** Dinding meja beton: tinggi (m), bawaan 0,85. */
  h?: number;
  /** Jenis ASET: id aset Master Finishing. */
  asset_id?: string;
  /** Pemipaan: elevasi pasang di dinding dari lantai (m), untuk kran, shower, kran WC & water heater. Kosong = bawaan. */
  z?: number;
  /** Elevasi diputus dari elevasi universal. */
  z_free?: boolean;
  /** Revisi 15 Des: TOWER_AIR kapasitas (liter): 100/250/300/500/750/1000. */
  vol?: number;
}

/** Revisi 10 Des malam: finishing tepi terbuka/void. */
export type EdgeFinishKind = 'GUARDRAIL' | 'PARAPET' | 'KACA';
export interface RabEdgeFinish {
  kind: EdgeFinishKind;
  /** Tinggi (m): guardrail & kaca (bawaan 1,0) · parapet = T. */
  h?: number;
  /** Revisi 15 Des: tinggi khusus tepi ini (menimpa tinggi tipe railing), mis. T per sisi rooftop. */
  h_custom?: number;
  /** Parapet: lebar L (m), bawaan 0,15. */
  w?: number;
  /** Kaca: tebal (mm), bawaan 10. */
  mm?: number;
  /** Geser dari awal tepi (m) & panjang (m). Kosong = sepanjang tepi. */
  from?: number;
  len?: number;
  /** Revisi 11 Des: tipe railing (site.railing_types). Ada = jenis & ukuran diambil dari tipe. Kosong = data lama (pakai field sendiri). */
  type_id?: string;
  /** Revisi 16 Des: parapet dari pasangan bata (DINDING: bata + plester/aci 2 muka + atas) atau BETON (P×L×T seperti kolom/balok). Kosong = tipe / DINDING. */
  pmat?: ParapetMat;
}

/** Revisi 16 Des: material parapet. */
export type ParapetMat = 'DINDING' | 'BETON';

/** Revisi 11 Des: tipe railing (data di tab Finishing, dipilih per tepi di Edit Ruangan seperti tipe pintu/jendela). */
export interface RabRailingType {
  id: string;
  code: string;
  name: string;
  kind: EdgeFinishKind;
  /** Tinggi (m). Parapet = T. */
  h?: number;
  /** Parapet: lebar L (m). */
  w?: number;
  /** Kaca: tebal (mm). */
  mm?: number;
  /** Revisi 16 Des: material bawaan parapet tipe ini. Kosong = DINDING. */
  pmat?: ParapetMat;
}

/** Notulen 02 (B): PAGAR (pagar besi/railing) & ROSTER dipasang di dinding ruangan seperti jendela. */
export type OpeningKind = 'PINTU' | 'JENDELA' | 'PAGAR' | 'ROSTER';

/** Tipe bukaan, mis. P1 Pintu utama 90×220, J1 Jendela 120×120. */
export interface RabOpeningType {
  id: string;
  code: string;
  kind: OpeningKind;
  name: string;
  width: number;
  height: number;
  /**
   * Varian pintu: SWING (ayun) atau SLIDING (geser). Default SWING.
   * DWG Notulen 01 T4: BARN (geser menggantung; posisi daun lewat swing_dir: IN = di dalam ruangan, OUT = di luar),
   * DOUBLE_SWING (dua daun ayun), PIVOT (satu daun, engsel tertanam di frame atas-bawah),
   * BIFOLD (27 Des: dua pasang daun lipat, masing-masing melipat ke kusennya).
   */
  door_variant?: DoorVariant;
  /**
   * 28 Des: terisi = Pintu Garasi Indoor (kind tetap PINTU), isinya tampilan panel. door_variant tambahannya: SECTIONAL (naik lalu
   * masuk ke rel plafon), SECT_SIDE (membelok ke samping), ROLLING (menggulung), TILT / CANOPY (satu daun terangkat).
   */
  garage?: GaragePanel;
  /** Varian jendela: STANDARD (3 garis), SWING_H (swing horizontal stackable), SWING_V (top-hung), DOUBLE_SWING (dua daun, engsel di sisi samping; T4). */
  window_variant?: WindowVariant;
  /** 28 Des: susunan kaca untuk window_variant CUSTOM. */
  panes?: RabPane;
  /** 28 Des: posisi pisah daun: bagian daun KIRI dilihat dari LUAR (0..1); kosong = sama lebar. Lihat rabLeaves.ts. */
  split?: number;
  /** 28 Des: Desainer Panel (pagar, pintu, pintu garasi). Ada & tidak `off` = daun digambar dan dihitung dari desain ini; mat & color hanya untuk kusen. */
  panel?: RabPanelDesign;
  /** Jumlah daun untuk jendela SWING_H (1 = single, 2 = double, dst.). Default 1. */
  leaf_count?: number;
  /** Arah default swing/mirror untuk tipe ini. */
  swing_hand?: SwingHand;
  swing_dir?: SwingDir;
  /** Revisi 15 Des: jendela mepet lantai (kusen bawah di lantai) → memotong plint seperti pintu. */
  to_floor?: boolean;
  /** Revisi 17 Des (jendela/roster): elevasi sisi bawah bolongan dari lantai jadi (m). Kosong = sejajar ambang atas pintu. */
  sill?: number;
  /**
   * Revisi 20 Des: material kusen/daun. Pintu & jendela: KAYU (bawaan) / ALUMINIUM (warna hanya hitam/putih; pintu
   * aluminium berkaca di tengah). Pagar: BESI (bawaan) / KAYU / ALUMINIUM.
   */
  mat?: 'KAYU' | 'ALUMINIUM' | 'BESI';
  /** Revisi 20 Des: warna kusen/daun (hex). Aluminium: '#1f2937' (hitam) atau '#f8fafc' (putih). Kosong = warna bawaan. */
  color?: string;
  /** 28 Des: warna daun pintu/jendela bila berbeda dari kusennya (aturan warnanya sama dengan `color`). Kosong = ikut warna kusen. */
  leaf_color?: string;
  /** Revisi 20 Des: desain pintu dari Master Data (Desain Pintu) — foto dipakai sebagai muka daun di 3D Realistis. */
  design_id?: string;
}

/** Revisi 20 Des: warna cat dinding ruangan (muka dalam). all = semua sisi; sides = per sisi (kunci = indeks sisi). */
export interface RabRoomPaint {
  all?: string;
  sides?: Record<string, string>;
  /**
   * Update 22 Des: cat dinding parapet. in = muka dalam & puncak, out = muka luar; kunci '*' = semua parapet ruangan ini,
   * atau `SRC|vid|idx` tepi parapet (lihat parapetPaintKey). Kosong = muka dalam ikut cat sisi ruangan, muka luar ikut cat luar.
   */
  parapet?: { in?: Record<string, string>; out?: Record<string, string> };
  /** Update 22 Des malam: cat muka LUAR per sisi (kunci = indeks sisi), terlepas dari cat luar bangunan. Kosong = ikut cat luar. */
  ext?: Record<string, string>;
  /** Batch 23: sisi (indeks) yang diputus dari cat dalam universal (RabSiteModel.universal.paint_in). */
  in_free?: number[];
  /**
   * Batch 23: balok tampak & dak yang diputus dari cat universalnya, per sisi. beam_in = muka balok yang menghadap ke ruangan
   * ini, beam = muka luar balok, slab = tepi dak lantai ruangan ini, slab_under = bawah daknya (kantilever).
   * Berlaku setelah RabSiteModel.paint_parts; sebelumnya balok & dak ikut warna dinding di sisinya.
   */
  beam_in?: Record<string, string>;
  beam?: Record<string, string>;
  slab?: Record<string, string>;
  slab_under?: string;
}

/** Revisi 17 Des: Topian (sun shading / kanopi beton / cantilever slab) di atas pintu/jendela pada dinding Luar. */
export interface RabTopian {
  /** Lebar keluar dari muka dinding (m). */
  depth: number;
  /** Tebal pelat (m). Kosong = 0,08. */
  t?: number;
  /** Lebih panjang dari bolongan di tiap sisi (m). Kosong = 0,15. */
  side?: number;
  /** QA 18 Des: jarak bawah topian dari ambang atas bolongan pintu/jendela (m). Kosong = 0 (tepat di atas kusen). */
  gap?: number;
  /** Update 22 Des: radius lengkung kedua sudut luar (m). Kosong = siku. Diabaikan bila `rs` ada. */
  r?: number;
  /**
   * Revisi 22 Des #2: radius per sudut (m, 0 = siku), urut keliling pelat: [awal di dinding, akhir di dinding, akhir luar,
   * awal luar]; awal/akhir menurut arah garis dinding di denah.
   */
  rs?: [number, number, number, number];
  /**
   * Update 22 Des malam: bentuk bebas ber-dots — titik [sepanjang dinding dari tengah bukaan, keluar dari muka dinding] (m),
   * radius per dots di `prs`. Bila ada, `side`, `r` & `rs` diabaikan dan `depth` = lebar keluar terjauh.
   */
  pts?: [number, number][];
  prs?: number[];
  /** Update 22 Des malam: warna cat sisi atas, bawah & tepi pelat. */
  paint?: { top?: string; bottom?: string; side?: string };
  /** Kantilever: bingkai beton mengelilingi bukaan. Bila ada, `side`, `gap`, `pts` & `paint` diabaikan dan pelat atasnya = topian. */
  box?: RabCantilever;
  /** Update 22 Des: lampu di bawah topian (hanya jenis tempel). pts = posisi manual [sepanjang topian, dari muka dinding] (m). */
  /** Revisi 22 Des #2: margin = arah X (dari ujung topian), margin2 = arah Y (dari muka dinding, kosong = tengah lebar). */
  lamp?: Omit<RabLampGroup, 'type' | 'rows' | 'axis' | 'gap2' | 'turn'>;
}

/** Ornamen arch: hiasan lengkung di satu muka dinding. Ukuran dalam meter. */
export interface RabArch {
  id: string;
  /** Sisi ruangan & mukanya (kosong = muka luar ruangan). */
  side: number;
  face?: 'IN';
  /** Kaki kiri dari awal sisi, dan elevasi kakinya dari lantai. */
  s: number;
  z: number;
  /** Lebar, tinggi kaki lurus, tinggi lengkung (kosong = setengah lingkaran). */
  w: number;
  leg: number;
  rise?: number;
  /** Bentuk bebas: dots di antara kedua pangkal [bagian lebar 0..1, bagian tinggi lengkung]. */
  pts?: [number, number][];
  /** Lebar & tonjolan list (kosong = 10 cm & 3 cm). */
  lw?: number;
  out?: number;
  /** Bidang dalamnya cekung 3 cm. */
  deep?: boolean;
  field?: string;
  list?: string;
  /** Duduk di atas topian/kantilever `bukaan:unit` ruangan ini, sejauh d dari tengah pelatnya. */
  sit?: { on: string; d: number };
}

/** Sisi bingkai kantilever dilihat dari luar rumah: atas, kanan, bawah, kiri. */
export type RabCantileverSide = 'T' | 'R' | 'B' | 'L';

/**
 * Kantilever jendela/pintu: empat pelat beton (atas, kanan, bawah, kiri) yang menonjol dari muka dinding. Sisi yang
 * dimatikan membentuk huruf C; lebar keluar tiap sudut boleh berbeda (tidak simetris).
 */
export interface RabCantilever {
  off?: RabCantileverSide[];
  /** Lebar keluar tiap sudut (m): kiri atas, kanan atas, kanan bawah, kiri bawah (dilihat dari luar). */
  d: [number, number, number, number];
  /** Jarak muka dalam pelat dari tepi bolongan (m): atas, kanan, bawah, kiri. Kosong = 0. */
  m?: [number, number, number, number];
  /** Warna muka dalam & muka luar. Kosong = warna cat luar bangunan. */
  cin?: string;
  cout?: string;
}

/** Update 22 Des: jenis lampu. */
export type RabLampType = 'DOWNLIGHT_TANAM' | 'DOWNLIGHT_TEMPEL' | 'PENDANT' | 'CHANDELIER' | 'SOROT' | 'TL_LED' | 'TL_FLUO';

/**
 * Update 22 Des: satu kelompok lampu di plafon ruangan. Tata letak otomatis simetris (margin tengah kiri-kanan &
 * atas-bawah); jarak/margin yang diisi menggantikan hitungan otomatis; pts = posisi hasil seret.
 */
export interface RabLampGroup {
  id: string;
  type: RabLampType;
  /** Jumlah lampu. */
  n: number;
  /** Jumlah baris (kosong = 1). */
  rows?: number;
  /** Arah barisan: X = timur–barat (bawaan sisi terpanjang), Y = utara–selatan. */
  axis?: 'X' | 'Y';
  /** Jarak antar-lampu dalam baris / margin ke dinding (m). Isi salah satu; yang lain mengikuti. Satu lampu searah itu: margin = jarak dari kiri / atas. */
  gap?: number;
  margin?: number;
  /** Sama, untuk arah antar-baris. */
  gap2?: number;
  margin2?: number;
  /** Posisi manual tiap lampu, relatif ke pojok kotak pembatas ruangan (m), sama dengan void. */
  pts?: [number, number][];
  /** Diameter lampu (lampu TL: panjang tabung) & panjang gantungan (m). Kosong = bawaan jenisnya. */
  d?: number;
  drop?: number;
  /** Revisi 22 Des #2: lampu TL melintang terhadap arah barisan. */
  turn?: boolean;
  /** Update 22 Des malam: daya (watt) tiap lampu & temperatur warna (Kelvin, 1000–6500). Kosong = bawaan jenisnya. */
  watt?: number;
  kelvin?: number;
  /** Update 22 Des malam #2: true = tidak ikut Kelvin universal (RabSiteModel.universal). */
  kelvin_free?: boolean;
  /** true = tidak ikut watt universal. */
  watt_free?: boolean;
}

/** Update 22 Des: peralatan listrik di dinding. */
export type RabElecKind = 'SAKLAR' | 'STOPKONTAK' | 'PANEL' | 'METER';

/** Fungsi satu MCB: SUMBER & LANTAI = C20, AC & STOPKONTAK = C16, LAMPU = C10. */
export type RabMcbRole = 'SUMBER' | 'LANTAI' | 'AC' | 'STOPKONTAK' | 'LAMPU';

export interface RabMcb {
  id: string;
  role: RabMcbRole;
  /** LANTAI: lantai yang diberi listrik. */
  floor?: number;
  label?: string;
}

export interface RabElecDevice {
  id: string;
  kind: RabElecKind;
  /** Indeks sisi ruangan & jarak titik tengah alat dari titik awal sisi (m). */
  side: number;
  off: number;
  /** Elevasi titik tengah alat dari lantai ruangan (m). */
  z: number;
  /** true = tidak ikut elevasi universal (RabSiteModel.universal.elec_z). */
  z_free?: boolean;
  /** true = dipasang di muka luar dinding. */
  out?: boolean;
  /** SAKLAR: jumlah tombol (1–4) & lampu tiap tombol — kunci lampu `<ruangan>|<kelompok>` (satu kelompok) atau `…#<urutan>`. */
  gang?: number;
  btn?: string[][];
  /** SAKLAR: pasangan two-way (saklar tukar) tiap tombol — dua tombol berkode sama menyalakan lampu yang sama. */
  pair?: (string | null)[];
  /** STOPKONTAK: listrik biasa atau AC. */
  use?: 'LISTRIK' | 'AC';
  /** SAKLAR / STOPKONTAK: MCB yang dipakai. Kosong = dibagi otomatis. */
  mcb?: string;
  /** PANEL: isi Rumah MCB dari kiri ke kanan. Kosong = susunan bawaan. */
  mcbs?: RabMcb[];
}

/** Dinding bebas di luar ruangan: gevel, parapet, pagar. */
/** Finishing sloof & pondasi tampak: bagian (SLOOF, PONDASI) & tahap (ALKALI = pengamplasan + cat alkali). */
export type RabBaseFinish = 'SLOOF' | 'PONDASI' | 'PLESTER' | 'ACI' | 'ALKALI' | 'CAT';

/** Revisi 14 Des: dinding lanjutan satu sisi ruangan (jenis dinding = penempatan sisi tersebut). */
export interface RabExtraWall {
  id: string;
  /** Indeks sisi ruangan. */
  side: number;
  /** Panjang (m) & tinggi (m). */
  len: number;
  h: number;
  /** Lanjut dari titik awal (START) atau titik akhir (END) sisi. */
  at: 'START' | 'END';
  /** Revisi 16 Des: BETON = dinding/parapet beton (P×L×T, tidak masuk bata). Kosong = pasangan bata. */
  mat?: ParapetMat;
  /** Tebal (m) untuk BETON. Kosong = 0,15. */
  w?: number;
  /**
   * Update 22 Des: titik (dots) dinding berurutan, relatif ke pojok kiri-atas kotak pembatas ruangan di denah (sama dengan
   * void). Terisi = bentuk dinding dari titik ini (side/len/at tidak dipakai); kosong = lanjutan lurus sisi ruangan.
   */
  pts?: [number, number][];
  /** Update 22 Des: pengaturan per ruas (ruas i = titik i → i+1). */
  segs?: RabExtraWallSeg[];
  /** Update 22 Des: warna cat (hex) di mode Dicat 3D. Kosong = ikut cat di sekitarnya. */
  color?: string;
  /** Update 22 Des malam: cat muka satunya (menjauhi ruangan). Kosong = sama dengan `color`. */
  color2?: string;
}

/** Update 22 Des: satu ruas Dinding Tambahan. Tinggi kosong = tinggi dinding (penuh) atau 1 m (parapet). */
export interface RabExtraWallSeg {
  par?: boolean;
  h?: number;
  /** Penempatan ruas. Kosong = ikut sisi ruangan asalnya. */
  kind?: WallSide;
  /** Update 22 Des malam: cat ruas ini saja, muka dalam & muka luar. Kosong = ikut cat dindingnya. */
  color?: string;
  color2?: string;
}

/** Void (lubang dak) ruangan. Revisi 14 Des: jenis khusus rooftop (void kuda-kuda & manhole). */
export interface RabVoid {
  id: string;
  pts: { k: string; x: number; y: number }[];
  /** Revisi 10 Des malam: railing per tepi void (indeks tepi i = titik i → i+1). */
  rail?: Record<number, RabEdgeFinish>;
  /** Revisi 14 Des: KUDA = void rooftop untuk dinding kuda-kuda atap, MANHOLE = lubang naik. Kosong = void biasa. */
  kind?: 'KUDA' | 'MANHOLE';
  /** Revisi 14 Des: dinding kuda-kuda (parapet) keliling void KUDA. on = false untuk rooftop outdoor. h = tinggi (m). */
  wall?: { on: boolean; h: number };
  /** Revisi 15 Des (MANHOLE): jenis pintu manhole (tampak tidur di denah). Kosong = SWING_1. */
  door?: ManholeDoor;
  /** Revisi 15 Des (MANHOLE): dinding parapet keliling manhole (tinggi m). Kosong = tanpa. */
  parapet?: { on: boolean; h: number; mat?: ParapetMat; w?: number };
  /** Revisi 15 Des (MANHOLE): tangga bantu / tangga monyet. */
  ladder?: boolean;
}

export type TopRoofMaterial = 'SENG' | 'SPANDEK' | 'UPVC' | 'POLIKARBONAT' | 'DAK';
export type ManholeDoor = 'SWING_1' | 'SWING_2' | 'GESER' | 'ANGKAT';

export type RoofKind = 'PERISAI' | 'PELANA' | 'PELANA_1' | 'PELANA_GABUNG' | 'DATAR';
export type RoofLineKind = 'RIDGE' | 'HIP' | 'VALLEY' | 'EAVES';
/** Revisi 14 Des: garis atap manual (m, dunia denah). */
export interface RabRoofLine {
  id: string;
  kind: RoofLineKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** Revisi 14 Des: Rooftop (lantai paling atas) + atap di atas void kuda-kuda. */
export interface RabRooftop {
  /** Nomor lantai rooftop (selalu paling atas). */
  floor: number;
  /** Id ruangan "Rooftop" (dak rooftop). */
  room_id: string;
  roof: RabRoof;
}

/** Revisi 15 Des: pengaturan atap satu rooftop (rooftop utama di RabRooftop.roof, rooftop lain di RabRoom.roof). */
export interface RabRoof {
  kind: RoofKind;
  /** Overstek (m) melewati dinding kuda-kuda. */
  overhang: number;
  /** Kemiringan (derajat). */
  pitch: number;
  lines?: RabRoofLine[];
  /** Revisi 15 Des: sembunyikan kuda-kuda & atap di denah (hitungan tetap). */
  hide_kuda?: boolean;
  /** Revisi 15 Des (PELANA_1): sisi yang tinggi (mata angin). Kosong = U (belakang). */
  high?: 'U' | 'S' | 'T' | 'B';
  /** Revisi 15 Des (PELANA_1 / PELANA_GABUNG): tinggi naik sisi 1 / sisi 2 (m). Kosong = dari kemiringan. */
  rise1?: number;
  rise2?: number;
  /** Revisi 15 Des (PELANA_GABUNG): letak nok 0..1 dari sisi 1. Kosong = 0,5. */
  ridge_at?: number;
  /** Revisi 15 Des: garis atap otomatis sudah diubah jadi garis manual (bebas diedit; garis otomatis tidak digambar). */
  manual_only?: boolean;
  /** Revisi 16 Des: material penutup atap (Master Spesifikasi Material). Kosong = belum dipilih (RAB memakai baris m² lama). */
  mat?: RoofMatRef;
  /** Revisi 16 Des: switch "Pisah material atap" — material per bidang (kunci = id bidang, mis. 'S', 'U', 'T', 'B'). */
  split_mat?: boolean;
  plane_mat?: Record<string, RoofMatRef>;
  /** Batch 18: jarak kuda-kuda baja ringan (m) & jarak reng (cm). Kosong = otomatis menurut penutup atap. */
  truss_gap?: number;
  reng_gap_cm?: number;
  /** Batch 18: buah nok per meter. Kosong = otomatis (genteng beton 3, tanah liat 3,5, keramik 4, lainnya 1). */
  nok_per_m?: number;
  /** Batch 18: tanpa talang datar di tepi atap / tanpa dinding ampig (sopi-sopi). */
  no_gutter?: boolean;
  no_gable?: boolean;
}

/** Revisi 16 Des: rujukan material atap + salinan ukuran efektif (untuk gambar bila master belum termuat). */
export interface RoofMatRef {
  spec_id: string;
  name: string;
  calc: MaterialSpecCalc;
  roof_kind?: RoofMaterialKind;
  /** Ukuran efektif saat dipilih (cm). */
  eff_p_cm?: number;
  eff_l_cm?: number;
  /** Revisi 16 Des (B5): salinan isi per dus & panjang per batang saat dipilih. */
  pack?: number;
  len_m?: number;
  /** Tampilan atap: bentuk genteng, warna (#rrggbb) & permukaan doff. Kosong = tampilan bawaan jenis materialnya. */
  profile?: RoofTileProfile;
  color?: string;
  matt?: boolean;
}
/** Revisi 16 Des (B5): pilihan material berukuran (bijian) untuk finishing & pemipaan. Kunci pipa = `${kind}|${size}`, '*' = semua pipa. */
export interface RabMaterialPick {
  lantai?: RoofMatRef;
  dinding_km?: RoofMatRef;
  pipe?: Record<string, RoofMatRef>;
}

export interface RabFreeWall {
  id: string;
  name: string;
  floor: number | null;
  unit_type_id: string | null;
  length: number;
  height: number;
  side: WallSide;
  /** DWG Notulen 01 T4b: jenis dinding tambahan. Kosong = dinding biasa (gevel/parapet) tanpa gambar. */
  kind?: 'PAGAR_DINDING' | 'PAGAR_ROSTER' | 'PAGAR_BESI';
  /** DWG Notulen 01 T4b: posisi gambar di denah (m): titik awal, arah mendatar (H) atau tegak (V). Kosong = tidak digambar. */
  x?: number;
  y?: number;
  dir?: 'H' | 'V';
  /** Revisi 22 Des #2: elevasi kaki pagar di ujung awal & akhir dari ±0,00 lantainya (m). Kosong = ikut lantai / tanah di bawahnya. */
  elev?: number;
  elev2?: number;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
  /** Revisi 10 Des malam (hanya pandangan hitungan, tidak disimpan): luas bukaan yang dipotong (m²) & tambahan dinding beda peil sisi Area. */
  calc_deduct?: number;
  calc_extra?: { bata: number; face: number };
  /** Hanya pandangan hitungan: bagian dinding sisi Area yang ditanggung Area (sisanya ditanggung ruangan yang menempel). */
  calc_share?: number;
  /** Hanya pandangan hitungan: jumlah muka dinding sisi Area yang diplester & dicat (0..2). */
  calc_face?: number;
  /** Bidang roster di pagar dinding ini. */
  rosters?: RabRosterPanel[];
}

/** DWG Notulen 01 T4b: jenis Area & elemen eksterior/struktural. */
export type RabAreaKind = 'PARKIR' | 'TAMAN' | 'GARASI' | 'LAINNYA' | 'BALKON' | 'ROOFTOP' | 'ATAP' | 'TOPIAN';
export type GarageRoof = 'TERBUKA' | 'TERBUKA_ATAP' | 'ATAP_BETON' | 'ATAP_KACA' | 'KACA_SUNLIGHT';

/** DWG Notulen 01 T4b: Area (parkir, taman, dll.) serta Balkon, Rooftop, Atap, Topian/Kanopi beton. Kotak sejajar sumbu. */
export interface RabArea {
  id: string;
  name: string;
  kind: RabAreaKind;
  floor: number | null;
  /** Pojok kiri-atas di denah (m) dan ukuran (m). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Hanya GARASI: jenis atap. Kosong = TERBUKA. */
  roof?: GarageRoof;
  /** Hanya KACA_SUNLIGHT: ukuran kaca (m). */
  glass_w?: number;
  glass_h?: number;
  /** DWG Notulen 01 Balkon: sisi menempel ke dinding ruangan (ikut bentuk dinding). Hanya BALKON. */
  attach?: { room_id: string; side: number; depth: number; from?: number; to?: number };
  /** Titik luar balkon (N sisi): u = 0..1 sepanjang sisi menempel, v = jarak keluar dinding (m). Kosong = persegi sedalam `depth`. */
  outer?: { u: number; v: number }[];
  /** Bentuk bebas (titik), relatif x/y area (m). Kosong = kotak x/y/w/h. Tidak dipakai bila `attach`. */
  pts?: { x: number; y: number }[];
  /** Elemen struktur area (seperti ruangan). Kosong = tidak ada (balkon menempel: balok induk + dak). */
  opts?: RabAreaOpts;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

export interface RabAreaOpts {
  kolom?: boolean;
  /** Nomor titik sudut yang kolomnya dihapus user (urutan titik poligon ruangan / area). */
  kolom_off?: number[];
  sloof?: boolean;
  induk?: boolean;
  anak?: boolean;
  /** panjang total balok anak (m) bila anak aktif */
  anak_m?: number;
  dak?: boolean;
  dinding?: boolean;
  /** Revisi 10 Des malam: ring balok di sisi area (bawaan mati). */
  ring?: boolean;
  /** tinggi kolom/dinding (m), bawaan 3 */
  height?: number;
}

export type RabObjectKind = 'POHON_KECIL' | 'POHON_SEDANG' | 'POHON_BESAR' | 'TUMBUHAN_KECIL' | 'MOBIL' | 'MOTOR';

/** DWG Notulen 01 T4b: objek tambahan (vegetasi, mobil, motor) di denah. Titik pusat (m). */
export interface RabObject {
  id: string;
  kind: RabObjectKind;
  floor: number | null;
  x: number;
  y: number;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

/** Tahap 4: segmen tangga lurus/modular (rangkaian anak tangga atau bordes), disusun berurutan dari titik naik. */
export interface RabStairSegment {
  id: string;
  kind: 'FLIGHT' | 'BORDES';
  /** FLIGHT: jumlah anak tangga (tread). */
  steps?: number;
  /** FLIGHT: lebar injakan / P per anak tangga (m). Kosong = hasil hitung otomatis. */
  tread?: number;
  /** BORDES: panjang searah naik (m). Kosong = sama dengan lebar tangga. */
  length?: number;
  /** BORDES: true = datar, setinggi pijakan sebelumnya. Kosong = bordes menjadi satu anak tangga (naik satu optrede). */
  flat?: boolean;
  /** Lebar (L) segmen ini (m). Kosong = lebar tangga. */
  width?: number;
  /**
   * Belok setelah segmen ini (derajat, + = kanan / searah jarum jam). Antara dua rangkaian anak tangga tanpa bordes
   * otomatis dibentuk anak tangga diagonal (winder).
   */
  turn?: number;
}

/** Tahap 4: tangga di denah. Berdiri di `floor` dan naik ke lantai di atasnya (area tangga = void dak). */
/** Revisi 14 Des: plint manual (garis 2 titik, m). */
export interface RabPlintSegment {
  id: string;
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  unit_k?: number;
}

export interface RabStair {
  id: string;
  name: string;
  floor: number | null;
  /** Revisi 3D 17 Des: TRAP = trap tangga / split level / floor step (1–3 anak tangga, 20–50 cm, tanpa bordes/void/railing). */
  kind: 'LURUS' | 'PUTAR' | 'TRAP';
  /** Titik naik (m): tengah tepi anak tangga pertama (LURUS) atau pusat tangga putar (PUTAR). */
  x: number;
  y: number;
  /** Arah naik / putaran awal (derajat, 0 = ke kanan, searah jarum jam). */
  rot?: number;
  /** Tinggi lantai ke lantai (m). */
  height: number;
  /** Lebar tangga (m). PUTAR: panjang anak tangga dari tiang ke tepi luar. */
  width: number;
  /** LURUS: rangkaian anak tangga & bordes. */
  segments?: RabStairSegment[];
  /** PUTAR: diameter luar (m). */
  diameter?: number;
  /** PUTAR: jumlah anak tangga (tread). Kosong = otomatis dari tinggi. */
  steps?: number;
  /** PUTAR: arah naik. Default CW (searah jarum jam). */
  spin?: 'CW' | 'CCW';
  /** Kurangi luas dak di atasnya sebagai void? Kosong = otomatis (bila tangga berada di ruangan berdak). */
  void?: boolean;
  /** DWG Notulen 01 T6b: sloof tangga di sekeliling tapak (tangga lantai dasar). Ukuran m; kosong = ukuran sloof proyek. */
  sloof?: boolean;
  sloof_w?: number;
  sloof_h?: number;
  /** Notulen 02: panjang P sloof di bawah optrede terbawah (m). Kosong = lebar anak tangga pertama. */
  sloof_l?: number;
  /** Notulen 02 revisi: salinan tampilan saja (copy-paste tampilan) — digambar & bisa diatur, tidak masuk hitungan RAB. */
  view_only?: boolean;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
  /** Revisi 14 Des: plint tangga. Kosong/AUTO = sisi yang menempel dinding; NONE = tanpa plint. */
  plint?: 'AUTO' | 'NONE';
  /** Revisi 17 Des: profil bawah tangga (soffit). Kosong = PLAT_MIRING. Hanya tangga LURUS. */
  soffit?: RabStairSoffit;
  /** Revisi 17 Des: tebal pelat miring / pelat zig-zag / injakan (m). Kosong = bawaan per profil. */
  soffit_t?: number;
  /** Revisi 17 Des: ukuran balok tangga (m) untuk Balok Tengah / Balok Samping. Kosong = 0,20 × 0,30 (samping 0,15 × 0,30). */
  soffit_bw?: number;
  soffit_bh?: number;
  /** Revisi 3D 17 Des: TRAP — bahan isi trap (Beton atau Pasangan Bata). Kosong = BATA. */
  trap_mat?: 'BETON' | 'BATA';
  /** QA 18 Des: trap menonjol (blok naik dari lantai, bawaan) atau terbenam (lantai ruangan diturunkan seukuran trap). */
  trap_mode?: 'MENONJOL' | 'TERBENAM';
  /** 29 Des: elevasi kaki trap (m). Menempel = dari lantai ruangan di bawahnya; bebas = dari ±0,00 lantainya. Kosong = 0. */
  trap_elev?: number;
  /** 29 Des: trap tidak menempel ke ruangan: tidak ikut peil/kelandaian & tidak ikut bergeser bersama ruangan. */
  trap_free?: true;
  /** Revisi 3D 17 Des: railing tangga (default tidak ada); maksimal satu per sisi. Tiang ditaruh user. */
  railings?: RabStairRailing[];
}

/** Mezzanine / split level: setengah lantai di dalam ruangan, dengan tangga pendek dan railing sendiri. */
export interface RabMezz {
  id: string;
  floor: number;
  /** MEZZ = pelat melayang dengan ruang di bawahnya; SPLIT = lantai yang dinaikkan. */
  kind: 'MEZZ' | 'SPLIT';
  /** Titik tengah (m), ukuran searah u & v, dan putaran (°). */
  x: number;
  y: number;
  w: number;
  l: number;
  rot?: number;
  /** Tinggi muka lantainya dari lantai ruangan (m). */
  h: number;
  /** SPLIT: URUG = dinding bata + urugan (bawaan di lantai terbawah), DAK = pelat beton. MEZZ selalu DAK. */
  base?: 'DAK' | 'URUG';
  /** Tebal pelat, lebar & tinggi balok (di bawah pelat), sisi kolom (m). */
  t?: number;
  beam_w?: number;
  beam_h?: number;
  col?: number;
  /** false = tanpa kolom. */
  cols?: boolean;
  /** Railing di tepi terbuka & tangga. Kosong = ada bila tingginya lebih dari 60 cm. */
  rail?: boolean;
  /** MEZZ: furnitur di area ini berdiri di atasnya (bawaan di bawahnya). */
  furn_up?: boolean;
  /** null = tanpa tangga. Sisi 0 = +v, 1 = +u, 2 = −v, 3 = −u; `off` dari ujung awal sisi (m). */
  stair?: RabMezzStair | null;
  unit_k?: number;
}
export interface RabMezzStair {
  side: 0 | 1 | 2 | 3;
  off: number;
  w: number;
  /** LURUS = tegak lurus tepi; SEJAJAR = menyusuri tepi dengan bordes di ujung atasnya. */
  dir?: 'LURUS' | 'SEJAJAR';
  /** SEJAJAR: turun ke arah ujung awal sisi. */
  flip?: boolean;
}

/** Taman & kolam: rumput, paving, kolam ikan, pot tanaman, dan pohon. */
export type LandKind = 'RUMPUT' | 'PAVING' | 'IKAN' | 'RENANG' | 'POT' | 'POHON';
export interface RabLand {
  id: string;
  floor: number;
  kind: LandKind;
  /** Titik tengah (m), ukuran searah u & v, dan putaran (°). POHON: w = l = lebar tajuk. */
  x: number;
  y: number;
  w: number;
  l: number;
  rot?: number;
  /** Kosong = kotak. BEBAS memakai `pts` (lokal dari titik tengah). */
  shape?: 'OVAL' | 'BEBAS';
  pts?: [number, number][];
  /** Bahan: jenis rumput, jenis paving, dinding kolam / pot, atau jenis pohon. */
  mat?: string;
  /** Tinggi pot, pohon, atau helai rumput; kolam: tinggi bibir dari muka tanah (m, boleh minus). */
  h?: number;
  /** Kedalaman kolam (m). */
  d?: number;
  /** Tebal dinding pot / kolam, atau tebal tanah subur di bawah rumput (m). */
  t?: number;
  /** Lapisan luar pot: PLESTER (bawaan), EKSPOS, atau BATU_ALAM. */
  finish?: 'PLESTER' | 'EKSPOS' | 'BATU_ALAM';
  color?: string;
  /** Isi pot & jarak tanamnya (m). */
  plant?: string;
  gap?: number;
  /** PAVING: kanstin di tepi. */
  edge?: boolean;
  /** Kolam ikan: false = tanpa pompa & filter; air mancur. */
  pump?: boolean;
  jet?: boolean;
  /** Kolam renang: `d` = sisi dangkal, `d2` = sisi dalam (m); `rev` = sisi dalam di arah −u. */
  d2?: number;
  rev?: boolean;
  /** Kolam renang: nomor sisi yang airnya melimpah (infinity). */
  inf?: number[];
  /** Kolam renang: false = tanpa tangga; bangku di dalam air; tangga stainless; jumlah lampu. */
  steps?: boolean;
  bench?: boolean;
  ladder?: boolean;
  lights?: number;
  /** Kolam renang: tebal pelat dasar (m), jumlah lapis waterproofing, ukuran keramik / lembar mosaik (cm) & isi per dus. */
  base?: number;
  wp_n?: number;
  tile?: { p: number; l: number; pack?: number };
  unit_k?: number;
}

/** Revisi 3D 17 Des: railing tangga — tiang di titik yang ditaruh user, pegangan menyambung otomatis antar tiang. */
export interface RabStairRailing {
  id: string;
  /** Sisi tangga dilihat dari arah naik. */
  side: 'KIRI' | 'KANAN';
  /** Tinggi pegangan dari muka injakan (m). Kosong = 0,9. */
  h?: number;
  /** Titik tiang (m, denah), urut dari bawah ke atas. */
  posts: [number, number][];
}

/** Revisi 17 Des: profil bawah tangga. */
export type RabStairSoffit = 'PLAT_MIRING' | 'ZIGZAG' | 'BALOK_TENGAH' | 'BALOK_SAMPING' | 'KANTILEVER';

/** Tahap 5: ubahan user atas jenis kolom saran sistem (K1 ↔ KP) beserta saran awalnya. */
export interface RabColumnOverride {
  floor: number;
  x: number;
  y: number;
  kind: 'K1' | 'KP';
  /** Jenis yang disarankan sistem sebelum diubah user. */
  suggested: 'K1' | 'KP';
  /** Notulen 02 (F): kolom saran sistem dihapus user. */
  removed?: boolean;
  /** 1 Jan: titik ini Kolom Praktis otomatis Dinding Parapet (bukan kolom lantai); selalu bersama `removed`. */
  par?: boolean;
  /** Notulen 02 (F): rotasi (derajat), ukuran P × L sendiri (m), dan posisi baru bila digeser. */
  rot?: number;
  w?: number;
  l?: number;
  to?: { x: number; y: number };
  /** Update 22 Des malam: tinggi kolom sendiri (m), mis. kolom milik Dinding Parapet. */
  h?: number;
  /** Notulen 02: letak kolom di cakar ayam, 0..8 (0 kiri-atas, 1 atas, 2 kanan-atas, 3 kiri, 4 tengah, … 8 kanan-bawah). Kosong = otomatis. */
  foot_anchor?: number;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

/** Tahap 5: kolom praktis tambahan manual, menempel di as dinding (x/y di garis dinding). */
export interface RabManualColumn {
  id: string;
  floor: number;
  x: number;
  y: number;
  /** Notulen 02 (F): kolom manual bisa praktis (bawaan) atau induk; rotasi & ukuran sendiri. */
  kind?: 'K1' | 'KP';
  rot?: number;
  w?: number;
  l?: number;
  /** Update 22 Des malam: tinggi kolom sendiri (m). */
  h?: number;
  foot_anchor?: number;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

/** Tahap 5: segmen sloof tambahan manual (m). */
export interface RabSloofSegment {
  id: string;
  /** Update 22 Des: ukuran L × T sendiri (m). Kosong = ukuran sloof proyek. */
  w?: number;
  h?: number;
  /** Update 22 Des: sloof asli sistem yang diubah user (kunci segmen aslinya, ada di sloof_removed). */
  auto_key?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

export type RabLispShape = 'POLOS' | 'BERTINGKAT' | 'KLASIK';

/** Kaca mati sudut: jendela yang menyambung di dua sisi lewat titik sudut ke-v ruangan. */
export interface RabCornerGlass {
  id: string;
  v: number;
  /** Lebar (m) dari as sudut: a = di sisi yang berakhir di titik v, b = di sisi yang mulai di titik v. */
  a: number;
  b: number;
  h: number;
  /** Elevasi sisi bawah dari lantai jadi (m). Kosong = ambang atas sejajar pintu. */
  z?: number;
  /** Pertemuan di sudut: kosong = kaca langsung ke kaca, ALU = tiang aluminium. */
  joint?: 'ALU';
  /** Daun jendela di ujung satu sisi. */
  sash?: { on: 'A' | 'B'; w: number };
  /** Kusen putih. Kosong = hitam. */
  white?: boolean;
  /** Kolom sudut berdiri di tepi kaca sisi A, B, atau keduanya. Kosong = sisi yang lebih sempit. */
  col?: 'A' | 'B' | 'AB';
}

/** Motif keping roster. */
export type RabRosterMotif = 'LIPAT' | 'KOTAK' | 'BULAT' | 'MIRING';
/** Satu bidang roster di dinding (m). Ukuran keping kosong = 20 × 20 × 10 cm, motif kosong = LIPAT. */
export interface RabRosterPanel {
  id: string;
  /** Dinding: `S:sisi`, `X:dinding tambahan:ruas`, `E:sumber:void:tepi` (parapet), atau `F` (pagar dinding). */
  on: string;
  /** Sudut kiri bawah: jarak dari awal dinding & dari kaki dinding. */
  s: number;
  z: number;
  /** Jumlah keping mendatar & tegak. */
  nx: number;
  nz: number;
  w?: number;
  h?: number;
  t?: number;
  motif?: RabRosterMotif;
  /** Warna cat. Kosong = warna asli, tanpa baris cat. */
  color?: string;
}

/** Ukuran lisplang beton (m). Kosong = bawaan: tebal 8 cm, tinggi = balok + dak, rata atas dak, bentuk polos, warna cat luar. */
export interface RabLispStyle {
  t?: number;
  h?: number;
  /** Tepi atas lisplang dari muka atas dak (m): + naik di atas dak, − turun. */
  up?: number;
  shape?: RabLispShape;
  color?: string;
}
export interface RabLispFloor extends RabLispStyle {
  /** Semua tepi dak yang tampak luar di lantai ini diberi lisplang. */
  on?: boolean;
}
export interface RabLispSide extends RabLispStyle {
  /** Kosong = ikut lantai. */
  on?: boolean;
  /** Garis denah tiap ruas: [posisi sepanjang sisi 0..1, jarak keluar dari muka dak (m)]. */
  pts?: [number, number][][];
}

/** DWG Notulen 01 T6d: balok induk / anak tambahan manual (m), per lantai. */
/** Update 22 Des malam: balok anak / gantung manual yang menempel di dalam atau di atas dinding (lihat rabWallBeam.ts). */
export interface RabWallBeam {
  id: string;
  floor: number;
  kind: 'ANAK' | 'GANTUNG';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Ukuran L × T sendiri (m). Kosong = ukuran proyek. */
  w?: number;
  h?: number;
  /** Bawah balok dari lantai (m). Kosong = rata puncak dinding (anak) / di atas pintu 2,10 m (gantung). */
  elev?: number;
  unit_k?: number;
}

export interface RabBeamAdded {
  id: string;
  /** Update 22 Des: balok asli sistem yang diubah user (kunci segmen aslinya, ada di beams_removed). */
  auto_key?: string;
  floor: number;
  /** Revisi 10 Des malam: RING = ring balok atap tambahan (merah), terpisah dari balok induk/anak. */
  kind: 'INDUK' | 'ANAK' | 'RING';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Notulen 02: ukuran L × T sendiri (m). Kosong = ukuran balok proyek. */
  w?: number;
  h?: number;
  /** Revisi 14 Des: ujung balok menumpu kolom lantai ini (SAME, bawaan) atau kolom lantai di bawahnya (BELOW).
   * QA 18 Des: FREE = dibuat bebas (tidak menempel kolom, hanya ke sesama balok). */
  attach?: 'SAME' | 'BELOW' | 'FREE';
  /** 1 Jan: letak balok yang jenisnya diganti: di puncak dinding `floor` (TOP) atau di bawah daknya (BELOW). Kosong = bawaan jenisnya (lihat beamAtTop). */
  at?: 'TOP' | 'BELOW';
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

/** DWG Notulen 01 T7: titik sanitasi & pipa yang digambar di DWG Builder. */
export type RabPlumbPointKind = 'KLOSET' | 'WASTAFEL' | 'SHOWER' | 'KRAN' | 'FLOOR_DRAIN' | 'SEPTIC' | 'RESAPAN' | 'KONTROL' | 'KRAN_WC' | 'WATER_HEATER' | 'ROOF_DRAIN' | 'BUANG_HUJAN' | 'BUANG_GOT' | 'SUMUR_BOR' | 'POMPA_TARIK' | 'POMPA_DORONG' | 'GROUND_TANK' | 'METERAN_AIR' | 'PIPA_ANGIN';
/** Ground tank (tandon bawah). Ukuran luar & kedalaman di w/l/d titiknya; tebal dalam meter. Kosong = bawaan. */
export interface RabGroundTank {
  /** Dinding beton bertulang (bawaan) atau bata merah + kolom praktis. */
  mat?: 'BETON' | 'BATA';
  wall?: number;
  base?: number;
  lid?: number;
  /** Sisi lubang orang (m). */
  hole?: number;
  /** Pelapis dalam: plester aci (bawaan) atau keramik. */
  finish?: 'ACI' | 'KERAMIK';
  /** Tulangan pelat: diameter (mm) & jarak (m). */
  bar_d?: number;
  bar_s?: number;
}
export type RabPipeKind = 'BERSIH' | 'KOTOR' | 'HUJAN';
export interface RabPlumbPoint {
  id: string;
  floor: number;
  kind: RabPlumbPointKind;
  x: number;
  y: number;
  /** Revisi 15 Des: ukuran titik sanitasi (m) P × L, kedalaman d, putar (°). Kosong = ukuran bawaan. */
  w?: number;
  l?: number;
  d?: number;
  rot?: number;
  /** Rincian GROUND_TANK. */
  tank?: RabGroundTank;
  /** Ukuran pipa (inci) untuk ROOF_DRAIN, BUANG_HUJAN & BUANG_GOT. Kosong = bawaan. */
  inch?: string;
  /** Tampilan BUANG_HUJAN / BUANG_GOT: 1 = bak bergril, 2 = ujung pipa. Kosong = bak (di lantai atas selalu pipa). */
  look?: 1 | 2;
  /** Elevasi sumber air dari muka tanah / lantai (m; minus = tertanam), atau tinggi ujung PIPA_ANGIN. Kosong = bawaan. */
  elev?: number;
  /** ROOF_DRAIN: panjang pipa turun dari atas dak sampai as pipa mendatarnya (m). Kosong = otomatis. */
  drop?: number;
  /** PIPA_ANGIN: id septictank asalnya. Kosong = septictank terdekat. */
  of?: string;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}
export interface RabPlumbPipe {
  id: string;
  floor: number;
  kind: RabPipeKind;
  /** diameter dalam mm (data lama; sejak Revisi 14 Des diisi dari ukuran inci) */
  dia: number;
  /** Revisi 14 Des: ukuran pipa dalam inci ('0.5', '0.75', '1', '1.5', '2', '3', '4'). Kosong = data lama (pakai dia mm). */
  inch?: string;
  pts: [number, number][];
  /** Revisi 14 Des: elevasi tiap titik (cm, relatif lantai; minus = di bawah lantai). Kosong = 0 semua (data lama). */
  z?: number[];
  /** Notulen 02: Pipa Tegak (naik/turun) di satu titik (pts[0]); panjang = h (m). */
  vert?: { dir: 'NAIK' | 'TURUN'; h: number };
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}
export interface RabPlumbing {
  points: RabPlumbPoint[];
  pipes: RabPlumbPipe[];
}

/** Pemipaan otomatis: satu sisi pipa digeser user. Dikenali dari jaringan, arah, dan letak asalnya. */
export interface RabPipeMove {
  id: string;
  /** Jaringan: BERSIH, KOTOR (WC) atau BUANGAN (floor drain, wastafel) atau HUJAN (roof drain). */
  net: string;
  /** Arah sisi: 0 = x, 1 = y, 2 = tegak. */
  ax: 0 | 1 | 2;
  /** Satu titik di sisi asalnya & rentangnya di sepanjang `ax` (m). */
  at: [number, number, number];
  from: number;
  to: number;
  dx: number;
  dy: number;
  /** Naik (+) / turun (−), hanya pipa mendatar (m). */
  dz?: number;
  /** true = bukan geseran, melainkan sudut tambahan yang memecah sisi ini di `from` (= `to`). */
  cut?: boolean;
  /** true = bagian sisi `from`–`to` dihapus; ujung-ujungnya disambung lagi lewat jalan lain. */
  del?: boolean;
  /** Pipa tambahan user: `at` = awalnya di pipa otomatis, `pts` = titik-titik berikutnya (siku), `src` = pohon pipa tempatnya menempel. */
  add?: { inch: string; pts: [number, number, number][]; src?: string };
}

/** Pembungkus pipa yang terlihat: papan fiber semen berangka hollow, atau kawat ayam + cor beton + plester + aci + cat. */
export interface RabPipeBox {
  id: string;
  mat: 'PAPAN' | 'BETON';
  /** Sisi pipa di dalamnya; dikenali seperti RabPipeMove (jaringan, arah, garis & rentangnya). */
  pipes: Pick<RabPipeMove, 'net' | 'ax' | 'at' | 'from' | 'to'>[];
  /** Jarak muka luar pembungkus dari pipa terluar (m) di 4 sisi melintang: sumbu pertama min, maks, sumbu kedua min, maks. null = otomatis (rapat, menyambung ke dinding terdekat). */
  pad?: (number | null)[];
  /** Warna cat (#rrggbb). Kosong = putih dinding. */
  color?: string;
}

/** Pemipaan otomatis: letak ball valve pilihan user. */
export interface RabPipeValve {
  /** `ruangan:<id>`, `heater:<id>`, `masuk:<id tower>`, `keluar:<id tower>`. */
  key: string;
  /** Ruangan pemilik dindingnya, sisi ruangan & jarak dari titik awal sisi (m). */
  room?: string;
  side?: number;
  off?: number;
  /** Elevasi dari lantai ruangan (m). */
  z?: number;
  /** true = tidak ikut elevasi universal. */
  z_free?: boolean;
  /** true = tuasnya di muka luar dinding. */
  out?: boolean;
  /** Ball valve tower: jarak di sepanjang pipa dari tower (m). */
  t?: number;
}

export type DimMode = 'CORNER' | 'INTERSECTION' | 'COLUMN_OUTER' | 'BUILDING';

/** Batch 20: kop lembar gambar kerja + letak garis potongan (m di denah; kosong = otomatis). */
export interface RabWorkSheet {
  owner?: string;
  location?: string;
  drawn?: string;
  checked?: string;
  company?: string;
  paper?: 'A3' | 'A4';
  /** Penyebut skala denah, tampak & potongan. Kosong = otomatis. */
  scale?: number;
  /** Potongan A–A: garis tegak di denah (x). Potongan B–B: garis mendatar (y). */
  cut_x?: number;
  cut_y?: number;
  /** 30 Des: status gambar di kop. Kosong = DRAF. */
  status?: 'DRAF' | 'UNTUK DIPERIKSA' | 'UNTUK DIBANGUN' | 'TERBANGUN';
  rev?: string;
  /** Penanggung jawab tiap bidang (kotak tanda tangan di kop). */
  sign_ars?: string;
  sign_str?: string;
  sign_mep?: string;
  /** Lembar yang tidak dicentang terakhir kali. Kosong = semua dibuat. */
  off?: string[];
  /** Asumsi hitungan struktur: daya dukung tanah izin (kN/m²) & percepatan gempa SDS (g). Kosong = perkiraan bawaan. */
  soil?: number;
  sds?: number;
  /** Jumlah penghuni untuk hitungan air (kosong = 2 orang tiap kamar tidur). Hitungan AC per ruangan (kunci = id ruangan): jumlah orang & PK pilihan. Kosong = 2 orang & PK saran. */
  people?: number;
  ac?: Record<string, { people?: number; pk?: string }>;
  /** Analisa tapak: lintang (° selatan negatif), hujan sehari & sebulan (mm), serta batas KDB (%), KLB, KDH (%) dari pemerintah daerah. */
  lat?: number;
  rain?: number;
  rain_month?: number;
  kdb?: number;
  /** Daya PLN terpasang (VA) untuk batas beban di Mode MEP 3D. Kosong = ikut saran hitungan. */
  pln?: number;
  klb?: number;
  kdh?: number;
}

/** Catatan bebas di kanvas denah (kotak teks outline abu-abu, background putih). */
export interface RabPlanNote {
  id: string;
  floor: number | null;
  x: number;
  y: number;
  text: string;
  /** Update 10 Des: milik unit berbeda ke-k. Kosong = unit asli. */
  unit_k?: number;
}

/** 28 Des: ujung garis ukur: as (garis tengah) atau muka yang menghadap objek satunya. */
export type RabMeasureEnd = 'AS' | 'DALAM';
/** Objek yang diukur. `i` = nomor sisi (dinding, tanah), ruas (dinding tambahan), atau sudut ruangan terdekat (kolom). */
export interface RabMeasureRef {
  k: 'DINDING' | 'TAMBAHAN' | 'TANAH' | 'KOLOM';
  /** Id ruangan, atau id bidang tanah. */
  room: string;
  i: number;
  /** Id Dinding Tambahan. */
  xw?: string;
  /** Letak kolom dari sudut itu (m), searah & tegak lurus sisi ke-i. */
  du?: number;
  dv?: number;
}
/** 28 Des: satu ukuran dari alat Ukur (lihat rabMeasure.ts). Tidak ikut hitungan RAB. */
export interface RabMeasure {
  id: string;
  /** Hanya bila kedua ujungnya sisi tanah; selain itu lantainya ikut ruangan. */
  floor?: number;
  a: RabMeasureRef;
  b: RabMeasureRef;
  ea: RabMeasureEnd;
  eb: RabMeasureEnd;
  /** Dinding ke dinding: letak garis ukur di sepanjang dinding pertama (0–1). */
  at?: number;
  /** Ada kolom: geseran garis ukur ke samping (m). Kosong = otomatis. */
  off?: number;
  /** Dua kolom yang tidak segaris: ukur mendatar (X) atau tegak (Y) saja. Kosong = garis lurus antar kolom. */
  axis?: 'X' | 'Y';
}

/**
 * Import DXF (15 Des): satu file DXF = satu denah terpisah (site sendiri) yang diedit di Editor DWG
 * sebelum dimasukkan ke canvas utama. Disimpan di RabSiteModel.dxf_imports (ikut sinkron bersama RAB).
 */
/** Denah import = denah biasa tanpa daftar import di dalamnya (hindari tipe berulang). */
export type RabImportSite = Omit<RabSiteModel, 'dxf_imports'>;

export interface RabDxfImport {
  id: string;
  name: string;
  file_name: string;
  /** Lantai tujuan di canvas utama. */
  floor: number;
  /** Satuan gambar yang dipakai saat membaca (m per unit DXF). */
  unit_m: number;
  /** DRAFT = masih diedit; MASUK = sudah dimasukkan ke canvas utama (arsip). */
  status: 'DRAFT' | 'MASUK';
  created_at: string;
  updated_at: string;
  merged_at?: string;
  merged_mode?: 'TAMBAH' | 'TIMPA';
  /** Denah hasil import (sama strukturnya dengan denah utama, tanpa daftar import). */
  site: RabImportSite;
  /** Garis DXF asli untuk jiplakan (m, koordinat denah): [x1,y1,x2,y2, ...]. */
  underlay?: number[];
}

/** Revisi 17 Des: jenis tebal pasangan lantai (keramik + spesi) dari dak/lantai struktur, CRUD per proyek. */
export interface RabFloorFinishType {
  id: string;
  name: string;
  /** Tebal total dari dak sampai keramik jadi (cm), mis. 5. */
  t_cm: number;
}

/** Revisi 17 Des: pasangan lantai ruangan — jenis/tebal + kemiringan ke satu sisi (outdoor, air tidak mengendap). */
export interface RabRoomFloorFinish {
  type_id?: string;
  /** Tebal sendiri (cm); kosong = tebal jenis. */
  t_cm?: number;
  /** Miring: sisi yang lebih rendah & selisih tebal di sisi itu (cm). */
  slope_side?: number;
  slope_cm?: number;
  /** Miring dari semua sisi ke floor drain: kemiringan (%). Mengalahkan slope_side. */
  drain_pct?: number;
}

/** Batch 22: keramik lantai — dipakai tekstur 3D & hitungan dus di RAB. */
/** 29 Des: bahan penutup lantai. */
export type RabTileKind = 'KERAMIK' | 'GRANIT' | 'MARMER' | 'TERASO' | 'TEGEL' | 'BATU_ALAM' | 'VINYL' | 'PARKET';

export interface RabFloorTile {
  kind: RabTileKind;
  /** Ukuran satu keping (cm). */
  p_cm: number;
  l_cm: number;
  /** Warna (#rrggbb). Kosong = krem muda. */
  color?: string;
  /** Pola pasang. Kosong = lurus. */
  pattern?: 'LURUS' | 'DIAGONAL' | 'BATA';
  /** Sisi panjang keping diputar 90° terhadap sisi pertama ruangan. */
  turn?: boolean;
  /** Isi per dus (keping). */
  pack?: number;
  /** Produk dari Master Spesifikasi Material. */
  spec_id?: string;
  /** 29 Des: gambar permukaan keping (Master Desain Lantai). Warna di atas = warna rata-rata gambarnya. */
  design_id?: string;
  name?: string;
  /** 31 Des: motif bawaan sistem (id di TILE_MOTIFS) & serat gambarnya; bahan di `kind` tidak ikut berubah. */
  motif?: string;
  look?: RabTileKind;
  /** Permukaan: menentukan pantulan cahaya di Realistis. Kosong = bawaan bahannya. */
  surface?: RabTileSurface;
}

/** 31 Des: GLOSSY = mengilap, SATIN = agak redup, MATT = tidak memantul, TIMBUL = matt dengan relief mengikuti gelap-terang motifnya. */
export type RabTileSurface = 'GLOSSY' | 'SATIN' | 'MATT' | 'TIMBUL';

/** 31 Des: keramik dinding, dipasang dari muka lantai setinggi `h` m. */
export interface RabWallTile extends RabFloorTile {
  h?: number;
}

/** Revisi 17 Des: kelandaian tanah — miring `slope_pct` % turun ke arah `dir` (sisi denah). */
export interface RabGroundSlope {
  slope_pct: number;
  dir: 'DEPAN' | 'KANAN' | 'BELAKANG' | 'KIRI';
}

/** Revisi 17 Des: jalan di depan/samping kavling (tampilan denah & 3D). */
export interface RabRoad {
  /** Sisi bangunan yang menghadap jalan. */
  side: 'DEPAN' | 'KANAN' | 'BELAKANG' | 'KIRI';
  /** Lebar jalan (m). Kosong = 5. */
  width?: number;
  /** Jarak tepi jalan ke muka luar bangunan (m). Kosong = 2. */
  gap?: number;
  /** Kelandaian memanjang jalan (%). */
  slope_pct?: number;
  /** Ujung jalan yang lebih tinggi: AWAL = kiri (jalan mendatar) / atas (jalan tegak) di denah, AKHIR = kanan / bawah. */
  up?: 'AWAL' | 'AKHIR';
  /** Elevasi jalan di depan tengah bangunan terhadap tanah di tengah bangunan (cm). Kosong = ikut kelandaian tanah. */
  elev_cm?: number;
}

/** Dinding & struktur di sisi-sisi tanah (pagar keliling yang menyatu dengan struktur bangunan). Kosong = hanya gambar tanah. */
export interface RabPlotFrame {
  /** Tinggi dinding & kolom dari muka tanah (m). Kosong = 2. */
  h?: number;
  /** Kolom induk di sudut dan tiap jarak `gap`; kolom anak (praktis) di tengah dua kolom induk. */
  kolom?: boolean;
  kolom_anak?: boolean;
  /** Jarak terjauh antar kolom induk (m). Kosong = 3. */
  gap?: number;
  sloof?: boolean;
  /** Pondasi batu kali menerus di bawah sisi tanah. */
  pondasi?: boolean;
  /** Balok induk di puncak dinding; balok anak di tengah tinggi dinding. */
  induk?: boolean;
  anak?: boolean;
  /** Sambungan dari tiap kolom induk tanah ke dinding bangunan terdekat yang tegak lurus sisinya. */
  link_sloof?: boolean;
  link_balok?: boolean;
  /** Jarak sambungan terjauh (m). Kosong = 4. */
  link_max?: number;
  /** Cat muka dalam & luar untuk semua sisi. */
  in?: RabPlotPaint;
  out?: RabPlotPaint;
  /** Setelan per sisi, kunci = nomor sisi (0 = A-B). */
  sides?: Record<string, RabPlotSide>;
  /** Struktur yang diubah satu per satu: kunci buatan sistem (lihat landFrame) = perubahannya, kunci "+…" = tambahan sendiri. */
  items?: Record<string, RabLandItem>;
}
export type RabLandKind = 'K1' | 'KP' | 'SLOOF' | 'INDUK' | 'ANAK' | 'PONDASI';
/** Satu kolom / balok / sloof / pondasi tanah. Letak disimpan terhadap sisi `side`: [m dari titik awal sisi, m ke dalam tanah]. */
export interface RabLandItem {
  kind?: RabLandKind;
  /** Dihapus (hanya struktur buatan sistem; tambahan sendiri langsung dibuang). */
  off?: boolean;
  side?: number;
  a?: [number, number];
  /** Ujung kedua (balok, sloof, pondasi). */
  b?: [number, number];
  /** Putaran kolom terhadap arah sisinya (°). */
  rot?: number;
  w?: number;
  /** Kolom: ukuran kedua. */
  l?: number;
  /** Kolom: tinggi dari muka tanah; balok & sloof: tinggi penampang (m). */
  h?: number;
  /** Balok: tepi atas dari muka tanah (m). */
  top?: number;
}
/** IN = warna cat interior bangunan, OUT = warna cat eksterior bangunan; `color` = warna sendiri. */
export interface RabPlotPaint {
  use: 'IN' | 'OUT';
  color?: string;
}
export interface RabPlotSide {
  /** Penempatan dinding. Kosong = tanpa dinding. */
  wall?: Exclude<WallSide, 'TERBUKA'>;
  h?: number;
  /** Bagian terbuka untuk gerbang: mulai dari titik awal sisi & lebarnya (m). */
  gate?: { at: number; w: number };
  /** Sisi ini tanpa kolom, sloof, pondasi & balok. */
  off?: boolean;
  in?: RabPlotPaint;
  out?: RabPlotPaint;
}

/** Satu bidang tanah di denah, tampil di bawah ruangan. */
export interface RabPlot {
  id: string;
  name: string;
  /** Titik sudut di denah (m), berurutan A, B, C, ... Minimal 3. */
  pts: [number, number][];
  /** Warna (hex). Kosong = hijau tanah. */
  color?: string;
  /** Pekat isi 0..100 %. Kosong = 14. */
  fill?: number;
  /** Garis batas utuh. Kosong = putus-putus. */
  solid?: boolean;
  /** Tebal garis batas (pengali). Kosong = 2. */
  line?: number;
  /** Yang disembunyikan di gambar. */
  hide?: ('NAME' | 'AREA' | 'DIM' | 'DOTS')[];
  /** Tidak tampil di denah, 3D & ekspor. */
  view_hidden?: boolean;
  /** Tampil di lantai paling bawah saja. Kosong = semua lantai. */
  low_only?: boolean;
  /** Terkunci: tidak bisa digeser di denah. */
  lock?: boolean;
  /** Ruangan tidak menempel ke sisi bidang ini. */
  no_snap?: boolean;
  /** Digambar di atas denah. Kosong = di bawah bangunan. */
  front?: boolean;
  /** Dinding & struktur di sisi-sisinya (lihat rabPlotFrame.ts). */
  frame?: RabPlotFrame;
}

/** Ruangan yang digeser & diputar bersama lewat satu anchor (lihat rabGroup.ts). Satu ruangan paling banyak di satu grup. */
export interface RabRoomGroup {
  id: string;
  name: string;
  room_ids: string[];
  /** Titik putar (m, koordinat denah). Kosong = tengah kotak pembatas grup. */
  anchor?: [number, number];
  /** Putaran grup sejak dibuat (derajat, searah jarum jam), untuk isian sudut. */
  rot?: number;
  /** Geseran halus (m, beberapa mm) supaya dinding segaris tetap terbaca segaris; dilepas lagi sebelum putaran berikutnya. */
  off?: [number, number];
  /** Setelan bersama per jenis (kunci: lihat rabGroupSet.ts). Nilainya juga ditulis ke tiap ruangan yang tersambung. */
  set?: Record<string, number | string>;
  /** Ruangan yang diputus, per jenis setelan. */
  free?: Record<string, string[]>;
}
export interface RabSiteModel {
  /** 27 Des: arah utara di denah (derajat searah jarum jam dari atas). Kosong = atas. Denahnya sendiri tidak berputar. */
  north?: number;
  /** 27 Des: seluruh denah + tanah sudah diputar sekian derajat (searah jarum jam); `off` = geseran halus seperti di RabRoomGroup. */
  turned?: { deg: number; at: [number, number]; off?: [number, number] };
  /** Revisi 20 Des: warna cat muka luar bangunan (mode 3D Dicat). */
  paint_ext?: string;
  /** Batch 24: cat dinding kuda-kuda & ampig. faces = jumlah muka yang dicat (kosong = 1, muka luar; 0 = tidak dicat); color kosong = ikut cat luar. */
  paint_gable?: { faces?: 0 | 2; color?: string };
  /** Batch 23: warna balok & dak sudah terpisah dari warna dinding di sisinya (lihat rabPaintFaces.ts). */
  paint_parts?: boolean;
  /** Update 22 Des malam: sloof & pondasi yang tampak di atas tanah (sisi luar) diplester, diaci & dicat. Kosong = tidak. */
  paint_base?: { color?: string; /** Bagian & tahap yang dimatikan. Kosong = semua dikerjakan. */ off?: RabBaseFinish[] };
  /**
   * Revisi 17 Des: elevasi ±0,00 (lantai utama Lt. 1) dari muka tanah (m). Elevasi ruangan = elev0 + peil ruangan.
   * Kosong/0 = lantai sejajar tanah (perilaku lama).
   */
  elev0?: number;
  /** Revisi 17 Des: kelandaian tanah (kosong = datar). */
  ground?: RabGroundSlope;
  /** Revisi 17 Des: jalan + kelandaian. Kosong = tanpa jalan. */
  road?: RabRoad;
  /** Revisi 17 Des: jenis tebal pasangan lantai/keramik (kosong = bawaan Keramik + spesi 5 cm). */
  floor_finish_types?: RabFloorFinishType[];
  /** Batch 22: keramik rumah (semua ruangan yang tidak diatur sendiri) & cadangan pecah (%). Kosong = belum diatur. */
  floor_tile?: RabFloorTile;
  /** 31 Des: keramik dinding universal untuk semua kamar mandi. Kosong = hitungan lama (25x40, 1,8 m) & tidak digambar di 3D. */
  wall_tile?: RabWallTile;
  floor_tile_spare?: number;
  /** Update 22 Des malam #2: nilai induk di tab Finishing — Kelvin semua lampu & Ceiling Clearance (cm) semua ruangan. Kosong = masing-masing. */
  universal?: { kelvin?: number; ceiling_cm?: number; /** Batch 23: cat dinding dalam semua ruangan. */ paint_in?: string; /** Daya (W) per jenis lampu; LED = per meter LED strip. */ watt?: Partial<Record<RabLampType | 'LED', number>>; /** Elevasi (m dari lantai ruangan) saklar, stopkontak listrik & stopkontak AC. */ elec_z?: Partial<Record<'SAKLAR' | 'STOPKONTAK' | 'AC', number>>; /** Pemipaan: elevasi pasang (m dari lantai) per jenis alat. */ fix_z?: Partial<Record<RabFixtureZKind, number>>; /** Pemipaan: ukuran pipa otomatis (inci) per bagian. Kosong = bawaan. */ pipe_inch?: Partial<Record<RabPipePart, string>>; /** Pipa otomatis dipakai. Kosong = menyala kecuali proyek punya jalur pipa manual. */ pipe_auto?: boolean; /** Elevasi ball valve ruangan & water heater (m dari lantai). */ valve_z?: number; /** Kemiringan pipa kotor, buangan & air hujan (%). Kosong = 2%. */ pipe_slope?: number; /** Gagang semua pintu (kecuali pintu garasi). */ handle?: RabDoorHandle };
  /** Pemipaan otomatis: sisi pipa & ball valve yang diatur user. */
  pipe_edits?: { moves?: RabPipeMove[]; valves?: RabPipeValve[] };
  pipe_boxes?: RabPipeBox[];
  /** Revisi 16 Des (B5): material bijian (keramik per dus, pipa per batang). */
  mat_pick?: RabMaterialPick;
  /** Import DXF (15 Des): denah hasil import yang diedit terpisah. Kosong = belum ada. */
  dxf_imports?: RabDxfImport[];
  /** Revisi 10 Des malam (hanya pandangan hitungan `calcView`, tidak disimpan): ruangan ber-area, untuk bukaan & beda peil Area. */
  calc_area_rooms?: RabRoom[];
  /** Hanya pandangan hitungan: dinding tanah sudah masuk `walls`. */
  calc_land?: true;
  /** Revisi 10 Des malam: furnitur & meja beton. */
  furniture?: RabFurniture[];
  /**
   * Revisi 10 Des malam: true = "Ruangan Dak Lantai" (RabRoom.slab / void = lantai ruangan itu sendiri).
   * Kosong = aturan lama (dak di atas ruangan). Proyek baru true; proyek lama bisa dipindah lewat tombol di Edit Ruangan.
   */
  dak_lantai?: boolean;
  /**
   * Revisi 10 Des malam: nama lantai (kunci = nomor lantai). Nomor kecil = lantai lebih bawah (0 = Basement).
   * Kunci tanpa ruangan tetap muncul di pilihan Lantai (lantai kosong yang baru ditambahkan).
   */
  floor_names?: Record<string, string>;
  rooms: RabRoom[];
  walls: RabFreeWall[];
  unit_types: RabUnitType[];
  /** Kurangi luas pintu/jendela dari bata, plester, acian & cat (Mess: ya, Omah Renon: tidak). */
  deduct_openings: boolean;
  door_w: number;
  door_h: number;
  window_w: number;
  window_h: number;
  /** Daftar tipe pintu & jendela. Kosong = dibuat dari door_w/h & window_w/h (P1, J1). */
  opening_types?: RabOpeningType[];
  /** Revisi 11 Des: tipe railing tepi void & Sisi Terbuka. Kosong = tipe bawaan (railingTypes). */
  railing_types?: RabRailingType[];
  /** Ukuran struktur (Tahap G). Kosong = ukuran bawaan. */
  structure?: RabStructure;
  /** Catatan bebas di denah (Tahap 1). */
  notes?: RabPlanNote[];
  /** 28 Des: ukuran dari alat Ukur, dan pilihan menyembunyikannya di denah (milik tiap perangkat). */
  measures?: RabMeasure[];
  measures_off?: boolean;
  /** Mode ukur dimensi dinding di denah (Tahap 1). */
  dim_mode?: DimMode;
  /** DWG Notulen 01 T1: filter dimensi multi-pilihan. Kosong/tidak ada = pakai dim_mode lama; [] = semua mati. */
  dim_modes?: DimMode[];
  /**
   * DWG Notulen 01 T1: true = P × L ruangan adalah ukuran gross / out-to-out (sudah termasuk dinding).
   * Ukuran dalam = P − 2×wall_t. Kosong/false = perilaku lama (tidak berubah).
   */
  gross_dims?: boolean;
  /** Ketebalan dinding jadi (plester, acian, cat), m. Dipakai bila gross_dims. Bawaan 0,10. */
  wall_t?: number;
  /** Tampilkan garis dimensi panjang dinding di denah. */
  show_dims?: boolean;
  /** Langkah geser pintu/jendela di kanvas (cm). Default 10 cm. */
  opening_step_cm?: number;
  /** Tangga (Tahap 4). */
  /** Mezzanine & split level. */
  mezz?: RabMezz[];
  /** Taman & kolam. */
  land?: RabLand[];
  /** 26 Des: bidang tanah (tab Luas Tanah). Hanya gambaran & acuan tempel; tidak ikut hitungan RAB dan tidak mengurangi luas bangunan. */
  plots?: RabPlot[];
  /** 27 Des: grup ruangan. */
  room_groups?: RabRoomGroup[];
  /** Cek Denah: id peringatan yang sengaja diabaikan (lihat rabCheck.ts). */
  check_skip?: string[];
  stairs?: RabStair[];
  /**
   * DWG Notulen 01 T4a: penggandaan layout unit untuk proyek multi-unit. DUPLIKAT = layout sama berjajar,
   * MIRROR = tiap unit kedua dicerminkan. Hanya tampilan/DXF; anggaran RAB tetap dihitung PER UNIT.
   */
  unit_layout?: {
    count: number;
    mode: 'DUPLIKAT' | 'MIRROR';
    /** Notulen 02: nama tiap unit (urut unit). */
    names?: string[];
    /** Update 10 Des: unit duplikat ke-k (indeks 1..) ikut dihitung RAB (volume unit asli ditambahkan). Kosong = tidak. */
    rab?: boolean[];
    /** Update 10 Des: unit ke-k yang sudah dijadikan unit berbeda (ruangan & tangga nyata dengan unit_k = k). */
    detached?: number[];
    /** Update 10 Des: kunci sloof dihapus yang ikut disalin ke unit berbeda ke-k (dibuang saat dikembalikan). */
    sloof_keys?: Record<number, string[]>;
    /** Update 22 Des: sama seperti sloof_keys, untuk beams_removed. */
    beam_keys?: Record<number, string[]>;
  };
  /** DWG Notulen 01 T4b: Area (parkir, taman, balkon, rooftop, atap, topian, garasi). */
  areas?: RabArea[];
  /** DWG Notulen 01 T4b: vegetasi, mobil, motor. */
  objects?: RabObject[];
  /** Tahap 5: kolom saran sistem yang diubah user (K1 ↔ KP). */
  column_overrides?: RabColumnOverride[];
  /** Tahap 5: kolom praktis manual. */
  manual_columns?: RabManualColumn[];
  /** Tahap 5: segmen sloof otomatis yang dihapus user (kunci segmen). */
  sloof_removed?: string[];
  /** Tahap 5: segmen sloof tambahan manual. */
  sloof_added?: RabSloofSegment[];
  /** Update 22 Des: segmen balok otomatis (induk/ring) yang dihapus atau diganti user: "lantai:x1,y1-x2,y2" (cm);
   * lantai = lantai dinding di bawah balok, awalan "A" = balok milik Area. */
  beams_removed?: string[];
  /** T6d: balok induk/anak manual. */
  beams_added?: RabBeamAdded[];
  /** Update 22 Des malam: balok anak/gantung manual di dinding. */
  wall_beams?: RabWallBeam[];
  /** Lisplang beton: pengaturan tiap lantai dak (kunci = nomor lantai). */
  lisplang?: Record<string, RabLispFloor>;
  /** Revisi 14 Des: balok struktur lantai baru menumpu kolom lantai ini (SAME, bawaan) atau kolom lantai bawah (BELOW). */
  beam_attach?: 'SAME' | 'BELOW' | 'FREE';
  /** Revisi 14 Des: segmen plint otomatis yang dihapus user (kunci "x1,y1-x2,y2" cm, per lantai "f:kunci"). */
  plint_removed?: string[];
  /** Revisi 14 Des: plint tambahan manual (m). */
  plint_added?: RabPlintSegment[];
  /** Revisi 14 Des: sisi fasad bangunan (tidak memakai cat waterproofing eksterior). Kosong = Selatan (Depan). */
  /** Revisi 14 Des: Rooftop. Kosong = tidak ada rooftop. */
  rooftop?: RabRooftop;
  wp_facade?: 'S' | 'T' | 'U' | 'B' | 'NONE';
  /** Batch 20: isian kop & pilihan terakhir lembar gambar kerja. */
  work_sheet?: RabWorkSheet;
  /** Batch 19: true = muka luar bercat waterproofing tetap dihitung juga di Pengecatan dinding (cat dobel). Kosong = sekali. */
  wp_paint_both?: boolean;
  /** Revisi Batch 19: true = parapet & dinding tambahan tidak memakai cat waterproofing eksterior (cukup cat dinding). */
  wp_parapet_off?: boolean;
  /** Revisi 14 Des: tinggi waterproofing 2 komponen naik ke dinding (cm, 50–100). Kosong = 50. */
  wp_upstand_cm?: number;
  /** Update 22 Des: jumlah lapis cat (alkali, dinding, plafon). Kosong = 1 / 3 / 3. Lihat rabPaintCoats.ts. */
  paint_coats?: { ALKALI?: number; DINDING?: number; PLAFON?: number };
  /** Update 22 Des: bahan dinding utama. Kosong = hebel. Lihat rabWallMat.ts. */
  wall_mat?: 'HEBEL' | 'BATA_MERAH' | 'BATAKO';
  /** T7: pemipaan & sanitasi. */
  plumbing?: RabPlumbing;
  /** Tahap 5: filter tampilan balok di denah & DXF (sloof, balok struktur lantai, ring balok atap). */
  beam_view?: ('SLOOF' | 'BALOK' | 'RING')[];
}

/** Ukuran struktur beton (m). */
export interface RabStructure {
  /** Mutu beton (mis. "K-225") dan isi 1 sak semen (kg) untuk hitungan sak semen cor. */
  con_grade?: string;
  /** Mutu beton dak saja. Kosong = sama dengan `con_grade`. */
  con_grade_dak?: string;
  sack_kg?: number;
  /** Kolom induk (K1): panjang P (m). */
  col_size: number;
  /** Kolom praktis (KP): panjang P (m). */
  prac_size: number;
  /** Notulen 02 (F): lebar L kolom induk / praktis (m). Kosong = sama dengan P (kolom bujur sangkar lama). */
  col_l?: number;
  prac_l?: number;
  /**
   * Notulen 02 (F): kolom praktis otomatis di tengah sisi dinding (tiap max_span). Kosong = ya (proyek lama tidak berubah);
   * proyek baru dibuat dengan false.
   */
  auto_kp?: boolean;
  /** Jarak maksimum antar kolom di sepanjang dinding (m). */
  max_span: number;
  /** Tinggi balok induk (dan ring balok bila ring_h kosong). */
  beam_h: number;
  beam_w: number;
  /** Revisi 20 Des: ukuran Ring Balok (di atas dinding lantai teratas / tepat di bawah Rooftop). Kosong = sama dengan balok induk. */
  ring_w?: number;
  ring_h?: number;
  /** Tebal dak / plat lantai beton. */
  slab_t: number;
  /** Cakar ayam (foot plat): sisi, tebal plat, kedalaman galian. */
  foot_size: number;
  foot_t: number;
  foot_depth: number;
  /** Sloof lebar × tinggi. */
  sloof_w: number;
  sloof_h: number;
  /** DWG Notulen 01 T5: tinggi kolom/balok tanam dari dasar tanah (m). Kosong/0 = perilaku lama. */
  tanam_h?: number;
  /** Lebar dudukan kiri/kanan balok gantung (m). Dipakai di Tahap 6. */
  hang_seat?: number;
  /** Lebar (tebal) balok gantung (m). Kosong = tebal bahan dinding tanpa plester (hebel/batako 10 cm, bata merah 11 cm). */
  hang_w?: number;
  /** QA 18 Des: tinggi balok gantung (m). Kosong = 0,15. */
  hang_h?: number;
  /** Balok anak lebar × tinggi (m). */
  anak_w?: number;
  anak_h?: number;
  /** Besi tulangan: panjang hak, stek, dan isi besi tiap jenis (kosong = bawaan, lihat rabRebar). */
  rebar?: RabRebar;
}

/** Pelat bertulang anyaman: jumlah batang `n` = lapis, `begel_d` = diameter tulangan bagi, `begel_s` = jarak keduanya. */
export type RabRebarMatKind = 'CAKAR' | 'TANGGA' | 'DAK' | 'TOPIAN' | 'LISPLANG';
export type RabRebarKind = 'K1' | 'KP' | 'SLOOF' | 'INDUK' | 'RING' | 'ANAK' | 'GANTUNG' | RabRebarMatKind;

/** Isi besi satu jenis kolom/balok. Diameter dalam mm, jarak begel dalam m. */
export interface RabRebarSpec {
  /** Jumlah batang tulangan utama (pelat: jumlah lapis). */
  n: number;
  d: number;
  ulir?: boolean;
  begel_d: number;
  begel_s: number;
  /** Tangga: jumlah tulangan siku tiap anak tangga (4–8), berdiameter tulangan bagi. */
  siku?: number;
  /** Selimut beton (m): jarak muka beton ke sisi luar begel. Kosong = bawaan jenisnya. */
  cover?: number;
  /** Selimut di sisi kedua (kolom: sisi panjang, balok: atas & bawah), bila ukuran begel P × L diisi sendiri. Kosong = `cover`. */
  cover_l?: number;
  /** Diameter begel jenis ini diputus dari Begel Universal. */
  begel_free?: boolean;
  /** Letak batang selain 4 sudut, pecahan -1..1 dari kotak dalam begel [lebar, tinggi]; tinggi +1 = atas. Kosong = otomatis. */
  at?: [number, number][];
}

/** Semua panjang dalam meter. */
export type RabColJoin = 'BALOK' | 'DAK';
/** Panjang hak menurut SNI 2847:2019, dihitung dari diameter besinya. */
export type RabHookStd = 'SNI90' | 'SNI180' | 'SNI135';
export interface RabRebar {
  /** Hak ujung tulangan (m). Tidak dipakai bila `hook_std` terisi. */
  hook?: number;
  hook_std?: RabHookStd;
  begel_std?: RabHookStd;
  anchor?: number;
  stek?: number;
  stek_roof?: number;
  /** Lama: stek kolom praktis termasuk hak. Diganti `kp_out` (24 Des), tidak dibaca lagi. */
  kp_stek?: number;
  /** Stek kolom praktis yang menonjol di atas balok (m). */
  kp_out?: number;
  /** Besi kolom praktis yang masuk ke balok induk di atasnya, paling banyak setinggi baloknya (m). */
  kp_beam?: number;
  /** Besi kolom lantai atas: ditanam di balok induk lantai bawahnya, atau di atas dak & disambung ke stek (bawaan). */
  col_join?: RabColJoin;
  begel_hook?: number;
  cover?: number;
  spec?: Partial<Record<RabRebarKind, Partial<RabRebarSpec>>>;
  /** Jarak begel (m) kolom atau ruas balok yang dilepas dari pengaturan universal; kunci = letaknya di denah (lihat rabRebar). */
  own?: Record<string, number>;
  /** Ukuran Begel Universal: diameter begel (mm) semua kolom & balok, kecuali yang diputus. Kosong = mati. */
  begel_uni?: number;
  /** Diameter begel (mm) kolom atau ruas balok yang diputus; kunci sama dengan `own`. */
  own_d?: Record<string, number>;
}

/** DWG Notulen 01 T5: jenis komponen di Master Ukuran Struktur. */
export type StructureComponentType =
  | 'CAKAR_AYAM'
  | 'KOLOM_INDUK'
  | 'KOLOM_TANAM'
  | 'KOLOM_PRAKTIS'
  | 'DAK'
  | 'DINDING'
  | 'BALOK_INDUK'
  | 'BALOK_GANTUNG'
  | 'RING_BALOK'
  | 'BALOK_ANAK'
  | 'SLOOF';

/** Template ukuran struktur (Settings › Master Data › Master Ukuran Struktur). Ukuran dalam cm. */
/**
 * Revisi 10 Des malam (Grup 6): Master Finishing — simbol gambar furnitur/sanitasi/pemipaan yang bisa diganti
 * dengan file impor (DXF, SVG, PNG/JPG). Garis disimpan ternormalisasi ke kotak 0..1 (y ke bawah).
 */
export interface MasterFinishingAsset {
  asset_id: string;
  name: string;
  /** Simbol bawaan yang diganti (jenis furnitur / titik sanitasi). Kosong = aset bebas (bisa ditaruh sebagai furnitur "Aset"). */
  target?: string;
  format: 'DXF' | 'SVG' | 'IMG';
  /** Ukuran bawaan (m): lebar P × dalam L. */
  w_m: number;
  l_m: number;
  lines?: [number, number, number, number][];
  /** Lingkaran/busur: cx, cy, r (relatif lebar), a0, a1 (derajat), r relatif tinggi. */
  arcs?: [number, number, number, number, number, number?][];
  /** Gambar raster (data URL, maks ±300 KB). */
  image?: string;
  /** 29 Des: Desain Lantai — bahan, ukuran keping, isi per dus & warna rata-rata gambar. */
  tile?: RabFloorTile;
  created_at: string;
  updated_at?: string;
}

export interface MasterStructureSize {
  structure_size_id: string;
  component_type: StructureComponentType;
  template_name: string;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  extra_specs?: Record<string, number>;
  created_at: string;
  updated_at?: string;
}

/** 31 Des: rincian yang diringkas ke satu baris RAB (pembesian, amplas & alkali, kuda-kuda, parapet). Tampil di menu RAB Detail. */
export interface RabItemPart {
  /** Kunci saran aslinya (dwgRefOf). */
  ref: string;
  name: string;
  unit: string;
  volume: number;
  explain?: string | null;
  /** true = volumenya ikut dijumlahkan ke volume barisnya. */
  add?: boolean;
}

export interface RabWorkItem {
  id: string;
  rab_id: string;
  progress_master_id: string | null;
  sort_order: number;
  work_name: string;
  block_group: string | null;
  volume: number;
  unit: string;
  unit_price_rab: number;
  rap_mode: RapMode;
  unit_price_rap: number;
  highlight_status: HighlightStatus;
  is_discountable: boolean;
  created_at: string;
  updated_at: string;
  /** Lokal (tidak ada kolom SQL): jenis baris lembar. Kosong = ITEM. */
  row_type?: RabRowType;
  /**
   * Lokal: true = fase (progress_master_id) dipilih manual lewat kolom Fase, sehingga tebakan
   * otomatis dari uraian tidak menimpanya lagi.
   */
  phase_manual?: boolean;
  /**
   * Lokal: AUTO = volume dihitung dari Ruangan & Ukuran (⚡), MANUAL = diketik/ditimpa (✎).
   * Kosong = data lama: dianggap MANUAL bila volume sudah diisi (>1).
   */
  volume_mode?: 'AUTO' | 'MANUAL';
  /** DWG Notulen 01 T2: asal baris dari Saran RAB Lengkap (`<bagian>|<uraian stabil>`). Kosong = bukan dari DWG. */
  dwg_source_ref?: string | null;
  /** DWG Notulen 01 T2: rumus asal volume hasil kalkulasi DWG Builder (audit trail). */
  volume_formula_text?: string | null;
  /** DWG Notulen 01 T2: volume sebelum pembaruan terakhir dari DWG. */
  previous_volume?: number | null;
  /** DWG Notulen 01 T2: true = volume baru saja diperbarui dari DWG (tooltip Volume Diperbarui). */
  is_volume_updated?: boolean;
  /** QA 11 Des 2026: tab lembar (RabHeader.tabs). Kosong / 'main' = Tab 1. */
  tab_id?: string | null;
  /** 31 Des: rincian baris gaya RAB lama (lihat rabFold.ts). */
  detail?: RabItemPart[] | null;
  /** 31 Des: asal harga bila diisi dari RAB lama ("Proyek X (2026)"). Kosong lagi begitu harganya diketik sendiri. */
  price_source?: string | null;
  /** 31 Des: satuan diganti dari satuan asalnya (lihat rabUnitConv.ts). */
  unit_conv?: RabUnitConv | null;
}

/** Satuan asal baris dan cara kembali ke sana. */
export interface RabUnitConv {
  unit: string;
  /** Volume baru = volume asal × k; null = tidak bisa dikonversi (volume 1, jumlah tetap). */
  k: number | null;
  /** Volume & harga satuan asal saat satuan diganti. */
  volume: number;
  price: number;
  /** Harga satuan yang dipasang saat diganti: kalau belum diubah, harga asal dikembalikan. */
  set: number;
}

export interface RabRapBreakdown {
  id: string;
  work_item_id: string;
  cost_category: CostCategory;
  material_id: string | null;
  asset_sku_id: string | null;
  item_name: string;
  qty: number;
  unit: string;
  unit_price_rap: number;
  is_sisa_proyek_or_owned: boolean;
  notes: string | null;
  created_at: string;
}

export interface RabHistoricalImport {
  id: string;
  rab_year: number;
  old_project_name: string;
  /** Tanggal RAB (YYYY-MM-DD atau YYYY-MM) untuk urutan proyek terakhir; kosong = tahunnya saja. */
  rab_date?: string | null;
  file_name: string | null;
  items_extracted: number;
  imported_by: string | null;
  created_at: string;
}

export interface RabWorkMaster {
  id: string;
  work_name: string;
  normalized_name: string;
  phase_name: string | null;
  unit: string;
  unit_price: number;
  source_type: WorkMasterSource;
  import_id: string | null;
  project_id: string | null;
  reference_year: number;
  created_at: string;
}

export interface RabCompanionRule {
  id: string;
  trigger_keyword: string;
  suggested_category: CostCategory;
  suggested_item_name: string;
  suggested_unit: string | null;
  is_system_default: boolean;
  created_at: string;
}

export interface RabAddendum {
  id: string;
  rab_id: string;
  addendum_code: string;
  title: string | null;
  status: AddendumStatus;
  approved_at: string | null;
  created_at: string;
}

export interface RabAddendumItem {
  id: string;
  addendum_id: string;
  progress_master_id: string | null;
  work_item_id: string | null;
  work_name: string;
  change_type: AddendumChangeType;
  /** Positif untuk TAMBAH, negatif untuk KURANG. */
  volume_delta: number;
  unit: string;
  unit_price_rab: number;
  unit_price_rap: number;
}

export interface RabDataSnapshot {
  rab_headers: RabHeader[];
  rab_work_items: RabWorkItem[];
  rab_rap_breakdowns: RabRapBreakdown[];
  rab_historical_imports: RabHistoricalImport[];
  rab_work_masters: RabWorkMaster[];
  rab_companion_rules: RabCompanionRule[];
  rab_addendums: RabAddendum[];
  rab_addendum_items: RabAddendumItem[];
}

/**
 * Batch template: satu ruangan (mis. kamar mandi lengkap) atau seluruh denah rumah yang disimpan untuk dipakai di proyek
 * lain. `site` = denah kecil berisi ruangan, struktur, bukaan & isinya saja (lihat rabTemplate.ts).
 */
export type RabTemplateKind = 'ROOM' | 'HOUSE';
export interface RabTemplate {
  id: string;
  kind: RabTemplateKind;
  name: string;
  site: RabSiteModel;
  /** Ukuran kotak denah (m) & luas lantai (m²), untuk kartu daftar. */
  w: number;
  l: number;
  area: number;
  rooms: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

/** Versi denah: isi satu lantai sebelum dihapus total, ditimpa, atau diganti versi lain. Dibuang otomatis sesudah 7 hari. */
export interface RabPlanBackup {
  id: string;
  rab_id: string;
  floor: number;
  reason: 'HAPUS' | 'TIMPA' | 'PULIH';
  /** Nama import yang menimpa. */
  source?: string;
  /** false = ruangan baru dihapus sebagian; belum tampil di daftar versi. */
  full: boolean;
  /** Jumlah ruangan di lantai itu. */
  rooms: number;
  site: RabImportSite;
  created_at: string;
}

export const RAB_TABLES = [
  'rab_headers',
  'rab_work_items',
  'rab_rap_breakdowns',
  'rab_historical_imports',
  'rab_work_masters',
  'rab_companion_rules',
  'rab_addendums',
  'rab_addendum_items',
] as const;
export type RabTableName = (typeof RAB_TABLES)[number];

/**
 * Revisi 16 Des (Rooftop & material): Master Spesifikasi Material — ukuran per biji/lembar/batang + overlap, berversi.
 * Milik RaB.Ku (CRUD + riwayat), ditautkan ke Master Barang GudanKu (material_id) dan ikut tampil di GudanKu.
 * Aturan SKU: SKU tetap sama selama produknya sama (merek/tipe/ukuran nominal/kode pabrik); perubahan ukuran nyata
 * (mis. menyusut) = versi spek baru dengan tanggal berlaku. Batch stok memakai versi yang berlaku pada tanggal masuknya.
 */
export type MaterialSpecGroup = 'ATAP' | 'FINISHING' | 'PEMIPAAN' | 'SANITASI' | 'LISTRIK' | 'LAIN';
/** Cara hitung: BIJI = grid bertumpuk (genteng); LEMBAR = lembaran selebar efektif × panjang sisi; LUAS = per m²; BATANG = panjang per batang; UNIT = per buah. */
export type MaterialSpecCalc = 'BIJI' | 'LEMBAR' | 'LUAS' | 'BATANG' | 'UNIT';
/** Bentuk genteng di gambar & 3D: S = gelombang S (Espanica), M = gelombang landai (Milenio, M-Class), FLAT = datar. */
export type RoofTileProfile = 'S' | 'M' | 'FLAT';
export type RoofMaterialKind =
  | 'GENTENG_BETON'
  | 'GENTENG_TANAH_LIAT'
  | 'GENTENG_KERAMIK'
  | 'UPVC'
  | 'SPANDEK'
  | 'ZINCALUME'
  | 'GENTENG_METAL'
  | 'KACA_MEMBRAN'
  | 'POLIKARBONAT';

export interface MaterialSpecVersion {
  id: string;
  /** Tanggal berlaku (YYYY-MM-DD). Versi aktif = valid_from terbaru yang ≤ hari ini. */
  valid_from: string;
  /** Panjang (arah kemiringan atap / arah pasang) & lebar per biji/lembar (cm). */
  p_cm?: number;
  l_cm?: number;
  /** Tumpang (overlap) arah panjang & arah lebar (cm). Efektif = ukuran − overlap. */
  overlap_p_cm?: number;
  overlap_l_cm?: number;
  /** LEMBAR: panjang maksimum per lembar (m); lebih panjang = disambung dengan overlap_p. BATANG: panjang per batang (m). */
  len_m?: number;
  /** Isi per kemasan (mis. keramik per dus), bila belum ada di Master Barang. */
  pcs_per_pack?: number;
  /** % sisa potong / pecah. */
  waste_pct?: number;
  /** Kemiringan atap minimum (derajat). */
  min_pitch_deg?: number;
  /** Berat per biji/lembar (kg). */
  weight_kg?: number;
  note?: string;
  created_at: string;
  created_by?: string | null;
}

export interface MasterMaterialSpec {
  spec_id: string;
  name: string;
  group: MaterialSpecGroup;
  calc: MaterialSpecCalc;
  /** Jenis material atap (khusus group ATAP). */
  roof_kind?: RoofMaterialKind;
  /** Tautan ke Master Barang GudanKu. Kosong = belum ditautkan. */
  material_id?: string | null;
  /** Riwayat versi (urut valid_from naik). Minimal 1. */
  versions: MaterialSpecVersion[];
  is_archived?: boolean;
  created_at: string;
  updated_at: string;
}
