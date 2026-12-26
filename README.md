# GudanKu Konstruksi v2 (Next.js 15 Mobile-First PWA)

Aplikasi manajemen pergudangan, aset tetap, material sisa proyek, serta progres kerja konstruksi berbasis **Next.js 15 (App Router) + TypeScript + Tailwind CSS + Lucide Icons + Dexie (Offline IndexedDB) + Supabase**.

## Menjalankan Aplikasi
1. Pastikan dependensi terpasang:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Jalankan development atau production build:
   ```bash
   npm run build
   npm run start
   ```
   Atau klik dua kali `start.bat` di Windows. `start.bat` kini **selalu membangun ulang** (`.next` dihapus lalu `npm run build`) agar perubahan UI terbaru langsung tampil.
4. Jika browser masih menampilkan tampilan lama, lakukan *hard refresh* (Ctrl+Shift+R). Service worker memakai cache `v5` dan tidak menyimpan file build sehingga cache lama dibersihkan otomatis.
3. Buka `http://localhost:3000/`.

## Mode Online (Login & Sinkron Multi-HP)
Untuk dipakai bersama di beberapa HP dengan login masing-masing (Vercel + Supabase), ikuti **`PANDUAN-ONLINE.md`** dan jalankan `supabase/migration_online1.sql`. Mode online aktif otomatis bila Environment Variables Supabase diisi saat build; tanpa itu (mis. `start.bat` di PC) aplikasi tetap berjalan dalam mode lokal.

## Setup Supabase (Opsional, mode lokal lama)
Aplikasi berjalan **Offline-First di Dexie IndexedDB** secara langsung dengan seed data awal. Untuk menyinkronkan ke Supabase Cloud:
1. Jalankan `supabase/schema.sql`, `supabase/migration_update2.sql`, `supabase/seed.sql`, lalu `supabase/migration_notulen3_4.sql` di SQL Editor Supabase. Database yang sudah berjalan cukup menjalankan `migration_notulen3_4.sql` (non-destruktif, aman diulang).
2. Isi `.env.local` (lihat `.env.example`) atau masukkan kredensial melalui menu **Settings → Pengaturan akun → Koneksi Supabase Cloud**.

## Fitur Utama & Struktur Halaman
1. **Dashboard (`/`)**: Grid 2×2 KPI Cards, `Barang yang segera dibutuhkan` (proyek aktif + fase + deduplikasi), dan kartu scroll horizontal `Barang rusak`.
2. **Mutasi Barang (`/mutasi-barang`, dulu Konfirmasi Barang)**: Pemindai QR (`html5-qrcode`), Keranjang Surat Jalan (kompresi foto `< 300 KB` via `browser-image-compression`, tanda tangan layar `react-signature-canvas`, prioritas `SISA_PROYEK` sebelum `STOK_BARU`), Pengiriman Urgent, Saran Retur, dan Persetujuan Owner.
3. **Proyek (`/proyek` & `/proyek/[id]`)**: Kartu proyek dengan checklist task langsung di dalam card, konfirmasi lanjut fase otomatis, jadwal mulai proyek otomatis (`TERJADWAL` → `BERJALAN`), highlight alamat Google Maps, urutan prioritas dinamis (alat vs task), dan galeri inventaris dengan peringatan `+1` skip rule (`Saran Kembalikan ke Gudang`).
4. **Aset (`/aset`)** & **Material (`/material`)**: CRUD penuh, konversi bertingkat (`Box → Pack → Biji`), opname, dan stiker QR.
5. **Progres Kerja (`/progres-kerja`)**: CRUD Master Progres Kerja & Master Task (khusus `OWNER`), kalkulasi durasi otomatis, serta deduplikasi kebutuhan alat/material (*Dibaca Satu*).
6. **Riwayat Harga (`/riwayat-harga`)**: statistik harga beli, grafik Harian/Bulanan/Tahunan, dan Quick Estimator.
7. **Settings (`/settings`)**: Tab `Pengaturan akun` (semua role), Tab `Daftar Pengguna` (khusus `OWNER`), Tab `Master Kategori` (`OWNER` & `ADMIN_GUDANG`).

## KasKu (`/kasku`) — Buku Kas
Buku kas harian dan proyek untuk satu pencatat. Tampilannya memakai design system GudanKu (`Dsg.Sys-30.11.26`), termasuk Mode Malam dan kontras; huruf di layar buku sengaja lebih besar.
- `/kasku` (HP pencatat): Uang keluar / Uang masuk → Berapa? → Untuk mana? → Untuk apa?, coret, pindahkan proyek, hitung uang di laci, foto nota, dan kirim salinan.
- `/kasku/pendamping` (monitor): nilai kontrak, keuntungan dan margin, halaman bulanan (cetak/PDF, Excel), hasil hitung laci, dan gabung salinan.
- **Sidebar** sama dengan GudanKu/RaB.Ku (`src/components/kasku/Kerangka.tsx`): tetap di laptop, bar atas di monitor ultrawide, panel geser lewat tombol menu di HP. Pindah ke GudanKu/RaB.Ku lewat Settings. Staff KasKu tidak melihat Pendamping dan Settings.
- **Satu buku bersama** untuk OWNER, ADMIN, dan Staff KasKu (tabel `kas_*`). Catatan ditulis ke IndexedDB `KasKu` dulu, lalu dikirim dari antrean (`src/lib/kasku/sinkron.ts`) saat ada catatan baru, saat internet kembali, dan tiap 20 detik; foto nota baru diunduh saat dilihat. Sinkron GudanKu (`sync_records`) tidak berjalan di `/kasku`. Sebelum SQL dijalankan, KasKu bekerja per perangkat dan pindah lewat berkas salinan.
- **Perangkat yang sudah punya buku sebelum ada sinkron** selalu ditanya dulu: menjadikannya buku bersama, atau mengunduh salinannya lalu memakai buku bersama.
- **Nama proyek dan material dipakai bersama GudanKu & RaB.Ku, hanya baca** (`src/lib/kasku/acuan.ts` → fungsi database `kasku_referensi()`). Membuat atau mengganti nama proyek hanya di GudanKu/RaB.Ku. Nilai kontrak, uang diterima, dan status margin adalah isian KasKu.
- **Akses:** wajib login di mode online. OWNER dan ADMIN mendapat akses penuh yang sama. **Staff KasKu** (`STAFF_KASKU`) hanya bisa memakai KasKu: setelah login, atau saat membuka alamat lain mana pun, langsung kembali ke `/kasku`, dan data GudanKu/RaB.Ku tidak pernah diunduh ke HP-nya. Halaman pendamping (nilai kontrak, margin, salinan) tertutup untuknya; saat ganti HP, OWNER/ADMIN login dulu di HP itu untuk memasukkan salinan. Role lain dan akun nonaktif ditolak oleh `PenjagaAkses`.
- **Sebelum membuat akun Staff KasKu** jalankan `supabase/migration_role_staff_kasku.sql` di SQL Editor (menambah role, menutup data GudanKu & RaB.Ku lewat RLS, membuka daftar nama proyek & material untuk KasKu, dan membuat tabel buku kas bersama).
- **Sebelum UpahKu dipakai** jalankan `supabase/migration_upahku1.sql` di SQL Editor, setelah file Staff KasKu di atas (tabel tukang, tarif, dan absen, khusus Owner & Admin). Uji: `npm run test:upahku` dan `npm run test:upahku-db` (memakai Postgres sementara di komputer yang menjalankannya, bukan Supabase).
- **Setelah versi dengan pertanyaan keamanan di server online** jalankan `supabase/migration_keamanan.sql` di SQL Editor. Semua pengguna diminta mengisi ulang pertanyaan keamanannya. Lalu nyalakan `Require current password when changing password` di pengaturan password Supabase Auth.
- **Aturan:** saldo dan keuntungan selalu dihitung, tidak disimpan; catatan tidak bisa dihapus atau diubah, hanya dicoret (dijaga di `src/lib/kasku/db.ts`); nominal bilangan bulat rupiah.
- **Offline:** `public/kasku-sw.js` (scope `/kasku`) menyimpan halaman beserta file build-nya, terpisah dari `public/sw.js`.
- Uji hitungan: `npm run test:kasku`.
