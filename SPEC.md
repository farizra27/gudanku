# SPEC.md — Aplikasi Web Manajemen Pergudangan & Aset Konstruksi (Mobile-First PWA)

> **ARSITEKTUR & TECH STACK:**
> Next.js 15 (App Router) + TypeScript + Tailwind CSS + Lucide Icons + Dexie (IndexedDB Offline Queue) + Supabase (PostgreSQL, Auth, Storage) + PWA (`public/manifest.json` & `public/sw.js`).

---

## 1. Struktur Navigasi Sidebar & Hak Akses (RBAC)

### Pembagian Peran (*Role*)
* **`OWNER`:** Akses penuh ke seluruh fitur, *checklist* task proyek, konfirmasi perpindahan fase progres kerja, persetujuan barang rusak/dibuang/hilang, CRUD Master Progres Kerja & Master Task, serta manajemen **Daftar Pengguna**.
* **`ADMIN_GUDANG`:** Operasional keluar-masuk barang, Kirim Barang ke Proyek / transfer antar gudang / retur, masuk supplier, scan QR, dan pembaruan stok/kondisi barang.
* **`MANDOR`:** Memantau inventaris aset & material serta progres pekerjaan pada proyek aktif. *Notulen 6:* boleh melakukan Cross-Check Bongkar Muat dan mengajukan Purchase Request (PR).
* **Izin Lihat & Input Harga (Notulen 6):** kolom `users.can_view_prices` (default `TRUE`). Hanya OWNER yang bisa mengubahnya, lewat toggle di Settings › Daftar Pengguna (khusus baris `ADMIN_GUDANG`). Bila OFF, semua input harga, nominal rupiah (tampil `Rp •••`), harga satuan PO, valuasi, dan menu Riwayat Harga disembunyikan; input jumlah (qty) tetap jalan. ⚠️ Penyembunyian hanya di tampilan: data harga tetap ada di `sync_records` yang bisa dibaca semua anggota aktif.

### Urutan Menu Sidebar (Desktop Fixed Sidebar + Mobile Slide-Over Drawer & Bottom Bar)
* **Tombol Aksi Utama Paling Atas:** **`+ Kirim Barang ke Proyek`** (Notulen 5: label UI baru untuk "Surat Jalan Keluar"; nama internal & tabel DB tetap) -> menuju `/mutasi-barang?tab=transfer&mode=outbound`.
* **Kelompok Menu Utama:**
  1. **`Dashboard`** (`/`)
  2. **`Mutasi Barang`** (`/mutasi-barang`)
  3. **`Proyek`** (`/proyek`, `/proyek/[id]`, `/proyek/tasks`)
  4. **`Pembelian`** (`/pembelian?tab=pr|po|supplier`) — *Notulen 6*. Badge = PR menunggu OWNER.
* **`<hr />` (Garis Pemisah)**
* **Kelompok Menu Inventaris Lokasi:**
  4. **`Barang di Proyek`** (`/barang-di-proyek`)
  5. **`Barang di Gudang`** (`/barang-di-gudang`)
* **`<hr />` (Garis Pemisah)**
* **Kelompok Menu Master:**
  6. **`Aset`** (`/aset` — Master Aset / Katalog SKU)
  7. **`Material`** (`/material`)
  8. **`Progres Kerja`** (`/progres-kerja`)
  9. **`Riwayat Harga`** (`/riwayat-harga`) — *Notulen 4*.
  * ~~`Gudang`~~ — *Notulen 8.1*: dihapus dari Sidebar, pindah ke **Settings › Master Data › Gudang** (CRUD gudang Nama/Alamat/PIC + total aset/material per gudang, `src/components/WarehousePanel.tsx`). Hapus gudang hanya OWNER, gudang default tidak bisa dihapus, gudang harus kosong. Rute lama `/gudang` tetap bisa dibuka.
* **Judul aplikasi di Sidebar** + *Notulen 8.1* toggle switch **Mode Siang / Malam** tepat di sebelah kanannya.
* **Bottom Menu (`mt-auto`):**
  10. **`Settings`** (`/settings`) — *Notulen 9*: menu **listing vertikal** dengan deskripsi singkat per menu (bukan tab horizontal): `Pengaturan Akun` (semua role) → `Pengaturan Aplikasi` (semua role: tema + ukuran font) → `Master Data` (`OWNER` & `ADMIN_GUDANG`: `Master Barang`, `Master Skala Satuan`, `Master Kategori`, `Master Posisi Akurat`, `Gudang`) → `Arsip SKU & Material (Recycle Bin)` (OWNER) → `Daftar Pengguna` (OWNER) → `Data Dummy QA` (OWNER). Di HP, membuka menu menampilkan isinya + tombol `‹ Settings` untuk kembali.

---

## 2. Pemisahan Master SKU Aset vs Unit Satuan (`Assets` & `Asset_Units`)

1. **Master Aset / Katalog SKU (`Assets`):**
   * Mengelompokkan unit berdasarkan **Kategori + Nama Barang + Ukuran/Spesifikasi** (mengabaikan warna).
   * Format ID SKU (Notulen 3): `[Prefix Kategori]-[3 konsonan nama]-[angka ukuran / 001]` dengan tanda minus (misal `MSN-MKT-001`, `SMN-RDT-050`).
   * Format ID Material: `[Prefix Kategori]-[3 konsonan nama]-[Kode Pabrik atau angka]` (misal `KRM-RMN-KIH097`). Material hanya digabung ke record lama bila **Kode Pabrik sama**.
   * **ID lama tidak diubah.** SKU/Unit/Material yang sudah ada (termasuk unit lama yang memakai tanda minus) tetap memakai ID lamanya agar stiker QR yang sudah tercetak tetap valid. Aturan format baru hanya berlaku untuk barang yang dibuat setelah update ini.
   * Total unit dan valuasi agregat hanya menghitung unit berstatus **`Sehat`** (tidak memasukkan `Rusak`, `Dibuang`, atau `Hilang`).
2. **Unit Satuan (`Asset_Units`):**
   * `1 ID = 1 fisik barang` **tanpa tanda minus**: `[3 konsonan nama][kode Warna 3 huruf][angka ukuran / 001]` + `[2 digit urut]` bila unit lebih dari 1 (misal `TGRORG500`, `TGRORG50001`, `BSCNVY001`).
   * Bila S/N diisi, 3 karakter terakhir S/N ditambahkan di belakang (misal `MKTBRU738KHN`). Input S/N per unit opsional dan muncul bila jumlah unit > 1; S/N unik (dicek sebelum simpan).
   * Harga beli disimpan **per unit** (`asset_units.purchase_price`) beserta `supplier_name`.
   * Dilacak secara individual pada `/barang-di-gudang` dan `/barang-di-proyek`, mendukung status kedatangan `Baru Tiba`, kondisi `Sehat` / `Rusak` (ditahan di proyek atau langsung ditransfer ke gudang), serta penghapusan `Dibuang` / `Hilang` per ID unit spesifik.

---

## 3. Skema Database & Migrasi Aman

* `supabase/schema.sql`: Skema lengkap tabel relasional PostgreSQL.
* `supabase/migration_update2.sql`: Migrasi aman non-destruktif (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, serta migrasi data QA existing ke `asset_units` tanpa `DROP TABLE`).
* `supabase/seed.sql`: Seed data awal lengkap untuk pengujian end-to-end.
* `supabase/migration_notulen3_4.sql` (**Notulen 3 & 4**, jalankan setelah dua file di atas; aman dijalankan berulang, tanpa `DROP TABLE`):
  * Tabel baru `master_categories` (14 kategori standar, `prefix_code` UNIQUE + trigger kunci prefix + trigger larang hapus kategori yang masih dipakai), `project_unit_requests` (Minta Unit Tambahan), `asset_repairs` (bukti perbaikan: foto nota, video, nama tempat), view `v_price_history`.
  * `surat_jalan_batches` dibuat bila belum ada (schema lama belum punya, sehingga 2 baris ALTER di `migration_update2.sql` gagal).
  * Kolom baru: `assets.category_id`, `assets.is_project_standby`; `asset_units.serial_number` (unik), `supplier_name`; `materials.category_id`, `is_fifo`, `factory_code`; `material_stocks.entry_date`, `purchase_price`, `supplier_name`, `position_detail`, `qty_received`, `received_at`.
  * CHECK diperluas: `movement_type` + `MASUK_SUPPLIER`, satuan `Box` (data `Dus` otomatis jadi `Box`), status fase `DITUNDA`.
  * Migrasi data: kategori lama dipetakan ke kategori standar (atau dibuat kategori custom), batch material lama diisi tanggal masuk & harga.
* `supabase/migration_notulen5.sql` (**Notulen 5 — Multi-Gudang**, jalankan setelah file-file di atas; aman dijalankan berulang, tanpa `DROP TABLE`):
  * Tabel baru `warehouses` (seed `Gudang Utama` sebagai `is_default`, hanya 1 default), `master_accurate_positions` (`scope_type` `GUDANG` per `warehouse_id` / `PROYEK` shared dengan `warehouse_id` NULL; seed posisi standar), `external_price_references` (+ view `v_price_history_all`), `app_settings` (1 baris, `enable_security_questions` default TRUE).
  * Semua `asset_units` & `material_stocks` yang berada di gudang otomatis ditautkan ke Gudang Utama (`warehouse_id`).
  * Kolom baru: `assets.is_archived`, `archived_at`, `is_dummy`; `asset_units.is_dummy`, `warehouse_id`, `position_detail`; `material_stocks.warehouse_id`; `surat_jalan_batches.origin_location`, `destination_location`; `users.security_question_1/2`, `security_answer_1/2`, `password_display`, `has_set_security_questions`.
  * CHECK diperluas: `movement_type` / `trx_type` + `TRANSFER_GUDANG`, `batch_type` + `TRANSFER_PROYEK` & `TRANSFER_GUDANG`.
  * Sudah diuji 2x berturut-turut di PostgreSQL 16 lokal tanpa error.
* `supabase/migration_opname_proyek.sql` (**Opname Proyek**, jalankan setelah `migration_notulen9.sql`; aman dijalankan berulang, tanpa `DROP TABLE`): CHECK `trx_type` + `OPNAME_PROYEK`; kolom baru `material_transactions.task_checklist_id`, `task_name`. Diuji 2x berturut-turut di PostgreSQL 16 lokal. Dexie tidak berubah versi (field baru opsional).
* **Dexie (IndexedDB lokal):** versi skema 4 dengan `upgrade()` non-destruktif (`migrateToNotulen34` lalu `migrateToNotulen5`): tabel baru `warehouses`, `accurate_positions`, `price_references`; unit & stok di gudang ditautkan ke Gudang Utama. Data QA lama tetap utuh (diuji: semua ID unit sama sebelum & sesudah upgrade).
* **Lokasi tetap berupa nama** (`current_location`, `location_name`): nama gudang dikenali lewat tabel `warehouses`; mengganti nama gudang ikut memperbarui lokasi barang.

---

## 3c. Multi-Gudang, Mutasi & Keamanan Akun (Notulen 5)

* **Mutasi → Transfer Barang** punya 3 mode dengan struktur keranjang yang sama (ikon foto di kiri, jumlah di kiri ikon hapus):
  1. `Kirim Barang ke Proyek`: asal = gudang; tujuan = proyek aktif **atau gudang lain** (transfer antar gudang, batch `TRANSFER_GUDANG`).
  2. `Transfer Antar Proyek`: asal proyek → proyek tujuan langsung (batch `TRANSFER_PROYEK`).
  3. `Retur Sisa & Alat`: asal proyek → gudang tujuan yang dipilih.
  * **1 keranjang = 1 lokasi asal.** Barang dari lokasi lain dan tujuan yang sama dengan asal ditampilkan nonaktif dengan keterangan.
  * `Posisi Akurat Tujuan` (opsional) mengikuti tujuan: posisi gudang tersebut, atau posisi proyek (shared).
  * Dropdown barang menampilkan `Nama (Lokasi)` di kiri & jumlah di kanan; ID tidak ditampilkan tetapi pencarian tetap cocok dengan ID, S/N, dan Kode Pabrik.
  * Sebelum autofill (dari Dashboard, kartu Proyek, atau tab Urgent) muncul dialog **pilih sumber barang** (gudang atau proyek lain). Tab Urgent punya tombol `Kirim Barang` per proyek. Item Saran Retur yang sudah ada di keranjang dinonaktifkan. Sub-tab Saran Retur tidak lagi melompat ke Transfer.
* **Super Delete SKU** (Master Aset): hanya muncul bila SKU tidak punya unit Sehat/Rusak **dan** namanya ganda dengan SKU lain. Wajib konfirmasi OWNER (password OWNER bila user aktif bukan OWNER). SKU **diarsipkan** (`is_archived`), bukan dihapus permanen; hilang dari daftar & autocomplete Tambah Barang, bisa dipulihkan di Settings › Master Data › Arsip SKU.
* **Data Dummy QA** (OWNER): generate unit Satuan/Batch (prefix SKU `DMY`, badge `DUMMY`) dengan jumlah Rusak & lokasi pilihan. Unit dummy bisa diuji lewat `Perbaiki` tanpa nota/video/nama tempat. Hapus per unit atau `Hapus Semua Dummy` (hanya data bertanda dummy beserta riwayatnya).
* **Security Question:** saat toggle global ON (default, diatur OWNER), setiap user wajib mengisi 2 pertanyaan keamanan pada login pertama (pilih saran atau tulis sendiri). Kata sandi tampil tersamar dengan ikon mata; melihat atau mengubahnya wajib menjawab benar salah satu pertanyaan (dipilih acak). Jawaban disimpan dalam huruf kecil. OWNER bisa me-reset pertanyaan user lain di Daftar Pengguna.
  * ⚠️ Mode lokal: `password_display` menyimpan kata sandi dalam bentuk yang bisa dibaca (sesuai permintaan) dan tidak ada login sungguhan. **Mode Online (bagian 3d) menggantinya:** password hanya di Supabase Auth (terenkripsi), fitur "lihat password" dihapus (keputusan user 29-11-2026), field `password`/`password_display` tidak pernah dikirim ke cloud.

---

## 3d. Mode Online: Login & Sinkronisasi Multi-HP (Online 1)

* **Aktif otomatis** bila `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` diisi saat build (mis. Environment Variables Vercel). Tanpa itu aplikasi berjalan persis seperti mode lokal (pemilih akun uji, tanpa login, data QA di IndexedDB tetap).
* **Env server** (tanpa awalan `NEXT_PUBLIC_`, tidak pernah ke browser): `SUPABASE_SERVICE_ROLE_KEY` (membuat/mengatur akun login) dan `GUDANKU_SETUP_CODE` (kode sekali pakai untuk membuat OWNER pertama).
* **Database:** jalankan `supabase/migration_online1.sql` (non-destruktif, aman diulang). Tabel baru:
  * `app_accounts` — akun login Supabase Auth ↔ `users.user_id` aplikasi + role + status aktif. Hanya diubah server lewat API.
  * `sync_records` — cermin semua tabel Dexie (`table_name`, `row_id`, `data` JSONB, `deleted`, `updated_at` jam server). Tabel relasional lama (`schema.sql` dst.) tidak dipakai mode online dan tidak disentuh.
  * **RLS:** pengunjung tanpa login tidak bisa membaca apa pun. Akun login yang tidak terdaftar di `app_accounts` / nonaktif juga tidak bisa. Master Progres Kerja & Task (`task_masters`, `task_master_requirements`, `work_progress_masters`, `progress_task_mappings`, `progress_master_requirements`) dan pengaturan bersama hanya bisa diubah OWNER. Data `users`: OWNER bebas; pengguna lain hanya baris miliknya tanpa mengubah role. Browser tidak bisa DELETE (hapus = tombstone `deleted = true`). Trigger server membuang field password dari data `users`.
* **API (Next.js route, butuh server):** `GET /api/auth/status`, `POST /api/auth/bootstrap` (OWNER pertama, wajib Kode Setup, hanya saat belum ada akun), `GET|POST /api/auth/users` (OWNER: buat login, ubah role/status/email, atur ulang password, hapus), `POST /api/auth/verify-owner` (konfirmasi password OWNER untuk Super Delete oleh ADMIN_GUDANG).
* **Alur login:**
  1. Belum ada akun → layar **Setup Pertama** (Kode Setup, nama, email, password) membuat OWNER.
  2. Layar **Masuk** (email + password). Sesi tersimpan di HP sehingga aplikasi tetap bisa dibuka & dipakai offline. Tombol `Keluar` di header menggantikan pemilih akun uji.
  3. Pertama kali akun dipakai di HP/browser itu → layar **inisialisasi perangkat**: bila cloud sudah berisi data → `Ambil data dari cloud` (data lokal diganti; tersedia `Unduh cadangan` JSON). Bila cloud kosong & OWNER → `Mulai bersih (master saja)` (simpan Master Kategori, Gudang, Posisi, Progres Kerja & Task, hapus data contoh) atau `Unggah semua data perangkat ini`.
* **Sinkronisasi:** hook Dexie mencatat setiap tambah/ubah/hapus ke tabel lokal `sync_outbox` (Dexie v5). Push mengirim isi terbaru record (batch 40) lalu pull mengambil record dengan `updated_at` lebih baru (jendela overlap 2 menit). Otomatis ±20 detik saat aplikasi terbuka & online, 1,5 detik setelah ada perubahan, saat kembali online, dan tombol status di header / `Sinkronkan Sekarang`. Konflik: perubahan terakhir yang terkirim menang per record; perubahan lokal yang belum terkirim tidak ditimpa pull. Record yang ditolak RLS dikembalikan ke versi cloud. Pengaturan `enable_security_questions` ikut tersinkron (`app_settings`). Antrean lama `offline_sync_queue` ditandai `SYNCED_SUPABASE` karena datanya sudah ikut lewat `sync_records`.
* **Settings mode online:** panel `Sinkronisasi Cloud` (status, belum terkirim, sinkron terakhir, error) menggantikan form kredensial Supabase manual & tombol Reset Seed. Daftar Pengguna mengelola akun login (buat pengguna + password awal, `Buat login` untuk pengguna lama, `Atur ulang password`, ubah role, nonaktifkan = akun diblokir, hapus). Email profil hanya bisa diubah OWNER. Ganti password sendiri tetap wajib jawab pertanyaan keamanan, minimal 6 karakter.
* Belum termasuk (tahap berikutnya): foto/video/tanda tangan masih disimpan di dalam record (data URL) — akan dipindah ke Supabase Storage; ikon PNG untuk Android/iPhone.

---

## 3e. Pembelian (PR/PO) & Cross-Check Bongkar Muat (Notulen 6)

* **Migrasi:** `supabase/migration_notulen6.sql` (non-destruktif, tanpa DROP, aman diulang, jalankan setelah `migration_online1.sql`). Isi:
  * `users.can_view_prices`.
  * Tabel `proc_suppliers`, `proc_purchase_requests`, `proc_pr_items`, `proc_purchase_orders`, `proc_po_items`, `proc_po_receipt_links`, `Unloading_Discrepancies`.
  * Header mutasi `surat_jalan_batches` mendapat `crosscheck_status` (baris lama diisi `SESUAI`, default baru `MENUNGGU_CROSSCHECK`), `crosscheck_pic_name`, `crosscheck_verified_by`, `crosscheck_photo_url`, `crosscheck_notes`, `crosscheck_at`, `po_id`, `invoice_number`.
  * Item mendapat `qty_sent`, `qty_received_good`, `qty_missing`, `qty_damaged`.
  * Bagian sinkron (hanya bila `sync_records` ada) memperbarui `gk_can_write`: `can_view_prices` hanya bisa diubah OWNER; PR non-OWNER hanya saat `MENUNGGU_OWNER`; PO non-OWNER hanya update status penerimaan tanpa mengubah total/supplier/pembayaran; harga & qty pesan `proc_po_items` terkunci; supplier hanya dihapus OWNER; status tindak lanjut selisih hanya OWNER. Juga `GRANT EXECUTE` eksplisit untuk `gk_stored` & `gk_can_write` (authenticated, service_role).
  * Bagian hak akses: 7 tabel relasional baru di-`ENABLE ROW LEVEL SECURITY` tanpa policy (tertutup untuk anon/authenticated lewat Data API) dan diberi `GRANT` eksplisit hanya ke `service_role`. Mode online tetap memakai `sync_records`.
* **Dexie v6:** hanya menambah 7 tabel baru (`proc_*`, `unloading_discrepancies`); data lama & data QA tetap. Ketujuhnya ikut `SYNC_TABLES`.
* **Alur PR → PO:**
  1. Tab Urgent di Mutasi Barang: tombol `Ajukan Pembelian (PR)` aktif bila stok gudang 0, Rusak, atau Hilang semua (checkbox per barang, badge `Sudah diajukan` bila PR terbuka sudah ada). PR juga bisa dibuat manual di `/pembelian`.
  2. OWNER menyetujui/menolak PR, lalu `Buat PO`: supplier (direktori supplier), tujuan gudang/proyek, pembayaran `Tunai`/`Transfer`/`Tempo` (wajib jatuh tempo), harga per item. PR menjadi `JADI_PO`.
  3. PO bisa dicetak atau dibagikan ke WhatsApp (nomor 08… otomatis jadi 62…), lalu ditandai `DIKIRIM`. Batal PO mengembalikan PR ke `DISETUJUI`.
  4. Masuk Suplier: field opsional `Tautkan Nomor PO` (hanya PO `DIKIRIM`/`DITERIMA_SEBAGIAN`) menampilkan sisa qty per item dan `Kirim kali ini` (pengiriman parsial), plus nomor nota/invoice. Pembelian eceran tanpa PO tetap seperti sebelumnya.
  5. Setelah cross-check: `qty_received` PO bertambah sebanyak yang diterima sehat, `proc_po_receipt_links` mencatat 3-way matching (`SESUAI`/`SELISIH`), status PO menjadi `DITERIMA_SEBAGIAN` atau `SELESAI`.
* **Status Dalam Perjalanan:** Masuk Suplier, Kirim ke Proyek, Transfer Antar Proyek/Gudang, dan Retur tidak langsung menambah stok tujuan.
  * Unit aset memakai `current_location = 'Dalam Perjalanan'` dengan `transit_batch_id`, `transit_destination`, `transit_position`.
  * Stok material tujuan dibuat dengan `qty_available 0` dan `qty_in_transit`. KELUAR_PROYEK yang menunggu cross-check tidak dihitung di saldo proyek.
  * Master Material menampilkan batch gudang yang masih `qty_in_transit > 0` sebagai baris `DALAM PERJALANAN` (qty, lokasi, supplier, nota) dengan tombol `Cross-Check` (ke `/mutasi-barang?tab=crosscheck`), plus teks `+X dalam perjalanan` di Stok Gudang. Tombol `Opname` hanya untuk batch yang sudah diterima (`qty_available > 0`), jadi muncul setelah cross-check.
  * Batch lama tanpa status dianggap sudah selesai. Nama gudang `Dalam Perjalanan` ditolak.
* **Cross-Check Bongkar Muat:** daftar menunggu tampil di Dashboard, tab `Cross-Check` Mutasi Barang, dan Detail Proyek.
  * Konfirmasi oleh `ADMIN_GUDANG`/`MANDOR` (OWNER juga bisa). Ada 2 mode: `Semua Sesuai` dan `Verifikasi Rincian Per Item` (aset: Diterima/Rusak/Hilang; material: qty sehat & rusak).
  * Wajib nama PIC (teks bebas, tombol `Saya`) dan foto tumpukan barang (dikompres otomatis, kamera belakang).
  * Hanya `qty_received_good` yang masuk stok. Kurang → `KURANG_KIRIM`; aset dikirim Sehat tiba Rusak → `RUSAK_SAAT_BONGKAR` dan `condition_status` jadi Rusak. Unit hilang dari supplier dihapus (qty SKU dikurangi); unit hilang dari mutasi internal menjadi Hilang.
  * Header batch menjadi `SESUAI` atau `SELISIH`.
* **Laporan Selisih Bongkar Muat:** di tab Cross-Check (badge menu Mutasi untuk OWNER) dan peringatan di Dashboard OWNER. Hanya OWNER yang bisa `Tandai Sudah Ditindaklanjuti` dengan catatan.
* Foto cross-check & selisih saat ini disimpan sebagai data URL di `surat_jalan_batches.crosscheck_photo_url` dan `unloading_discrepancies.photo_url` (akan ikut dipindah ke Supabase Storage).

---

## 3f. Tampilan HP (iPhone 15), Breadcrumbs, Super Delete 2 Tahap & Ukuran Font (Notulen 7)

* **Migrasi:** `supabase/migration_notulen7.sql` (non-destruktif, tanpa DROP, aman diulang; jalankan di Supabase SQL Editor sumber *Primary Database* setelah `migration_notulen6.sql`):
  * `users.font_scale` dan `app_accounts.font_scale` — `VARCHAR(20) NOT NULL DEFAULT 'NORMAL'`, CHECK `SMALL` (83,3%, teks isi 10px), `NORMAL` (91,7%, teks isi 11px — bawaan, keputusan user 30 Nov 2026), `LARGE` (115%), `XLARGE` (130%). Tabel yang belum ada dilewati. Bila CHECK versi lama (tanpa SMALL) sudah terpasang, constraint-nya diganti.
  * Fungsi `gk_set_my_font_scale(p_scale TEXT)` (SECURITY DEFINER): user login hanya mengubah baris `app_accounts` miliknya. `GRANT EXECUTE` eksplisit ke `authenticated` & `service_role`, dicabut dari `PUBLIC`/`anon`.
  * Diuji 2x berturut-turut di PostgreSQL 16 lokal (stub `auth`), termasuk uji hak akses (`anon` ditolak, nilai tidak dikenal ditolak).
* **Global Font Size Engine:** `FontScaleProvider` (`src/context/FontScaleContext.tsx`, helper `src/lib/fontScale.ts`) mengatur `document.documentElement.style.fontSize`. Semua ukuran berbasis rem ikut skala (ukuran `text-[10px]`/`text-[11px]` lama diganti `text-[0.625rem]`/`text-[0.6875rem]`). Sumber nilai: `users.font_scale` user aktif (Dexie, tersinkron ke semua HP lewat `sync_records`) → `app_accounts.font_scale` saat login di HP baru → `localStorage` (`gk_font_scale` + peta per user `gk_font_scale_by_user`). Skrip inline di `<head>` menerapkan nilai terakhir sebelum render pertama (tanpa *flicker*). Pilihan satu user tidak memengaruhi user lain (termasuk saat ganti akun di HP yang sama).
* **Aturan tombol HP (< 768px):** tombol aksi tunggal `w-full md:w-auto`; pasangan 2 tombol / toggle `grid grid-cols-2 gap-2 w-full md:flex md:w-auto`.
* **Kolom isian iOS:** *(diganti Notulen 8, lihat 3h: teks kolom isian = teks tombol `text-sm`, zoom iOS dicegah lewat viewport `maximum-scale=1`)* sebelumnya di HP semua `input`/`select`/`textarea` minimal 16px agar iOS tidak zoom. **Dropdown iOS:** semua `<select>` mendapat gaya dasar global (`globals.css`): `appearance: none`, tinggi `44px` (`h-11`), padding kanan untuk chevron SVG yang sejajar vertikal, font 16px di HP (mencegah zoom iOS) dan ukuran halaman di ≥ 640px. Isi grid diberi `min-width: 0` sehingga opsi panjang tidak melebarkan halaman.
* **Breadcrumbs:** `src/components/Breadcrumbs.tsx` tepat di bawah top-bar semua halaman (contoh `Dashboard > Mutasi Barang`, `Dashboard > Proyek > Detail Proyek · <nama>`, `Dashboard > Settings`).
* **Dashboard:** `Total dibutuhkan` = jumlah kuantitas item kebutuhan fase aktif (`N item (M jenis)`), bukan nominal rupiah; tombol `Kirim Barang` `w-full sm:w-auto`.
* **Mutasi Barang:** tombol `Pindai QR (AST / MAT)` `w-full md:w-auto`; 6 tab (`Transfer Barang`, `Masuk Suplier`, `Urgent & Saran Retur`, `Cross-Check`, `Approval`, `Riwayat`) 1 baris *horizontal scroll* tanpa scrollbar, jarak antar tab seragam (Riwayat tidak lagi `ml-auto`). Toggle 3 mode Transfer otomatis menjadi dropdown `h-11` saat lebar container lebih sempit dari toggle (diukur `ResizeObserver`, hook `useOverflowCompact`). Tombol `Foto` + `Foto Sampel Cepat` berdampingan 50/50 di HP. QR SKU yang diarsipkan ditolak.
* **Detail Proyek:** di bawah alamat ada teks kecil `(Klik untuk navigasi di google maps)`; link selalu rute navigasi `https://www.google.com/maps/dir/?api=1&destination=…` (koordinat dari link Maps proyek bila ada, lalu alamat). Info Owner/Luas Tanah/Tanggal Mulai/Estimasi Selesai = grid 2x2 di HP; `Lihat Task` + `Selesaikan Proyek` berdampingan 50/50.
* **Barang di Proyek:** 4 card ringkasan grid 2x2 di HP; filter & sort maksimal 2 dropdown per baris; card tanpa ID aset/material; status kondisi hanya untuk Aset. **Barang di Proyek & Gudang:** tombol View Gambar di pojok kanan bawah card.
* **Master Aset:** `Tambah Aset` `w-full md:w-auto`; ikon QR di kolom tetap kanan, sejajar vertikal dengan blok jumlah unit + deskripsi (badge Tujuan Proyek pindah ke baris bawahnya).
* **Riwayat Harga (HP):** Card `Harga Terakhir` penuh 1 baris, `Harga Terendah | Harga Rata-rata` di bawahnya; Quick Estimator 3 baris bertumpuk.
* **Settings:** (*digantikan menu listing Notulen 9, lihat bagian 1*) tab 1 baris *horizontal scroll*: `Pengaturan Akun`, `Daftar Pengguna`, `Master Data`, `Arsip SKU` (pindah dari sub-tab Master Data), `Data Dummy QA`, `Pengaturan Aplikasi`.
  * **Arsip SKU (OWNER):** daftar SKU aktif dengan tombol `Super Delete` → arsip paksa ke Recycle Bin (`is_archived = TRUE`) walau masih ada unit (`forceArchiveSku`). Tahap 1: modal jumlah unit terhubung (total/Sehat/Rusak/lokasi) + peringatan unit ikut tersembunyi. Tahap 2: wajib ketik `HAPUS SKU` sebelum tombol eksekusi aktif. Recycle Bin di sebelahnya dengan `Pulihkan`. Unit milik SKU arsip disembunyikan dari Barang di Gudang/Proyek, Dashboard (rusak), Transfer, scan QR dan autocomplete. Super Delete di Master Aset tetap mensyaratkan 0 unit Sehat/Rusak.
  * **Pengaturan Aplikasi (semua role):** 4 kartu `Kecil` (teks isi 10px), `Normal` (bawaan, teks isi 11px; `html` 91,7% di `globals.css`), `Besar (115%)`, `Sangat Besar (130%)` + Pratinjau Teks langsung (judul, label, nominal) sebelum `Simpan Ukuran Font`.
* **QA:** diuji di lebar iPhone 15 (393px) pada semua halaman utama — tidak ada scroll horizontal halaman, termasuk saat font 115%.

---

## 3g. Design System UI (tema "Dsg.Sys-30.11.26")

- Font: Plus Jakarta Sans, disimpan lokal lewat `next/font/local` (`src/app/fonts`) agar tetap tampil saat offline.
- Warna tema berupa CSS variable di `src/app/globals.css` (`--gk-*`), dipetakan di `tailwind.config.ts`:
  - `brand` (secondary) #141414 untuk menu samping dan tombol gelap (*Notulen 8.1*: disinkronkan ulang dari save slot; sebelumnya #152037). Mode Malam: #2C2C2C agar menu terpisah dari latar.
  - `primary` #FAD000 (kuning) untuk aksi utama, dengan teks `primary-fg` #111827. Teks putih tidak dipakai di atas kuning.
  - `primary-hover` #D7B300, `primary-soft` #FFFBEB, `primary-ink` #8A7200 (Mode Malam: #FBD61F / #463A00 / #FDF0AD).
  - Latar halaman `app` #F4F6F9 (Mode Malam #141414), kartu `surface` #FFFFFF (Malam #202020), `surface-2` #F0F0F2 (Malam #292929).
  - *Notulen 8.1* semantic **action** = Ambient **"Gradasi 2"** `linear-gradient(45deg, #F7B900 → #FBFF00)`: semua `bg-primary` (tombol aksi utama) memakai gradasi ini (`--gk-action-gradient`, utilitas `bg-action`); hover = warna rata `primary-hover`. Ambient "Senja Proyek" tersedia sebagai `bg-amb-senja`.
  - Bayangan `shadow-sm/md/lg` dari token `--gk-shadow-*` (lebih pekat di Mode Malam).
- Sudut: `rounded-control` 6px (tombol/input), `rounded-card` 9px (kartu), `rounded-sheet` 16px (dialog/bottom sheet), badge pill.
- Ketebalan font hanya 500/600/700 (extrabold/black dipetakan ke 700).
- Badge status memakai shade -50 untuk latar dan -700 untuk teks, weight 500, text-xs. Amber, merah, dan hijau tetap dipakai sebagai warna status, bukan warna merek.
- Ukuran teks memakai rem, sehingga ikut pilihan ukuran font per pengguna (3f/3h). Area sentuh minimal 44px (aksi utama 52px). Teks input, dropdown & search bar = teks tombol sistem (`text-sm`, weight 500), lihat 3h.
- Komponen dasar ada di `src/components/ui` (Button, Badge, Card, Field) dan helper `cn` ada di `src/lib/cn.ts`. Komponen baru wajib memakai token di atas, bukan kelas amber atau slate-900 langsung.

## 3h. QA iPhone 15: Format Rupiah, ACC Servis, Card Parity & UI Polish (Notulen 8)

* **Migrasi `supabase/migration_notulen8.sql`** (aman diulang, tanpa `DROP TABLE`; jalankan setelah `migration_notulen7.sql`):
  * `asset_repairs` (= *Asset_Maintenance_Logs* / riwayat `Perbaiki [ID]`): `approval_status VARCHAR(30) DEFAULT 'APPROVED'` CHECK `MENUNGGU_ACC_OWNER | APPROVED | REJECTED`, `submitted_by` & `approved_by` (UUID nullable, FK `users`), `approved_at TIMESTAMPTZ`, `rejection_note`.
  * `asset_units.repair_pending_id` (UUID nullable) = flag status sementara **`Menunggu ACC Servis`**. `condition_status` tetap `Rusak` sampai di-ACC sehingga hitungan stok rusak tidak berubah.
  * `task_masters.duration_unit` (`HARI | MINGGU | BULAN`, default `HARI`) + `duration_value`.
  * `users/app_accounts.font_scale` ditegaskan ulang 4 nilai (`SMALL/NORMAL/LARGE/XLARGE`).
  * RLS online: `gk_can_write` diperluas — non-OWNER hanya boleh menulis `asset_repairs` berstatus `MENUNGGU_ACC_OWNER` (ACC/tolak/hapus = OWNER). `GRANT` eksplisit ke `authenticated`/`service_role`.
* **Alur ACC Servis (`Perbaiki [ID]`):** ADMIN_GUDANG menyimpan bukti servis → unit tampil `Menunggu ACC Servis` (badge amber di Master Aset, Detail unit, Barang di Gudang/Proyek, Dashboard) dan masuk antrean **Mutasi Barang › Approval › ACC Servis Aset** (badge Approval & menu ikut menghitung). OWNER menekan `ACC Servis` → unit `Sehat` + pop-up `Update data berhasil`; `Tolak` → unit tetap `Rusak` dan bisa diajukan ulang. OWNER yang menginput langsung mendapat konfirmasi **"Apakah data sudah benar?"** → `Ya` → langsung ter-ACC (`Sehat`) + pop-up `Update data berhasil`. Helper: `repairAssetUnit`, `decideRepairApproval`, `getPendingRepairs`, `getUnitConditionLabel`.
* **Format Rupiah:** `formatRupiah()` selalu `Rp. 1.500.000` (titik setelah Rp, titik ribuan; negatif `-Rp. …`; harga tersembunyi `Rp. •••`). Helper `formatThousands()`.
* **Input nominal bertitik:** komponen `NumberInput` (`src/components/ui/number-input.tsx`) menggantikan semua `<input type="number">`: mengetik `1500000` tampil `1.500.000`, desimal memakai koma (luas tanah, qty desimal), `onChange` tetap menerima angka murni (`e.target.value = "1500000"`). Batas `min`/`max` diterapkan saat kolom ditinggalkan.
* **Ukuran teks kolom isian:** `input`, `select`, `textarea` & search bar (termasuk placeholder) = `0.875rem` (`text-sm`) weight 500, ikut skala font. Tombol aksi utama (kuning) memakai `text-sm font-semibold`. Zoom otomatis iOS Safari/Chrome saat kolom disentuh dicegah dengan viewport `maximumScale: 1` (pinch-zoom manual di iOS tetap bisa). Input tanggal memakai `appearance: none` agar `w-full` berlaku di iOS.
* **Pop-up feedback CRUD global:** setiap `notify(…, 'success')` tampil sebagai pop-up di tengah layar (ikon centang, judul otomatis `Data berhasil ditambahkan` / `Data berhasil diperbarui` / `Data berhasil dihapus` sesuai pesan, hilang sendiri ±2,6 dtk atau diketuk). Info & error tetap toast di atas. Aksi hapus/tolak yang dulu `info` kini `success`; centang task proyek juga memberi pop-up.
* **Ukuran Font Aplikasi (4 level):** (*diubah Notulen 8.1: Kecil = teks isi 10px, lihat 3i*) `Kecil` 87,5% (14px), `Normal` 100% (16px, bawaan), `Besar` 115% (18,4px), `Sangat Besar` 130% (20,8px). Keputusan user 30 Nov 2026: teks isi (`text-xs`) pada Normal tetap **11px** → `tailwind.config.ts` `fontSize.xs = 0.6875rem` (Kecil ±9,6px, Besar ±12,7px, Sangat Besar ±14,3px).
* **Halaman:**
  * *Dashboard:* ikon gedung di kiri nama proyek (Barang yang dibutuhkan). Card `Barang Rusak`: outline tipis 4 sisi (`border-slate-200/60`, tanpa `border-l-4`), judul = nama barang (tanpa ID), keterangan kerusakan di bawah judul, ikon gambar kanan atas → pop-up foto.
  * *Mutasi Barang › Cross-Check:* judul kiri = nama barang (1 jenis) atau `Pengiriman Batch (X Jenis Barang)`, kanan = total unit (mis. `15 Unit` / `50 Sak`); baris bawah `Asal - Tujuan` tanpa badge; tombol `Semua Sesuai` & `Verifikasi Rincian` `grid-cols-2 w-full` (desktop `md:flex`).
  * *Daftar Proyek:* `Tambah Proyek` `w-full md:w-auto`; Search + Filter status (`Semua/Berjalan/Terjadwal/Selesai`, scroll horizontal) + Sort (`Terbaru/Terlama/Nama A–Z/Estimasi Selesai`); jarak task terakhir → `Lihat Semua Task` = jarak toggle → teks `Fase` (10px).
  * *Detail Proyek:* input `Estimasi Selesai` `w-full`, `Edit Detail Proyek` tanpa latar & outline, Sort di `Inventaris Aset & Material` (Nama A–Z/Z–A, Kode, Jenis).
  * *Pembelian:* tab scroll horizontal (`overflow-x-auto no-scrollbar whitespace-nowrap`) seperti Mutasi Barang.
  * *Barang di Proyek & Barang di Gudang:* card setara Master Aset — 1 card = 1 ID unit Aset (Material boleh >1 unit), ID asli (badge mono) di atas judul sejajar badge `Aset`/`Material` (+ status untuk aset), badge **outline** lokasi proyek/gudang di pojok bawah; baris filter scroll horizontal; tombol `Tambah Aset` tanpa latar. Barang di Gudang: kartu ringkasan per gudang menyamping (grid), bila > 1 gudang di HP scroll horizontal.
  * *Master Aset:* form Tambah Aset — semua input/dropdown `h-11 min-h-[44px]`, tombol Foto Aset `grid-cols-2 w-full`. Card SKU: ikon gambar + ikon menu (hamburger) yang membuka 1 pop-up `Riwayat / Edit SKU / Detail` (`src/components/ActionMenu.tsx`); `Valuasi Sehat` sejajar tengah dengan `Catat Rusak` & `Dibuang/Hilang`. Detail Card › Riwayat Perbaikan: foto nota bisa diketuk → lightbox layar penuh (`src/components/PhotoLightbox.tsx`), badge status ACC + tombol ACC/Tolak untuk OWNER.
  * *Master Material:* `Tambah Material` `w-full md:w-auto`; Sort diam di kanan atas baris filter; filter scroll horizontal; outline tombol `Detail` = `Buku Besar`/`Edit` (`border-slate-300`).
  * *Progres Kerja:* teks daftar task diperbesar (`text-sm`); Edit & Delete tetap di kanan, judul & deskripsi turun ke bawah saat sempit; `Tambah Progres Kerja` & `Tambah Master Task` berdampingan `grid-cols-2 w-full` di HP; `Durasi Standar` bisa `Hari/Minggu/Bulan` (disimpan juga sebagai hari: 1 Minggu = 7, 1 Bulan = 30 — `durationToDays`, `formatTaskDuration`).
  * *Riwayat Harga:* `Tambah Harga` `w-full md:w-auto`; tab `Material` / `Aset (SKU)` `grid-cols-2 w-full` di HP.
  * *Settings:* tab `Pengaturan Aplikasi` tepat di kanan `Pengaturan Akun`. `Ukuran Font Aplikasi`: kotak `Pratinjau Teks` di bawah deskripsi, di atas 4 pilihan radio (`Kecil`, `Normal`, `Besar`, `Sangat Besar` dengan % / px).
* `public/sw.js` cache `gudanku-next-pwa-v8`.

## 3i. Mode Siang/Malam, Login Gradasi, Breadcrumbs Pintar & Retensi Media 24 Jam (Notulen 8.1)

* **Migrasi `supabase/migration_notulen8_1.sql`** (aman diulang, tanpa `DROP TABLE`; jalankan setelah `migration_notulen8.sql`):
  * `users.theme_mode` & `app_accounts.theme_mode` `VARCHAR(20) DEFAULT 'LIGHT'` CHECK `LIGHT | DARK | AUTO_SUNRISE_SUNSET` + fungsi `gk_set_my_theme_mode(TEXT)` (SECURITY DEFINER, hanya baris sendiri, GRANT `authenticated`/`service_role`).
  * Tabel **`media_retention_logs`** (= *Media_Retention_Logs*): `media_id` UUID PK, `bucket_name` (`inline` = data URL di dalam record), `file_path` TEXT UNIQUE (`<tabel>/<id>/<kolom>`), `public_url`, `media_category` (`NOTA_PEMBELIAN | BUKTI_SERVIS | VIDEO_SERVIS | BUKTI_MUTASI | BUKTI_CROSSCHECK | FOTO_RUSAK`), `source_table`, `source_record_id`, `source_column`, `owner_first_viewed_at`, `scheduled_delete_at`, `is_deleted` DEFAULT FALSE, `created_at`, (+ `deleted_at`, `last_viewed_by`). Index jatuh tempo, RLS baca untuk user login.
  * `gk_can_write` diperbarui: non-OWNER boleh mencatat log "dilihat", tetapi tidak boleh mengisi/mengubah `owner_first_viewed_at`, `scheduled_delete_at`, `is_deleted`.
  * Dexie **v7**: tabel `media_retention_logs` (ikut `SYNC_TABLES`), `asset_units.damage_photo_url` (field JSONB, tanpa kolom baru di mode online).
* **Design system `Dsg.Sys-30.11.26` + Mode Malam:** token light & dark di `globals.css` (lihat 3g). Tailwind `darkMode: 'class'`; skala `slate-50…900` dibaca dari CSS variable sehingga semua teks/latar/garis abu-abu otomatis berbalik di Mode Malam; `bg-white` → `surface`; badge status (-50/-100 latar, -700/-800 teks, -200/-300 garis) memakai versi transparan + teks terang. Area tanda tangan & stiker QR tetap putih (`bg-[#fff]`).
* **Tema (`src/lib/themeMode.ts`, `src/context/ThemeContext.tsx`):** 3 pilihan di Settings › Pengaturan Aplikasi › *Tema Tampilan*: `Mode Siang (Light)`, `Mode Malam (Dark)`, `Otomatis (Sunrise / Sunset)` — siang mulai 06:00, malam mulai 18:00, atau jam terbit/terbenam yang dihitung dari lokasi HP (tombol `Pakai lokasi saya`, rumus NOAA, disimpan `gk_geo`/`gk_sun_times`). Dicek ulang tiap menit & saat aplikasi dibuka lagi. Toggle cepat di Sidebar (Siang ⇄ Malam, keluar dari Otomatis). Disimpan ke `document.documentElement.classList` (`dark`), `localStorage` (`gk_theme_mode`, per user `gk_theme_mode_by_user`), `users.theme_mode` (tersinkron) dan `app_accounts.theme_mode` (dibaca saat login di HP baru). Skrip inline di `<head>` memasang tema sebelum render (tanpa kedip putih).
* **Halaman Login (mode online):** latar `.gk-login-bg` — Light: gradasi multi-stop pearl → warm ivory → soft slate + glow emas-champagne & biru-safir; Dark: obsidian → midnight navy → charcoal + glow lembut. Kartu form semi-transparan dengan blur.
* **Smart Auto-Hide Sticky Breadcrumbs:** breadcrumbs `sticky top-[var(--gk-topbar-h)] z-30` (tinggi top-bar diukur AppShell). Terlihat saat layar digulir; setelah ±1,5 detik tanpa scroll dan posisi > 48px dari atas → tersembunyi ke atas (`transition-all duration-300`), muncul lagi seketika saat digulir.
* **Pop-up / modal CRUD:** overlay `p-4` di keempat sisi; isi modal `max-h-[calc(100dvh-2rem)]` + scroll (aturan global `:where(.fixed.inset-0.items-center.justify-center) > *`), sehingga margin atas/bawah = kiri/kanan dan modal tidak menempel tepi layar HP. Bottom sheet Cross-Check kini juga modal tengah.
* **Media NON-produk: Download + retensi 24 jam (`src/lib/mediaRetention.ts`, `MediaRetentionBar`, `PhotoLightbox`/`PhotoPopup` prop `media`):**
  * Berlaku untuk: nota Masuk Suplier (`surat_jalan_batches.evidence_photo_url` batch `MASUK_SUPPLIER`) & nota `Perbaiki [ID]` (`asset_repairs.receipt_photo_url`) = `NOTA_PEMBELIAN`; video servis (`asset_repairs.proof_video_url`) = `VIDEO_SERVIS`; bukti mutasi/surat jalan/retur (`surat_jalan_batches.evidence_photo_url`) = `BUKTI_MUTASI`; foto cross-check (`surat_jalan_batches.crosscheck_photo_url`, `unloading_discrepancies.photo_url`) = `BUKTI_CROSSCHECK`; foto barang rusak (`asset_units.damage_photo_url`, diambil di `Catat Rusak`, tampil di Dashboard) = `FOTO_RUSAK`.
  * **Foto Produk** (`assets.photo_url` / Asset_SKUs.image_url, `materials.motif_photo_url` / Materials.image_url) tidak pernah dicatat → permanen, tanpa tombol Download retensi.
  * Pratinjau menampilkan tombol `Download` (unduh langsung ke HP) + keterangan *"Media non-produk akan terhapus otomatis dari server 24 jam setelah dilihat/diunduh Owner"* + sisa waktu bila hitung mundur berjalan. Membuka pratinjau / Download oleh **OWNER** pertama kali → `owner_first_viewed_at = now`, `scheduled_delete_at = now + 24 jam`. ADMIN_GUDANG/MANDOR hanya tercatat melihat.
  * Pembersihan: `runMediaRetentionCleanup()` berjalan di HP OWNER saat aplikasi dibuka (+4 dtk) dan tiap 30 menit → kosongkan kolom media di record sumber (beserta salinan identik di `asset_movements.evidence_photo_url` / `material_transactions.document_photo_url`), hapus file Supabase Storage bila media berupa URL storage (`POST /api/media/cleanup`, khusus OWNER), lalu `is_deleted = TRUE`. Cron server opsional: `GET /api/media/cleanup` dengan header `Authorization: Bearer <CRON_SECRET>` (env `CRON_SECRET` di Vercel).
* **Halaman:**
  * *Master Aset & Master Material:* Baris 1 Search `w-full` → Baris 2 Filter (scroll horizontal `no-scrollbar` di HP) → Baris 3 Sort `w-full` di HP (label `Urutkan: …`).
  * *Daftar Proyek:* Sort di bawah Filter, `w-full` di HP.
  * *Dashboard › Card 2 `Barang terakhir keluar`:* ID batch diganti **nama barang** (batch: `Nama +N barang lain`) di bawah jumlah unit.
  * *Barang di Proyek › Card 2:* judul `Barang ke Proyek`.
  * *Mutasi Barang:* TTD Digital di form Transfer Barang (dan Masuk Suplier) memakai tombol `Tanda Tangan Digital` yang membuka window/modal TTD (`Simpan TTD`, `Hapus / Ulangi`) + pratinjau mini di form (`src/components/SignatureModalField.tsx`) agar tidak tersentuh saat scroll.
  * *Master Aset › Catat Rusak:* input opsional `Foto Kerusakan`.
  * *Settings › Pengaturan Aplikasi:* ukuran font **Kecil = teks isi 10px** (`html` 90,909% ≈ 14,55px; keputusan user 30 Nov 2026: yang 10px adalah teks isi, bukan dasar 62,5%). Empat level: Kecil (teks isi 10px), Normal 16px / 100% (teks isi 11px), Besar 18,4px / 115%, Sangat Besar 20,8px / 130%.
* `public/sw.js` cache `gudanku-next-pwa-v9`.

---

## 3j. Detail Barang per ID, Trace Mutasi, Master Barang (Merge) & Master Skala Satuan (Notulen 9)

* **Migrasi `supabase/migration_notulen9.sql`** (aman diulang, tanpa `DROP TABLE`; jalankan setelah `migration_notulen8_1.sql`; diuji 2x di PostgreSQL 16 lokal, juga pada database yang hanya berisi tabel online):
  * Tabel **`master_unit_scales`** (= *Master_Unit_Scales*): `scale_id` UUID PK, `scale_name` UNIQUE, `item_scope` `MATERIAL | ASET`, `level_1_unit`, `level_2_unit`, `default_l1_to_l2`, `level_3_unit`, `default_l2_to_l3`, `notes`, `created_at`. Seed 10 templat (Kayu/Bambu Kubik → Lonjor 52; Keramik/Granit Box → Biji 10; Isian Cutter/Baut/Paku Box → Pack 10 → Biji 10; Air Bersih Tandon/Tangki; Cat/Thinner Botol 0,5 L, Kaleng 2 L, Kaleng 5 L, Pail 20 Kg; Material Curah Kg; Aset Satu Kesatuan Set) dengan UUID tetap (sama dengan seed aplikasi). RLS baca untuk user login + GRANT eksplisit.
  * `assets` (= *Asset_SKUs*): `is_set` BOOLEAN DEFAULT FALSE, `set_contents` TEXT, `unit_scale_id` UUID FK.
  * `materials`: `unit_scale_id` UUID FK, `level_2_unit`, `level_3_unit`, `conv_2_to_3`, `custom_conversion_note`, `is_archived` DEFAULT FALSE, `archived_at`. CHECK `purchase_unit`/`remaining_unit` lama (Box/Dus/Sak/Pickup) dilonggarkan agar satuan dari master (Kubik, Botol, Kaleng, Pail, Kg, …) valid.
  * `asset_units`: `is_archived` DEFAULT FALSE, `archived_at` (Super Delete per unit).
  * Dexie **v8**: tabel `master_unit_scales` (ikut `SYNC_TABLES`, seed sekali per HP bila kosong). Field baru lain cukup di JSON record (tanpa indeks) → data QA lama utuh.
* **Skala satuan Material (`src/lib/unitScales.ts`):** tingkat 1 = `purchase_unit`, tingkat 2 = `level_2_unit` (isi = `packs_per_box`), tingkat 3 = `level_3_unit` (isi = `pcs_per_pack`, disalin ke `conv_2_to_3`). Stok selalu dihitung di satuan terkecil. Konversi **bulat** dipakai menghitung stok; konversi **pecahan** (Botol 0,5 L) disimpan di `custom_conversion_note` dan stok dihitung per satuan tingkat 1. Data lama tanpa field tetap Box → Pack → Biji. Form Material: dropdown **Skala Satuan** (atau Manual Box/Sak/Pickup) → angka konversi terisi otomatis, tetap bisa diedit per barang/merk/toko + catatan konversi.
* **Aset bertipe Set:** form Tambah Aset & Edit SKU punya centang *Satuan Set* + **Isi Kelengkapan Set** (misal "1x Mesin Bor, 2x Baterai, 1x Charger, 1x Box Carrier, 1 Set Mata Bor"). Isi set tampil di Detail Barang, Detail SKU, Cross-Check bongkar muat, dan keranjang Kirim/Retur Sisa & Alat.
* **Pop-up feedback CRUD global (1 saja):** `notify(pesan, 'success', { title, lines })` di `AppDataContext` → pop-up tengah layar **tanpa tombol OK**, hilang sendiri setelah **5 detik** (garis timer di bawah) atau ketuk area luar; padding sama di 4 sisi (`p-5`). Pop-up kedua lama (`SuccessDialog` dengan tombol OK di Tambah Aset/Material) dihapus. Notifikasi info/error tampil **tepat di bawah top-bar** dengan latar solid (`surface`) + border kiri berwarna + bayangan (terbaca di Mode Siang & Malam) — termasuk feedback pilihan Tema Tampilan.
* **Badge `Stok Baru`:** shade lembut `border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300` (bukan highlight biru solid).
* **Halaman `/detail-barang/[id]`** (`id` = ID unit aset atau ID material). Urutan: (1) banner foto `aspect-[16/9] sm:aspect-[21/9]` (ikon kategori bila belum ada foto) → (2) `[ID]` + badge status (Sehat / Baru Tiba / Di Proyek / Rusak / Menunggu ACC Servis / Dalam Perjalanan / Dibuang / Hilang / Recycle Bin) kiri, tombol panah kanan (buka Detail SKU induk / rincian stok material) kanan → (3) Nama (besar), Spesifikasi (Isi Kelengkapan Set pindah ke card Unit Set, lihat 3m), Warna/Motif → (4) `Beli: [tanggal] • [Sumber]` → (5) Lokasi saat ini (gudang + posisi / proyek) kiri, Harga Beli (`Rp. …`, ikut izin `can_view_prices`) kanan → (6) card `Pembawa: [nama], [status terakhir]` + timeline riwayat mutasi & perubahan status (terbaru di atas: mutasi, cross-check, pengajuan dibuang/hilang, servis, Super Delete). Tombol `Super Delete` untuk unit Hilang/Dibuang atau material stok 0.
* **Tombol panah kanan (`ChevronRight`) → `/detail-barang/[id]`** di card Barang di Proyek, Barang di Gudang, card unit Detail SKU (Master Aset), card Master Material, chip ID unit di Detail Riwayat, Master Barang Material.
* **Barang di Proyek / Gudang — card Material:** jumlah rata kanan sejajar judul, nominal seukuran judul (`text-base`) dengan satuan bertumpuk di bawahnya; rincian kemasan (Box · Pack) pindah ke baris harga.
* **Mutasi Barang › Riwayat — card baru:** Baris 1 badge Masuk/Keluar + ID riwayat | tanggal; Baris 2 jumlah (`5 Unit` / `40 Sak`) + nama barang (`A, B, +X barang lain` bila > 2 item) | tombol **Search**; Baris 3 `Sumber: … • Penerima: …`; garis `border-t`; Baris 5 `Asal → Tujuan` | status Cross-Check (`Menunggu Cross-Check` / `Sesuai` / `Selisih` / `Selesai`). Tombol Search membuka **Trace** (`MutationTraceModal`): daftar semua ID dalam batch dengan status & lokasi terkini real-time (masih di tujuan / sudah pindah / rusak / dibuang / hilang / Recycle Bin) + akses ke Detail Barang; batch 1 unit langsung menyorot unit tsb. Label `Supplier` → **`Sumber`** di Riwayat, Detail Riwayat, form Masuk Suplier/Tambah Aset/Material, Riwayat Harga.
* **Master Aset:** menu hamburger SKU berurutan `Riwayat → Detail → Edit SKU`. Tombol filter menampilkan jumlah unit: `Semua • 42`, `Di Proyek • …`, `Di Gudang • …`, `Sehat • …`, `Baru Tiba • …`, `Rusak • …`, `Dibuang • …`, `Hilang • …`. Saat filter aktif hanya SKU yang punya unit status tsb yang tampil, dan angka besar di card = jumlah unit sesuai filter (misal `3 Unit Dibuang`), bukan unit Sehat. Unit yang di-Super Delete tidak ikut dihitung.
* **Super Delete (Recycle Bin) diperluas (`src/lib/notulen9Engine.ts`, `SuperDeleteDialog`):** per unit aset berstatus Hilang/Dibuang (di modal Detail SKU & Detail Barang) dan Master Material stok 0 (Settings › Arsip SKU & Material › tab *Master Material*, tombol outline merah teks hitam). OWNER langsung; ADMIN_GUDANG wajib password OWNER. Data & riwayat tetap tersimpan, bisa dipulihkan OWNER. Arsip dibagi 2 tab: **Master Aset (SKU)** (SKU + unit di Recycle Bin) dan **Master Material**. Material di Recycle Bin hilang dari Master Material & semua pemilih barang; pembelian ulang material yang sama otomatis memulihkannya.
* **Progres Kerja:** form Tambah Master Task — `Nama Task` `w-full`, `Durasi Standar` + `Hari/Minggu/Bulan` `grid-cols-2`; Tambah Alat/Material: Jenis & Nama Barang bertumpuk (`grid-cols-1`), Jumlah + dropdown **Skala Satuan** berdampingan (`grid-cols-2`), tombol `Tambah` di bawahnya `w-full` (sama di form Master Progres). **Impor Excel (.xlsx/.csv) & Google Sheet** dengan pratinjau di tab Master Progres Kerja (kolom Urutan, Nama Progres*, Deskripsi, Task = nama Master Task dipisah koma) dan Master Task (Nama Task*, Durasi, Satuan Durasi, Detail, Skala Luas). Nama yang sudah ada dilewati.
* **Settings:** halaman awal = **daftar menu vertikal** (ikon kiri, judul + deskripsi, chevron kanan): Pengaturan Akun, Pengaturan Aplikasi, Master Data, Arsip SKU & Material (Recycle Bin), Daftar Pengguna, Data Dummy QA. HP: buka satu bagian + tombol `‹ Settings`; desktop: daftar di kiri, isi di kanan.
  * **Master Data › Master Barang** (2 tab *Master Barang Aset* / *Master Barang Material*): impor Excel/Google Sheet (Nama*, Ukuran/Spesifikasi, Kategori, Satuan, Isi Set), daftar seluruh nama barang yang bisa diedit langsung (nama, ukuran, kategori), **deteksi duplikat** (Nama + Ukuran sama; material juga Kode Pabrik sama) dengan counter badge + tombol `Merge` → pop-up **Pilih Data yang Dipertahankan** (foto & kategori record utama dipakai). Merge memindahkan semua unit/batch stok + riwayat (mutasi, servis, pengajuan, harga, PR/PO, kebutuhan task) ke record utama; record lain masuk Recycle Bin. Merge material ditolak bila isi satuannya berbeda (samakan Skala Satuan dulu).
  * **Master Data › Master Skala Satuan:** CRUD templat Material (1–3 tingkat) & Aset (Set).
* `public/sw.js` cache `gudanku-next-pwa-v10`.

---

## 3k. QA iPhone 01 Des 2026: Detail Unit, Masuk Suplier, Susunan Stok & Harga Awal (Notulen 10)

**Migrasi:** `supabase/migration_notulen10.sql` (opsional, aman diulang). Setiap tabel dicek `to_regclass(...)`; tabel yang tidak ada (DB online menyimpan data di `sync_records`) dilewati. Isi: `master_unit_scales.custom_units JSONB DEFAULT '[]'` + baris skala **Manual** (UUID tetap `9a9e0001-0000-4000-8000-00000000000b`), `assets/materials.initial_price NUMERIC DEFAULT 0` + `initial_price_date DATE`, CHECK `external_price_references.source_category` ditambah `'HARGA_AWAL'`.

- **Skala Manual** (`src/lib/unitScales.ts`): daftar satuan bebas (bawaan Box, Sak, Pickup, Biji, Pack, Meter). Di-seed sekali per perangkat (`ensureNotulen10ManualScale`), tampil paling atas di Master Skala Satuan, bisa ditambah satuan (mis. Batang, Lembar) tetapi tidak bisa dihapus. Dropdown "Manual" di form Material & pop-up Buat Material Cepat memakai daftar ini. Skala Manual tidak ikut daftar skala berjenjang (`getScalesForScope`).
- **Edit Harga Awal** (Settings › Master Data › Master Barang, tab Aset & Material): nominal (titik ribuan) + tanggal. Menyimpan `initial_price/initial_price_date` di barang dan meng-upsert 1 entri Riwayat Harga per barang (`price_references`, `ref_id = HARGA-AWAL-<ASET|MATERIAL>-<id>`, `source_category = 'HARGA_AWAL'`, label "Harga Awal", masuk grup Manual). Barang yang harga belinya masih 0 memakai Harga Awal sebagai harga acuan.
- **Detail Unit** `/detail-barang/[id]`: tombol Kembali polos; menu hamburger kanan atas (Aset: Edit Unit, Rincian SKU Induk, Super Delete khusus Hilang/Dibuang; Material: Rincian Stok & Satuan, Super Delete). Tombol QR (1 ID = 1 QR) sejajar nama tanpa outline/background → modal stiker dengan Salin, **Unduh PNG**, Cetak. Panah kanan dihapus untuk Aset. Edit Unit: warna, S/N, Posisi Akurat, kondisi Sehat/Rusak (Rusak → Sehat langsung hanya OWNER; Admin tetap lewat Perbaikan + ACC). Pindah lokasi tetap lewat Mutasi Barang.
- **Tombol**: semua tombol Kembali di bawah breadcrumb tanpa outline/background. Tombol outline (`border` + `bg-white`) tampil transparan lewat aturan global di `globals.css` (kecuali kartu `rounded-card`/ber-bayangan dan tombol `absolute` di atas foto); varian `secondary` di `ui/button.tsx` juga transparan.
- **Masuk Suplier**: dropdown Pilih Material/Aset diganti Search Bar (`ItemSearchPicker`). Ketik ≥ 3 huruf yang belum ada → saran "+ Buat database [Aset/Material] baru: '[kata]'" → pop-up Buat Barang Cepat (nama, ukuran, kategori, satuan Manual / warna, jumlah, harga) → tersimpan (stok 0) dan langsung masuk keranjang. Keranjang + info nota disimpan otomatis di `localStorage` (`gk_masuk_suplier_draft:<user_id>`, `createdAt`, `expiresAt = createdAt + 24 jam`), indikator "Draf keranjang tersimpan otomatis" + tombol Hapus Keranjang; draf hilang setelah 24 jam atau setelah nota dicatat.
- **Tanda tangan** (`SignatureModalField`, semua form): setelah TTD, pratinjau selebar penuh `h-44 min-h-[160px]`, tombol Ulangi TTD & Hapus berdampingan di bawahnya (`grid grid-cols-2`), Hapus ber-outline abu-abu.
- **Barang di Proyek**: card Material = desain Master Material, 1 card per material dengan daftar proyek aktif + stok tiap proyek. Dropdown "Semua Proyek" di bawah Search Bar (w-full) dengan "[n] barang" rata kanan (unit aset + item material di proyek terpilih / semua proyek aktif). Shortcut Barang di Proyek ↔ Barang di Gudang di kanan baris breadcrumb (`Breadcrumbs.tsx`).
- **Master Aset**: QR Code SKU pindah ke menu hamburger (Riwayat, Detail, QR Code, Edit SKU). Pemisah chip filter `Nama · Jumlah` (titik tengah `·`, bukan `•`) di seluruh aplikasi, termasuk Master Material.
- **Master Material**: seluruh card bisa diklik → `/detail-barang/[id]` (tombol di dalamnya `stopPropagation`). Kanan atas: ikon Gambar + menu hamburger (Foto Material lihat/unggah, Edit Material). Di bawah nama: kotak abu-abu **Total Stok** (semua gudang + semua proyek), lalu 1 container tanpa latar berisi **Stok Gudang** / garis / **Stok Proyek**. Tombol "Detail" → **Detail Stok**; di dalamnya tombol Opname berada di bawah judul & jumlah, `w-full` di HP. QR Code di pojok kanan bawah card tanpa outline.
- Service worker cache `gudanku-next-pwa-v12`. Tidak ada paket npm baru, tidak ada perubahan skema Dexie.

## 3l. QA iPhone 15 02 Des 2026: Transfer antar Gudang, Posisi Akurat per Item, Rules Opname, Master Foto (Notulen 11)

**Migrasi:** `supabase/migration_notulen11.sql` (opsional, aman diulang, tanpa `DROP TABLE`). Setiap tabel dicek `to_regclass(...)`; DB online (data di `sync_records`) tidak butuh migrasi ini. Isi: `warehouses.google_maps_url`; `asset_movements` & `material_transactions` (= `mutation_items`) + `accurate_position_id` (FK `NOT VALID` ke `accurate_positions`) & `accurate_position_name`; CHECK tipe transaksi menerima `TRANSFER_ANTAR_GUDANG` (aplikasi tetap memakai kode `TRANSFER_GUDANG`, label "Transfer antar Gudang"); `material_transactions.task_master_id`; `task_masters.is_manual_opname_input`, `manual_input_at`, `merged_into_task_id`; `app_settings.opname_require_active_task` (default TRUE); `asset_units.photo_source` & `materials.photo_source` (`UPLOAD` / `SAMPLE`).

- **Search Bar** (`src/components/ui/search-input.tsx`, `SearchInput`): semua search bar memakai tombol X di kanan dalam (muncul saat ada teks; klik = kosongkan + fokus lagi). Tombol bawaan iOS/Chrome disembunyikan lewat `.gk-search`.
- **Detail Unit**: menu hamburger pindah ke pojok kanan atas card Informasi Unit.
- **Edit Foto**: modal Edit Unit punya field Foto (Tambah Foto / Edit Foto). Edit Material memakai form Material (tombol `Ganti Foto`). Foto disimpan sebagai data URL di record; foto baru langsung menggantikan yang lama (yang lama ikut terhapus dari data & sinkron cloud — tidak ada file terpisah di Supabase Storage).
- **Master Foto** (Settings › Master Data): 1 baris = 1 Unit ID aset / 1 Material (bukan Master SKU). Kiri thumbnail foto asli (atau foto sampel/dummy), tengah nama + ID, kanan `Tambah Foto` → `Edit Foto` bila sudah ada foto unggahan. Filter Semua/Unit Aset/Material/Belum ada foto asli. Foto Master SKU = foto **Unit ID pertama** (`getFirstUnitOfSku`: riwayat mutasi tertua → tanggal beli → ID); mengganti foto unit itu (Master Foto / Edit Unit) ikut mengganti foto SKU. Unit baru dari SKU lama tidak lagi menimpa foto SKU.
- **Opname Material Proyek**: toggle ON/OFF aturan "opname hanya bila material punya task yang sedang berjalan" (app_meta `opname_require_active_task`, ikut sinkron sebagai pengaturan bersama). OFF → boleh mengisi Nama Task manual: task baru disimpan ke Master Task (`is_manual_opname_input`, `manual_input_at`), material ditambahkan ke kebutuhannya (jumlah = pemakaian), transaksi `OPNAME_PROYEK` menyimpan `task_master_id` & `task_name` "(Input Manual)". Nama yang sama persis dengan task lama memakai task lama.
- **Master Task** (Progres Kerja › Master Task): filter `Semua` / `Input Manual`. Task Input Manual menampilkan badge + waktu input dan peringatan bila mirip task lain (`taskNameSimilarity` ≥ 0,5) dengan tombol `Merge` (OWNER): kebutuhan digabung (barang sama → jumlah terbesar), mapping progres, checklist proyek & transaksi opname pindah ke task tujuan, task yang digabung disembunyikan (`merged_into_task_id`, difilter di `loadFullSnapshot`).
- **Dashboard**: tombol `Kelola Proyek` outline tanpa background, garis & teks Gradasi 2 (`.gk-outline-grad`), `w-full md:w-auto`.
- **Mutasi Barang › Transfer Barang**: mode ke-4 `Transfer antar Gudang` (Gudang Asal dropdown + Gudang Tujuan). `Kirim Barang ke Proyek` kini hanya ke proyek.
- **Masuk Suplier**: 1 Search Bar terpadu Aset + Material (badge tipe per hasil). Form jumlah/harga muncul sesuai tipe yang dipilih. Pop-up buat barang baru punya pilihan Tipe Barang `Aset` / `Material`.
- **Aturan Cross-Check** (`applyCrosscheckRule`, `crosscheckEngine.ts`): `Masuk Suplier` tidak masuk antrean — langsung diselesaikan otomatis (stok bertambah, PO 3-way matching tetap jalan). Perpindahan antar-lokasi (Proyek/Gudang ↔ Proyek/Gudang) masuk Cross-Check hanya bila total kuantitas keranjang **> 5** unit/item (`CROSSCHECK_MIN_QTY`, material dihitung per satuan yang diinput); 1–5 langsung pindah ke tujuan. Penyelesaian otomatis memakai jalur `confirmCrosscheck` yang sama (PIC "(otomatis)", tanpa foto bongkar).
- **Detail Riwayat Mutasi**: kotak `Asal → Tujuan` diganti Route Input Card (Origin / Destination). Tombol Pin Lokasi di kanan tiap titik: Proyek → rute Google Maps dari lokasi user (`getProjectMapsUrl`); Gudang dengan `google_maps_url` → rute (`getWarehouseMapsUrl`); gudang tanpa link → ikon statis. Link Google Maps gudang diisi di Settings › Master Data › Gudang.
- **Edit Posisi Akurat per item** (Detail Riwayat Mutasi, OWNER/ADMIN_GUDANG/MANDOR): tiap baris barang menampilkan Posisi Akurat di tujuan + tombol `Edit Posisi Akurat` (pilih unit untuk aset). Unit yang masih transit → `transit_position`; sudah tiba → `position_detail`; unit yang sudah pindah lagi dilewati. Material → `position_detail` batch tujuan + `accurate_position_*` di transaksi. Pindah posisi di lokasi yang sama tetap lewat Edit Unit.
- **Barang di Proyek / Barang di Gudang**: semua card material punya kotak `Total Stok` (semua gudang + proyek) dan baris `[Lokasi] [Jumlah]` dengan UI Stok Gudang Master Material. Tombol gambar + Detail Unit di pojok kanan atas semua card. Barang di Proyek: jumlah barang sesuai filter tampil di dalam opsi dropdown proyek.
- **Master Material**: menu hamburger card: `Riwayat Mutasi` (dulu tombol Buku Besar) paling atas. Tombol `Detail Stok` ikon BookOpen. Form Tambah Material: Warna/Motif selebar penuh → Foto Warna/Motif (Foto Produk) dengan tombol `Upload`/`Ganti Foto` + `Sample` (grid 2 kolom) → card pratinjau (seperti Tambah Aset).
- **Master Aset**: form Tambah Aset tombol `Pilih Foto` → `Ganti Foto` setelah ada foto.
- **Progres Kerja**: form Tambah/Edit Progres Kerja — daftar `Pilih Task (Satuan / Batch)` lebih panjang (`max-h-80`) + tombol `Lihat Semua Task` (`w-full` di HP).
- Service worker cache `gudanku-next-pwa-v13`. Tidak ada paket npm baru, tidak ada perubahan skema Dexie (field baru opsional).

## 3m. Unit Set di Detail Unit (Update 2 Des 2026)

- **SKU Aset** tetap tidak menampilkan barang isi set sebagai SKU / unit terpisah. Isi set hanya ditulis di SKU induk (`set_contents`, centang *Satuan Set*).
- **Detail Unit** (`/detail-barang/[id]`, unit dari SKU `is_set`): card **Unit Set** di bawah card Informasi Unit (`src/components/UnitSetSection.tsx`). Teks Isi Kelengkapan Set dipecah menjadi daftar (`parseSetContents` di `src/lib/unitSetEngine.ts`): dipisah koma / titik koma / baris baru; `2x Baterai`, `2 Baterai`, `Baterai x2`, `Baterai (2)` → Baterai 1, Baterai 2. Jumlah > 20 (misal `30x Sekrup`) tetap 1 baris. Kotak teks Isi Kelengkapan Set lama di card Informasi Unit diganti daftar ini.
- Tiap barang punya status **Sehat / Rusak / Servis / Dibuang** (default Sehat), diubah lewat dropdown badge oleh OWNER / ADMIN_GUDANG. Unit yang Dibuang / Hilang: status isi set terkunci. Header card menampilkan ringkasan (misal `4 Sehat · 1 Rusak`).
- Data per unit: `asset_units.set_item_status` (map key → `{status, updated_at, updated_by}`, key = nama dinormalkan + urutan, misal `baterai#2`) dan `set_item_log` (50 perubahan terakhir, tampil di timeline Riwayat Mutasi & Status sebagai `Unit Set: Baterai 2 → Rusak`). Status isi set tidak mengubah status unit induk maupun `qty_damaged` SKU.
- **Unit Consumable masuk ke Unit Set** (misal Mata Bor baru → Unit Set Mesin Drill): di form Tambah Aset, bila kategori SKU mengandung "Consumable" (`isConsumableCategory`), muncul toggle switch **Masukkan ke Unit Set** + dropdown *Unit Set tujuan* (unit dari SKU `is_set` yang aktif, bukan Dibuang/Hilang, tidak dalam perjalanan). Lokasi Tujuan dikunci mengikuti lokasi unit induk. Setelah unit dibuat, `attachUnitsToSet` mengisi `asset_units.parent_set_unit_id` dan status awal Sehat di `set_item_status` induk (key `unit:<unit_id>`).
- Kategori Consumable bawaan (`Consumable & Aksesoris Kerja`, prefix CSM) bertipe MATERIAL, tetapi **juga muncul di dropdown Kategori Tambah Aset** (`CategorySelect` type ASET + `isConsumableCategory`) dan ikut deteksi kata kunci Tambah Aset (`detectCategoryByKeywords` type ASET), sehingga mengetik "Mata Bor" di Tambah Aset otomatis memilih CSM dan memunculkan toggle.
- Unit dengan `parent_set_unit_id` **tidak tampil sendiri di daftar SKU Aset** (`/aset`; SKU yang semua unitnya di dalam set ikut disembunyikan). Unit itu tampil sebagai baris di card Unit Set induknya (link ke Detail Unit-nya, status bisa diubah seperti barang set lain, tombol `Keluarkan dari set` → `detachUnitFromSet`). Detail Unit milik unit tersebut menampilkan card `Bagian dari Unit Set [induk]` + statusnya di set. Halaman lain (Barang di Gudang/Proyek, Mutasi) tidak berubah; memindahkan unit induk tidak otomatis memindahkan unit di dalam set-nya.
- Online: field ikut tersimpan di `sync_records` (JSON) — tidak perlu SQL. Tidak ada perubahan skema Dexie (field opsional, tidak diindeks). Service worker cache `gudanku-next-pwa-v14`.

## 3n. Unit Set lanjutan, Dependensi & Luas Opname (Update 2 Des 2026 12:51)

- **Induk Unit Set** hanya unit kategori **Alat Berat** dan **Mesin & Power Tools** (`isParentEligibleCategory`, regex `alat berat|mesin|power tool`). Berlaku di toggle Tambah Aset, Tambah/Edit Unit Set, Pindah Induk dan saran induk. Unit di dalam set ikut lokasi induknya.
- **Menu Detail Unit** (hamburger): `Edit Unit Set` bila unit sudah punya Unit Set, `Tambah Unit Set` bila belum (hanya unit kategori induk). Modal `EditUnitSetModal` (`src/components/UnitSetTools.tsx`): daftar unit di dalam set (Pindah Induk / Lepas Induk) + cari & `Masukkan` unit mandiri di lokasi yang sama (bukan SKU induk yang sama, bukan unit yang punya set sendiri; urutan saran: pernah di set ini → Consumable → nama mirip). Menu `Tambah/Edit Dependensi` untuk semua unit aset.
- **Pindah Induk** (`moveUnitToParent`): ke induk lain di lokasi yang sama. **Lepas Induk** (`detachUnitFromSet`, alasan wajib: Tidak butuh / Rusak / Hilang / Lainnya): unit berdiri sendiri di SKU-nya; disimpan `set_detached_from`, `set_detached_reason`, `set_detached_at`. Tombol ada di card Unit Set induk, card `Bagian dari Unit Set` dan modal Edit Unit Set.
- **Saran induk** (`ParentSuggestionCard`): Detail Unit milik unit yang lepas dari induk menampilkan `Pasang ke induk lain?` (induk lama dulu, lokasi sama, nama mirip). Induk beda lokasi ditandai `Beda lokasi: mutasi dulu`.
- **Badge Unit Set** (`UnitSetBadge`, `getUnitSetBadge`): `Unit Set x/y Sehat` atau `Unit Set: n Rusak/Servis/Dibuang` (status terburuk) di header Detail Unit, kartu unit Detail SKU (`UnitCard`), Barang di Gudang dan Barang di Proyek.
- **Pencarian**: unit di dalam set tidak tampil sendiri di Barang di Gudang/Proyek dan SKU Aset; search bar ikut mencari nama/ID unit di dalam set (`getSetSearchText`) dan menampilkan card unit induknya (SKU Aset: bagian `Ditemukan di dalam Unit Set`). Unit yang lepas induk tampil biasa sebagai unit SKU.
- **Transfer Barang** (`TransferCart`): saat aset yang unitnya punya Unit Set ditambahkan ke keranjang, unit yang diambil dikunci (`CartLine.unit_ids`) dan muncul pop-up `Unit Set yang ditinggal di [asal]?` — centang unit yang ditinggal + alasan (Tidak butuh / Rusak / Hilang / Lainnya), atau `Bawa Semua & Lanjutkan`. Setelah transfer tersimpan, unit yang ditinggal dilepas dari induk (alasan + nomor surat jalan). Unit yang ikut dibawa mengikuti lokasi induk lewat `syncSetChildrenLocations` (dipanggil setiap `reload()` di AppDataContext; ikut status Dalam Perjalanan & hasil Cross-Check). Unit di dalam set tidak bisa dipilih sendiri di keranjang.
- **Dependensi** (`asset_units.dependency_unit_ids`): switch `Dependensi` di Tambah Aset (saran `suggestDependencies`: nama mirip, Mesin/Alat Berat, lokasi sama; atau cari unit) → semua unit baru menyimpan dependensi. Detail Unit punya card `Dependensi` (Membutuhkan / Dibutuhkan oleh). Di Master Task / Progres Kerja, saat menambah Aset ke Kebutuhan Barang ada switch `Dependensi` dengan saran SKU (`getSkuDependencySuggestions`: dependensi unit, isi Unit Set, nama mirip) — SKU terpilih ikut ditambahkan sebagai kebutuhan (1 Unit/Set, tanpa duplikat).
- **Opname Material Proyek**: input `Luas area dikerjakan` Panjang × Lebar (meter, koma/titik) dengan hasil m² langsung di sebelahnya; disimpan di transaksi opname (`area_length_m`, `area_width_m`, `area_m2`) sebagai database luas pekerjaan untuk RaB.Ku.
- Semua field baru opsional di record (sync_records) — tidak perlu SQL, tidak ada perubahan skema Dexie. Service worker cache `gudanku-next-pwa-v15`.

## 3o. Unit Set: cari induk, lepas barang Isi Kelengkapan, Consumables saja (Update 2 Des 2026 15:15)

- **Tambah Aset › Masukkan ke Unit Set**: dropdown induk diganti kolom cari (`ParentSearchPicker`, `searchSetParents`). Urutan: nama cocok → lokasi sama dengan lokasi tujuan barang baru → nama A-Z; tanpa kata kunci tampil 5 teratas. Tiap baris: ID unit kecil di atas, Nama Barang, Lokasi Saat Ini; tombol ikon gambar di kanan membuka foto unit (cadangan foto SKU; tombol disembunyikan bila keduanya foto default).
- **Barang dari teks Isi Kelengkapan Set** (misal Kabel Massa di Mesin Las) kini punya tombol **Pindah Induk / Lepas Induk** di card Unit Set dan modal Edit Unit Set (`SetItemActions`, `detachTextSetItem`). Saat dilepas, barang menjadi unit aset sendiri (1 ID, tanpa catatan Barang Masuk) dengan SKU kategori Consumables di lokasi induk; SKU baru menyimpan `set_origin_name`. Barang bernama sama yang dilepas berikutnya masuk ke SKU yang sama. Hanya berlaku untuk unit induk itu: key barang dicatat di `asset_units.set_removed_keys` induk, teks Isi Kelengkapan Set di SKU tidak berubah. Status unit baru: Hilang bila alasan Hilang, Dibuang bila statusnya Dibuang, Rusak bila Rusak/Servis atau alasan Rusak, selain itu Sehat. Pindah Induk = dilepas lalu langsung dimasukkan ke induk lain di lokasi yang sama. Hanya Owner / Admin Gudang.
- **Edit Unit Set**: kandidat `Masukkan` hanya unit kategori Consumables (`getAttachCandidates`). Modal menampilkan seluruh daftar Unit Set (barang Isi Kelengkapan Set + unit yang dimasukkan) beserta status dan tombol Pindah/Lepas Induk.
- Field baru opsional (`set_removed_keys`, `set_origin_name`) — tidak perlu SQL. Service worker cache `gudanku-next-pwa-v16`.

## 3p. Transfer Unit dari Detail Unit & Merk Consumables (Update 2 Des 2026 20:52)

- **Menu hamburger Detail Unit (Aset)**, urutan baru: Transfer Unit · Tambah/Edit Dependensi · Edit Unit · Tambah/Edit Unit Set · Rincian SKU Induk · Super Delete (hanya unit Hilang/Dibuang). Material tidak berubah (tanpa Transfer).
- **Transfer Unit** (Owner / Admin Gudang): pop-up pilih jenis transfer sesuai lokasi unit — di Gudang: Kirim ke Proyek / Transfer antar Gudang; di Proyek: Transfer antar Proyek / Retur ke Gudang. Unit selain Sehat hanya bisa Retur ke Gudang dari proyek. Lalu dibuka `/mutasi-barang?tab=transfer&mode=<mode>&unit=<id>` dan unit itu langsung masuk keranjang (qty 1, `unit_ids` = unit tsb). Bila unit punya Unit Set, muncul pop-up konfirmasi Unit Set yang sudah ada (pilih yang ditinggal + alasan). Aturan 1 keranjang = 1 lokasi asal tetap berlaku.
- Menu Transfer Unit tampil abu-abu + alasan bila: Recycle Bin, Hilang, Dibuang, Dalam Perjalanan, unit ada di Unit Set unit lain (ikut induk), atau tidak ada jenis transfer yang bisa dipakai (`getUnitTransferBlock`, `src/lib/unitTransferBrand.ts`). `ActionMenuItem.disabledReason` baru.
- Keranjang Transfer Barang disimpan di `sessionStorage` (`gk_transfer_carts_v1`) per tab browser, sehingga unit dari beberapa Detail Unit bisa dikumpulkan. Saat dipulihkan, baris aset yang unitnya sudah pindah lokasi / dihapus dibuang.
- **Merk** (`asset_units.brand`, opsional): diinput di Tambah Aset (hanya kategori Consumables), Edit Unit (Consumables atau unit yang sudah punya merk) dan Edit Unit Set (per unit Consumables yang dimasukkan ke set). Ada saran merk yang pernah diinput; ejaan disamakan dengan merk yang sudah ada (`canonicalBrand`, "bosch" → "Bosch"). Merk **tidak memecah SKU**.
- Pencarian Aset: kata kunci yang cocok dengan merk unit menampilkan SKU-nya + label "Cocok merk: …"; unit di dalam Unit Set juga dicari per merk (card induk). Dropdown barang di keranjang Transfer juga mencari merk. Merk tampil di Informasi Unit (Detail Unit) dan kartu unit.
- **Pop-up Detail SKU** (menu SKU › Detail di halaman Aset): tiap kartu unit punya tombol **Transfer** (Owner / Admin Gudang) yang membuka pop-up jenis transfer yang sama. Tombol abu-abu + alasan bila unit tidak bisa ditransfer; disembunyikan untuk unit Hilang/Dibuang.
- **Super Delete (Update 2 Des 2026 20:58 & 21:11)**: Super Delete **SKU** dan **Material** tidak ada lagi di tampilan utama (kartu SKU Aset, menu Detail Material) — hanya di **Settings › Arsip SKU**. SKU hanya bisa di-Super Delete bila tidak punya unit aktif atau **semua unitnya Hilang / Dibuang** (unit Sehat / Rusak / Servis menahan; dicek juga di `forceArchiveSku`). Material tetap hanya bila stok 0. Super Delete **per unit** tetap ada di menu Detail Unit dan kartu unit pop-up Detail SKU, tapi **hanya untuk unit Hilang / Dibuang**; tersedia juga di Settings › Arsip SKU › Unit Hilang / Dibuang. Dialog konfirmasi (Batal / Ya, Super Delete) menampilkan peringatan tambahan untuk unit Hilang.
- Field baru opsional — tidak perlu SQL. Service worker cache `gudanku-next-pwa-v17`.

## 3q. Edit Harga & Edit Spesifikasi di Edit Unit (Update 2 Des 2026 21:19)

- **Edit Harga** di modal Edit Unit (Detail Unit), atau **Input Harga Awal Beli** bila harga beli unit masih Rp0 (`UnitPriceEditor`, `updateUnitPurchasePrice`). Mengganti `asset_units.purchase_price` + tanggal beli (opsional) khusus unit ini; chart Riwayat Harga dan total nilai barang ikut memakai harga baru. Harga lama tetap tersimpan di `asset_units.price_log` (maks 50).
- **Riwayat Perubahan Harga** (`PriceChangeHistory`): daftar harga lama → baru dengan persen naik/turun (seperti data inflasi), tanggal & pengubah. Tampil di Detail Unit (unit itu) dan halaman Riwayat Harga (semua unit SKU terpilih, dengan ID unit). Juga masuk Riwayat Mutasi & Status unit.
- **Edit Spesifikasi / Ukuran** (`UnitSpecEditor`, `changeUnitSpec`) khusus unit ini. Ukuran tersimpan di SKU, jadi unit pindah ke SKU dengan nama, kategori & ukuran baru: SKU yang sudah ada (misal unit kedua yang diubah ke ukuran sama), atau SKU baru salinan SKU lama (ID SKU baru dari prefix kategori). ID unit tetap; qty_total / qty_damaged kedua SKU disesuaikan; dicatat di `asset_units.spec_log` dan Riwayat Mutasi & Status.
- Hanya Owner / Admin Gudang. Field baru opsional — tidak perlu SQL. Service worker cache `gudanku-next-pwa-v18`.

## 3r. Opname Proyek: Stok Setelah Task, Cari Master Task & Kalimat Pemakaian (Update 2 Des 2026 23:21)

**Tanpa migrasi SQL** (field baru `material_transactions.usage_note` opsional, ikut `sync_records`; Dexie tidak naik versi).

- **Bug "tidak bisa simpan opname" (Wiremesh M8)**: tombol `Simpan Opname` dulu abu-abu tanpa pesan saat jumlah masih sama dengan stok sistem. Kini alasan selalu tampil di kotak kuning di atas tombol (task belum diisi / belum ada pemakaian / stok bertambah).
- **Card `Jumlah Stok Material Terakhir`**: stok material di proyek (rincian kemasan) + tanggal perubahan terakhir (`getLastProjectMaterialChange`).
- Input `Jumlah Fisik di Proyek` diganti **`Stok Setelah Task Dilakukan`** (boleh desimal 2 digit).
- **Opname proyek hanya mencatat pemakaian**: stok setelah task > stok terakhir ditolak ("Stok tidak bisa bertambah lewat opname. Penambahan stok di proyek harus lewat Transfer / Barang Masuk."); sama dengan stok terakhir → "Belum ada pemakaian". Berlaku di `performProjectOpname` dan `performProjectOpnameManualTask`.
- **Nama task (aturan OFF): ketik atau cari Master Task** (`searchTaskMasters`, maks 6 saran, task yang sudah di-merge disembunyikan). Memilih task dari Master Task → transaksi memakai task itu (`task_name` "… (Master Task)"), material otomatis ditambah ke kebutuhan task bila belum ada. Nama yang tidak cocok → task baru Input Manual seperti Notulen 11. Task yang sudah di-merge diarahkan ke task tujuan.
- **Kalimat pemakaian** (`buildOpnameUsageSentence`): "[jumlah + satuan] telah digunakan untuk melakukan [task] untuk luas bangunan [P×L] m²." (bagian luas tidak tampil bila kosong). Tampil langsung di modal, disimpan di `usage_note`, dan muncul di riwayat proyek pada modal Detail Stok. Berlaku untuk task berjalan (aturan ON) maupun ketik/cari (aturan OFF). Transaksi dari task berjalan kini juga menyimpan `task_master_id`.

Lanjutan Master Ruangan → bagian 3s.

## 3s. Master Ruangan, Dasar Hitung Luas & Saran Retur (Update 2 Des 2026 23:33)

**Tanpa migrasi SQL**: tabel baru hanya di Dexie + `sync_records` (bisa ditulis OWNER & ADMIN_GUDANG). Dexie **versi 9** hanya MENAMBAH tabel `room_masters` (`room_master_id, room_name`) dan `project_rooms` (`project_room_id, project_id, room_master_id`); data QA lama tidak disentuh. `room_masters` ikut dipertahankan saat "Mulai bersih".

- **Master Ruangan global** (`room_masters`: nama, `is_manual_input`): Pengaturan › Master Data › **Master Ruangan** (tambah, ganti nama → nama di semua proyek ikut berubah, hapus hanya bila tidak dipakai proyek). Nama yang diketik saat menambah ruangan proyek otomatis masuk Master Ruangan (badge Input Manual) dan bisa dipakai ulang di proyek lain.
- **Ruangan per proyek** (`project_rooms`): Detail Proyek › tab **Ruangan** (sejajar Kebutuhan Alat & Daftar Task Detail). Isi: nama (cari Master Ruangan / ketik baru), Panjang, Lebar, Tinggi dinding, pengurang pintu/jendela per sisi (opsional). Sisi **A & C = sisi panjang**, **B & D = sisi lebar**. Otomatis: Lantai = P×L, Plafon = P×L, Keliling = 2(P+L), Dinding = Σ(panjang sisi × tinggi − bukaan sisi).
- **Master Task › Dasar Hitung Luas** (`task_masters.area_basis`, OWNER): `LANTAI` / `DINDING` / `PLAFON` / `METER_LARI` / `LUAS_TANAH` / `MANUAL`. Badge "Luas: …" di kartu Master Task.
- **Opname Proyek**: blok Dasar Hitung Luas (default dari Master Task, bisa diganti khusus opname ini; OWNER: task tanpa dasar hitung otomatis menyimpan pilihan pertama). Untuk Lantai/Dinding/Plafon/Meter lari: cari & pilih **lebih dari satu ruangan** (opsional), ruangan baru bisa ditambah langsung dari kolom cari; Dinding & Meter lari bisa pilih **Semua sisi** atau sisi A/B/C/D. Ditambah **Area tambahan di luar ruangan** (P×L; Meter lari: panjang saja). Luas tanah memakai `projects.land_area_m2`. Total tampil di bar hitam dan masuk kalimat: "2 Pail telah digunakan untuk melakukan Cat Dinding di Kamar Utama (sisi A, B) + Dapur untuk luas 38,4 m² dinding." Disimpan di transaksi: `area_basis`, `opname_rooms` (nama, sisi, luas per ruangan — tetap ada walau ruangan dihapus dari proyek), `work_area_total`. Mode Manual tetap mengisi `area_length_m/area_width_m/area_m2` seperti sebelumnya.
- **Rata-rata pemakaian per m² / m** (`getMaterialUsageRates`): total pemakaian ÷ total luas dari semua opname proyek yang mencatat luas, per task & dasar hitung (mis. 0,12 Liter/m² dinding). Tampil di modal opname untuk task yang dipilih; data untuk RaB.Ku.
- **Saran retur** (`getMaterialReturnSuggestion`) di Detail Stok per proyek: muncul bila sisa material > 0 dan (proyek `SELESAI` — sekalian jumlah unit alat yang masih di proyek — atau semua task proyek yang memakai material itu sudah dicentang selesai). Tombol **Buat Retur ke Gudang** → `/mutasi-barang?tab=transfer&mode=return&project=…`.

## 3a. Master Kategori, Stand-by Proyek & Saran Kategori (Notulen 3)

* **14 kategori standar** (Aset: Alat Berat `ALB`, Mesin & Power Tools `MSN`, Perkakas Tangan `PKT`, Alat Ukur `ALU`, Scaffolding & Bekisting `SCF`; Material: Semen & Agregat `SMN`, Besi & Kawat `BSI`, Hebel & Bata Dinding `HBL`, Bambu & Kayu `BMB`, Pemipaan & Sanitasi `PMP`, Keramik & Granit `KRM`, Cat & Kimia Bangunan `CAT`, Consumable & Aksesoris Kerja `CSM`, Finishing & Aksesoris Umum `FNS`).
* Prefix otomatis = 3 konsonan pertama nama kategori, dicek bentrok secara real-time, dan **dikunci** setelah disimpan. Kategori yang masih dipakai tidak bisa dihapus.
* Tombol **`+ Kategori Baru`** di samping dropdown kategori pada form Tambah Aset & Tambah Material.
* **Alat Stand-by Proyek** (`is_project_standby`, default dari kategori): tidak masuk `Saran Kembalikan ke Gudang` selama proyek `Berjalan`; saran retur baru muncul saat proyek `Selesai`.
* **Smart Stock Check:** unit Sehat SKU yang sudah ada di proyek dihitung `Tersedia di Proyek` (bukan Urgent). Tombol **`+ Minta Unit Tambahan`** di Detail Proyek menambah kebutuhan untuk kerja paralel.
* **Saran 2 lapis saat input barang:** (1) saran dari master data yang sudah ada — termasuk stok 0 / Hilang / Dibuang — yang mengunci kategori, prefix, ukuran & kemasan; (2) auto-pilih kategori dari kata kunci (frasa spesifik diutamakan) dengan badge `Dipilih Otomatis`. Pilihan manual mengunci kategori.

---

## 3b. Material FIFO & Batch (Notulen 4)

* Setiap penambahan material = **batch terpisah** (`material_stocks`) dengan tanggal masuk, harga per Satuan Beli, supplier, lokasi penempatan (Gudang Utama / proyek aktif) dan `Posisi Akurat` (autocomplete).
* Material dengan toggle **FIFO** dikeluarkan dari batch paling lama dulu; Surat Jalan menampilkan lokasi ambil dan memberi peringatan bila batch yang lebih baru dipilih.
* Satuan Beli `Dus` diganti `Box`; isian Pack/Box & Biji/Pack hanya tampil untuk `Box`; Min Alert dihapus. Badge `Stok Baru` tampil 24 jam.

---

## 4. Ringkasan Halaman & Aturan Logika Bisnis

* **Dashboard (`/`):** Card 1 `Barang di proyek` = angka yang sama dengan halaman Barang di Proyek (helper `getItemsAtProjectsSummary`); Card 2 membuka modal Detail Surat Jalan terakhir langsung di Dashboard; Card 3 = akumulasi batch Barang Masuk di Riwayat; Card 4 → `/aset?filter=Rusak`. Status kebutuhan: `Urgent` / `Tersedia di Proyek` / `Terpenuhi`.
* **Mutasi Barang (`/mutasi-barang`):** 6 Tab dalam 1 baris horizontal-scroll dengan jarak seragam (Notulen 7; lihat 3f). Dilengkapi counter badge merah/abu-abu sesuai spesifikasi, field `Dihitung Oleh` & `Pembawa Barang`, combobox `Proyek Tujuan` pada `Masuk Suplier`, simbol arah `Masuk`/`Keluar`/`Refund/Sisa`, serta detail item & jumlah pada `Riwayat`.
  * *Notulen 4:* proyek `Selesai` / `Belum Mulai` tetap tampil di dropdown transfer tetapi nonaktif dengan label status. `Masuk Suplier` = satu nota multi-item (Material dan/atau Aset) dengan qty, harga, opsi FIFO, nama supplier & tanggal (opsional). Riwayat menampilkan nominal besar + badge `Tujuan`; modal detail tanpa catatan, berisi daftar barang terstruktur.
* **Proyek (`/proyek`, `/proyek/[id]`, `/proyek/tasks`):** Luas tanah (`land_area_m2`), Google Maps link & alamat opsional, swipeable 2-slide carousel di setiap card proyek (`Progres Pekerjaan` max 3 task & `Kebutuhan Alat Urgent`), banner 3D/AI, dynamic priority antara kebutuhan alat dan task detail, `+1` skip rule (`Saran Kembalikan ke Gudang`), serta halaman global `/proyek/tasks`.
  * *Notulen 4:* tombol `Edit Detail Proyek` (kanan, sejajar `Kembali ke Daftar Proyek`; nama proyek baru ikut mengganti lokasi barang), `Ulangi Progress` (OWNER, dengan konfirmasi: fase aktif → `DITUNDA`, fase sebelumnya aktif lagi, semua centang tetap tersimpan), konfirmasi saat membatalkan centang task, dan `Selesaikan Proyek` ikut menandai fase terakhir `Selesai`.
* **Aset (`/aset`)** — *Notulen 5:* 4 tombol ikon kanan atas (Gambar SKU, Riwayat, Edit, Detail/BookOpen), ikon QR besar tanpa bingkai di kanan-tengah, `Valuasi Sehat:` di kanan bawah (nilai di baris berikutnya), tombol `Catat Rusak` & `Dibuang / Hilang` berupa outline berwarna dengan teks hitam, tombol `Super Delete` bersyarat. *Sebelumnya:* kartu SKU tanpa `Pembawa Terakhir`, jumlah Sehat besar, badge `Tujuan Proyek` (24 jam), modal `Detail` berisi kartu per unit & riwayat perbaikan. `Perbaiki` memilih unit lalu wajib 3 bukti: foto/dokumen nota, video, dan nama tempat perbaikan. Autocomplete nama/ukuran/warna mencegah SKU ganda.
* **Material (`/material`):** filter `Stok Baru` / `FIFO` / `Ada Sisa Proyek` / `Stok Menipis`, modal `Detail` sebaran stok **per gudang** & proyek per batch FIFO.
  * *Opname di semua lokasi:* modal `Detail` punya tombol `Opname` di setiap batch gudang (`PENYESUAIAN_OPNAME`, sama seperti tombol Opname di card) dan di setiap proyek yang pernah/masih memegang material ini. Opname proyek mencatat transaksi `OPNAME_PROYEK` (qty = fisik − saldo sistem; negatif = terpakai/berkurang) yang ikut dihitung di `getProjectMaterialBalance`. **Wajib memilih task berjalan** (`getRunningTasksForMaterial`): task di fase progres proyek berstatus `AKTIF` yang Master Task-nya punya kebutuhan material ini (cocok `material_id`, atau nama kebutuhan tanpa material_id ada di nama material, mis. `Semen` ↔ `Semen Tiga Roda 50kg`). Tanpa task yang cocok, tombol Simpan nonaktif dan muncul petunjuk menambah material ke kebutuhan Master Task. Task tersimpan di `task_checklist_id` & `task_name`, tampil di riwayat proyek pada modal Detail.
  * *Notulen 5:* tombol `Detail` outline; rincian kemasan `(1 Box · 2 Pack)` di bawah jumlah biji (abu-abu, tidak tebal). Buku Besar: ikon arah di kiri judul, `Asal → Tujuan` di kanan judul, jumlah lebih besar, khusus `Masuk Suplier` total harga di kanan + harga per biji kecil di bawahnya. Tambah Material: saran `Posisi Akurat` mengikuti `Lokasi Penempatan`; posisi baru yang diketik otomatis masuk Master Posisi Akurat. Pop-up sukses setelah Aset/Material baru tersimpan.
* **Barang di Gudang (`/barang-di-gudang`)** — *Notulen 5:* kartu ringkasan dinamis per gudang (klik untuk filter), ikon foto di pojok kanan bawah tiap kartu barang (Notulen 7), badge kondisi di samping ID unit (`Sehat` hijau lembut, `Rusak` merah lembut, tidak tebal; `Baru Tiba` tetap).
* **Barang di Proyek (`/barang-di-proyek`)** — *Notulen 5:* Card 2 `Barang Terakhir ke Proyek` (hanya jumlah unit yang besar, nama proyek di bawah, tanggal kanan atas); Card 3 sejajar baris dengan Card 1 & 2 (`-` / `Tidak Ada Kerusakan` bila kosong); Card 4 tidak merah/tebal bila 0; ikon foto per kartu.
* **Riwayat Harga (`/riwayat-harga`)** — *Notulen 5:* kartu `Harga Terakhir` paling kiri; tombol `Tambah Harga` (Aset/Material, Harga, Toko, Tanggal, Diskon Member % / Tanpa Diskon / Tidak Diketahui) + badge diskon; toggle `Transaksi & Manual` vs `Data Eksternal`. Data Eksternal: impor **Google Sheet** (link biasa otomatis diubah ke ekspor CSV; sheet harus bisa dibuka siapa saja yang punya link), **Upload Excel** (`.xlsx` / `.csv`, dibaca di browser tanpa library baru), dan **Internet** (a. ambil harga dari URL produk via JSON-LD/meta/teks "Rp"; b. cari harga pasar berdasarkan nama barang + link Tokopedia/Shopee/Google Shopping/Bukalapak). Baris impor dicocokkan otomatis ke aset/material (bisa diubah manual di pratinjau). API route: `/api/price-import/sheet`, `/api/price-import/url`, `/api/price-import/search` (butuh server `npm run start`, tidak berjalan offline). *Sebelumnya:* pilih Aset (SKU) atau Material; 3 kartu (Terendah, Rata-rata tertimbang, Terakhir dengan badge +%/−% vs pembelian sebelumnya); grafik interaktif Harian/Bulanan/Tahunan (tooltip harga, tanggal, supplier) + tampilan tabel; Quick Estimator (qty × harga terakhir & × rata-rata). Grafik SVG murni tanpa dependensi baru.
* **Dashboard & Proyek** — *Notulen 5:* tombol `Kirim Barang` di kanan atas kartu `Barang yang dibutuhkan` (Notulen 7: total di kirinya kini berupa jumlah item, bukan nominal). Detail proyek: nama/nomor fase di atas judul task, badge `Daftar Task Detail` dihapus, `Kebutuhan Alat` & `Daftar Task Detail` jadi 2 tab.
* **Progres Kerja (`/progres-kerja`):** *Notulen 5:* autocomplete `Urutan Fase` menampilkan fase yang sudah ada (+ opsi fase baru). Task mendukung `Skala Luas Tanah` (`Ya`/`Tidak`) dengan kalkulasi `Math.ceil(durasi * (luas_tanah / 100))`, multi-select batch task ke Progres Kerja, akumulasi durasi otomatis, dan deduplikasi kebutuhan (*Dibaca Satu*).

---

## 5. Catatan Operasional (Build & PWA)

* `start.bat` menghentikan server lama di port 3000, lalu selalu menghapus `.next` dan menjalankan `npm run build` sebelum `npm run start`, agar UI hasil update terbaru selalu ikut tampil (sebelumnya build dilewati bila `.next` sudah ada).
* `public/sw.js` memakai cache `gudanku-next-pwa-v19` (file `/_next/` dan `/api/` tidak pernah di-cache; halaman network-first) dengan rute `/mutasi-barang`, `/proyek/tasks`, `/barang-di-proyek`, `/barang-di-gudang`, `/gudang`, `/riwayat-harga`, `/pembelian`, `/rab` (Modul 1); cache versi lama dihapus otomatis saat service worker aktif.
* `.env.example` berisi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (salin ke `.env.local`).
* Mode online butuh 4 Environment Variables di hosting: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GUDANKU_SETUP_CODE`. Panduan langkah demi langkah: `PANDUAN-ONLINE.md`. Jangan isi env tersebut di `.env.local` PC bila ingin tetap memakai mode lokal/QA di `start.bat`.

---

## 6. Modul 1: Aplikasi RaB.Ku (`/rab`) — RAB & RAP Proyek (RAB Notulen 01–04)

RaB.Ku adalah aplikasi kedua di repo yang sama, khusus **OWNER**. Pengguna utama memakai laptop (tabel lebar, navigasi `Tab`/`Enter`, indikator `Tersimpan`), dan iPhone dipakai untuk memantau.

### 6.1 Design System & Navigasi
* Memakai **Dsg.Sys-30.11.26** (§3g/§3i) secara penuh: token `primary`/`brand`/`surface`, `rounded-control/card/sheet`, mode Siang/Malam/Otomatis, 4 tingkat `font_scale`, select `min-h-[44px] h-11`, modal bermargin simetris (`RabModal`, overlay `p-4`), pop-up sukses di setiap aksi CRUD (`run(fn, pesan)` di `RabDataContext`), dan format uang `Rp. 2.500.000`.
* **App-Switcher** `GudanKu | RaB.Ku` ada di sidebar dan drawer, dan hanya tampil untuk OWNER. Di `/rab` brand berganti `RaB.Ku`, menu sidebar dan bottom bar berganti `RAB_MENU`, tombol CTA menjadi `Buat RAB Baru`, dan lebar konten `max-w-[1680px]`.
* **Breadcrumbs pintar** mengenali `/rab` dan `/rab/[id]` (label `Lembar Kerja RAB · <proyek>`, dibaca dari `sessionStorage` `rab_project_of_<id>` yang ditulis lembar kerja).
* Warna RAB (harga klien) = **sky**, warna RAP (modal) = **violet**, dipakai konsisten di kolom tabel, subtotal tab, dan rekap. Stabilo baris: `FIX` hijau, `PERKIRAAN` kuning, `CEK_HARGA` merah.

### 6.2 Database (`supabase/migration_rab_notulen1.sql`)
* Hanya **CREATE** (idempoten, `IF NOT EXISTS`). Tidak ada DROP/ALTER pada tabel Gudangku.
* 8 tabel baru: `rab_headers`, `rab_work_items`, `rab_rap_breakdowns`, `rab_historical_imports`, `rab_work_masters`, `rab_companion_rules` (seed 22 aturan, ID tetap `7ab00000-…`), `rab_addendums`, `rab_addendum_items`. Semua punya index, CHECK constraint, dan trigger `updated_at`.
* Satu revisi aktif per proyek (partial unique index). `rab_rap_breakdowns.subtotal` adalah kolom generated. Baris Sisa Proyek/milik sendiri dipaksa harga 0. Trigger `rab_sync_rinci_unit_price` menjaga harga RAP baris RINCI = Σ rincian / volume.
* FK ke tabel Gudangku (`projects`, `users`, `work_progress_masters`, `materials`, `assets`) dibuat kondisional (`NOT VALID`) hanya bila tabel/kolomnya ada.
* **RLS OWNER-only:** fungsi `gk_rab_is_owner()`, policy `<tabel>_owner_only` di semua tabel `rab_*`, ditambah policy **RESTRICTIVE** di `sync_records` untuk `table_name LIKE 'rab\_%'` (select/insert/update). Akibatnya Mandor/Admin tidak bisa membaca atau menulis baris RAB walau tersinkron, sementara baris non-RAB tetap berjalan seperti biasa. Sudah diuji di PostgreSQL 16 lokal.
* Di aplikasi: Dexie **versi 10** menambah tabel `rab_*` (versi 8 dipakai Notulen 9 untuk `master_unit_scales`, versi 9 untuk Master Ruangan), dan `SYNC_TABLES` ikut mencerminkannya ke `sync_records`. Kolom lokal `skipped_phase_ids` (fase yang dikonfirmasi "memang tidak dikerjakan") hanya ada di JSON sinkron, tidak di tabel SQL.

### 6.3 Batas Read-Only Gudangku
* Modul RAB **hanya membaca** `projects`, `work_progress_masters`, `project_task_checklists`, `materials`, `asset_skus`, `price_history`, `material_stocks`, `material_transactions` dari snapshot (`src/lib/rab/gudangkuRead.ts`).
* Semua tulis lewat `src/lib/rab/rabStore.ts` yang hanya menyentuh tabel `rab_*` dan memanggil `assertOwner()` di setiap aksi. RAB yang `LOCKED` atau revisi arsip ditolak oleh `assertEditable()`.
* **Tanpa middleware:** sesi Supabase disimpan di localStorage browser (bukan cookie), jadi `middleware.ts` tidak bisa membaca peran. Proteksi dilakukan oleh guard di `src/app/rab/layout.tsx` (kartu `Akses Ditolak` untuk non-OWNER) dan RLS di database sebagai pengaman sebenarnya.

### 6.4 Halaman
* **`/rab` (Beranda):** daftar proyek dengan status RAB (`Belum Ada RAB` / `Draft` / `Locked` / `Ada Addendum`), Harga Klien, Modal, Profit, dan biaya per m² dibanding rata-rata (di bawah 0,8× rata-rata muncul `Cek pekerjaan terlewat`). Tombol: `Buat RAB Baru` (kosong / Opsi B dari Pustaka Harga / salin dari RAB lain dengan rasio luas tanah; satuan `ls`, `unit`, `titik`, dll. tidak diskalakan), `Impor Excel RAB Lama`, `Aturan Saran Item`. Query `?aksi=baru|impor|aturan&proyek=<id>` membuka modal terkait.
* **Impor Excel:** parser `.xlsx`/`.csv` tanpa dependensi (`spreadsheetParser.ts` + `historicalImport.ts`), dengan deteksi baris header, baris fase (romawi / huruf besar), dan baris jumlah yang dilewati. Metadata tahun dan nama proyek lama, lalu pratinjau sebelum disimpan ke `rab_historical_imports` + `rab_work_masters`. `.xls` lama diminta disimpan ulang sebagai `.xlsx`. *Catatan:* SheetJS tidak dipakai karena paket npm `xlsx@0.18.5` punya CVE terbuka dan CDN resminya tidak bisa diakses dari lingkungan build.
* **`/rab/[id]` (Lembar Kerja):**
  * Tab per fase `work_progress_masters` (subtotal RAB di tiap tab) + `Lain-lain`, `Rekap & Negosiasi`, `Kontrol Budget`, `Addendum (CCO)`. Pemilih revisi dan indikator `Tersimpan`.
  * Tabel baris: Uraian (autocomplete Pustaka Harga per tahun + tombol `Pakai AVERAGE`), Blok, Volume, Satuan, Harga Satuan RAB, Mode RAP `CEPAT`/`RINCI`, Harga Satuan RAP, margin, stabilo. Aksi baris: sisip, naik/turun, duplikat, hapus. `Enter` pindah ke sel bawah. Di HP tampil sebagai kartu.
  * **Laci Rinci:** kategori Material/Alat/Upah/Subkon dengan filter `Semua`. Material dan aset dipilih dari gudang (harga terakhir per satuan dasar). Material dengan stok `SISA_PROYEK` atau aset milik sendiri otomatis RAP Rp. 0.
  * **Alat harga:** Auto-Markup % (per fase / seluruh proyek, bisa sekalian dibulatkan), Bulatkan Harga RAB (ROUNDUP 500/1.000/5.000), Duplikat Blok Pekerjaan.
  * **Simulasi negosiasi:** Cara A (toggle, potongan disebar ke baris `boleh dipotong` tanpa pernah di bawah RAP; data asli tidak diubah) atau Cara B (potongan nominal di rekap). Keduanya saling meniadakan. `Simpan Revisi Baru` menyalin header + baris + rincian; revisi lama menjadi arsip.
  * **Co-Pilot Checklist:** task standar fase, task proyek, dan kebutuhan yang `Belum Dianggarkan`, dengan tombol `Masukkan ke RAB` (stabilo Cek Harga). **Saran item pendamping** dari `rab_companion_rules`.
  * **Periksa Dulu (Pre-Lock):** fase kosong, material tanpa upah, baris Cek Harga, harga 0. Kunci ditahan sampai tiap temuan dibuka atau dikonfirmasi. Saat dikunci, harga baris masuk Pustaka Harga (`PROJECT_RAB`).
  * **Rekap:** subtotal, potongan, Management Fee (toggle, dari nilai bersih), PPN (toggle, dari bersih + fee), Grand Total; sisi modal: RAP + Contingency %, Profit bersih.
  * **Addendum (CCO)** aktif setelah `LOCKED`: tambah/kurang pekerjaan dan approve, tanpa mengubah angka kontrak.
* **Ekspor klien (anti-bocor):** `buildClientOffer()` membangun dokumen whitelist (`ClientOfferDoc`) hanya berisi uraian, volume, satuan, harga satuan, jumlah, potongan, fee, PPN, dan grand total, dihitung ulang dari angka yang dicetak. `assertNoLeak()` menolak kunci yang mengandung `rap|contingency|margin|profit|breakdown|sisa|modal|internal|discountable|highlight`. PDF lewat jendela cetak (`Save as PDF`); Excel lewat penulis `.xlsx` mini tanpa dependensi (`xlsxWriter.ts`, format `"Rp. "#,##0`).

### 6.5 [HIGHLIGHT TRACE: GUARDRAIL-V1] Budget Guardrail Dual-Mode
* Tab `Kontrol Budget` di Lembar Kerja, ditandai badge mencolok **`[Beta • Kontrol Budget v1]`** (`data-trace="GUARDRAIL-V1"`, komponen `GuardrailPanel.tsx`; logika `computeBudgetGuardrail()` di `gudangkuRead.ts`) agar mudah dicari (`grep GUARDRAIL-V1`) dan direvisi setelah uji lapangan.
* **Realisasi** = transaksi `KELUAR_PROYEK` ke proyek (yang tidak menunggu cross-check) − `RETUR_SISA_PROYEK`, dalam rupiah, dipetakan ke fase menurut tanggal transaksi vs `started_at` instance progres proyek. Pemakaian sebelum fase pertama ditampilkan sebagai "tidak terpetakan".
* **Mode Cepat:** RAP fase vs rupiah pemakaian, status `Aman` (< 80%), `Waspada` (80–100%), `Lewat Budget` (> 100%). **Mode Rinci:** untuk baris RINCI, sisa kuota volume dan rupiah per material.
* Hanya membaca data Gudangku, tidak menulis apa pun. Hal yang perlu ditinjau di uji lapangan: ambang 80%, pemetaan fase per tanggal (fase tumpang-tindih), dan pemakaian alat/upah yang belum tercatat di gudang.

### 6.6 File Utama
`src/app/rab/{layout,page}.tsx`, `src/app/rab/[id]/page.tsx`, `src/components/rab/*`, `src/context/RabDataContext.tsx`, `src/lib/rab/*`, `src/types/rab.ts`, `supabase/migration_rab_notulen1.sql`.
