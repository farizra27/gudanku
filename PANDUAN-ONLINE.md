# Panduan Online GudanKu (Vercel + Supabase)

Panduan ini untuk memasang GudanKu secara online supaya bisa dipakai bersama di beberapa HP
(Android & iPhone) dengan login masing-masing. Di PC, `start.bat` tetap berjalan dalam mode lokal
seperti biasa (data uji / QA tidak terganggu).

## Yang dibutuhkan
| Akun | Biaya | Untuk apa |
|---|---|---|
| GitHub | Gratis | Menyimpan kode aplikasi |
| Supabase | Gratis (proyek dijeda bila 7 hari tidak dipakai) | Database, login, sinkron data |
| Vercel | Hobby gratis (non-komersial) / Pro ±USD 20 per bulan | Menjalankan aplikasi di internet (link HTTPS) |

## 1. Supabase (database & login)
1. Masuk ke https://supabase.com/dashboard → **New project**.
   * Nama: `gudanku`, Region: **Southeast Asia (Singapore)**, buat password database dan simpan baik-baik.
2. Setelah proyek siap, buka **SQL Editor** → **New query**, tempel seluruh isi file
   `supabase/migration_online1.sql`, lalu klik **Run**. (Aman dijalankan ulang. File SQL lama tidak perlu dijalankan.)
   Setelah itu buat **New query** lagi, tempel isi `supabase/migration_notulen6.sql` (Pembelian, Cross-Check, Izin Harga), lalu **Run**. Urutannya: `migration_online1.sql`, `migration_online1_grants.sql`, lalu `migration_notulen6.sql`. Semuanya aman diulang.
3. Buka **Authentication → Sign In / Providers → Email**:
   * Matikan **Allow new users to sign up** (akun dibuat oleh OWNER dari aplikasi).
   * Matikan **Confirm email** bila ada pilihan tersebut.
4. Buka **Project Settings → API Keys** dan catat 3 hal (jangan dibagikan ke siapa pun selain Vercel):
   * **Project URL** (contoh `https://abcd1234.supabase.co`)
   * **Publishable key** (atau `anon` key)
   * **Secret key** (atau `service_role` key) — rahasia, jangan dikirim lewat chat.

## 2. GitHub (kode)
1. Buat repository baru yang **Private**, misalnya `gudanku`, tanpa README.
2. Beri tahu Claude nama repository-nya; Claude akan mengunggah kode (tanpa file `.env`, `node_modules`, `.next`).

## 3. Vercel (aplikasi online)
1. Masuk ke https://vercel.com dengan akun GitHub → **Add New → Project** → pilih repository `gudanku` → **Import**.
2. Framework otomatis **Next.js**. Buka bagian **Environment Variables** dan isi 4 variabel:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari langkah 1.4 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable / anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret / service_role key |
   | `GUDANKU_SETUP_CODE` | Kode bebas buatan Anda, mis. `gudang-2026-xyz` (dipakai sekali saat setup) |

3. Klik **Deploy**. Setelah selesai Anda mendapat link seperti `https://gudanku.vercel.app`.

## 4. Pemakaian pertama
1. Buka link di HP OWNER → muncul **Setup Pertama**. Isi Kode Setup, nama, email, password → **Buat Akun OWNER**.
2. Pilih **Mulai bersih (master saja)** untuk mulai dengan data asli (Master Kategori, Gudang, Progres Kerja & Task tetap ada),
   atau **Unggah semua data perangkat ini** bila ingin membawa data yang ada di perangkat itu.
3. Isi 2 pertanyaan keamanan.
4. Buka **Settings → Daftar Pengguna → Tambah Pengguna** untuk OWNER kedua dan anak owner (role `ADMIN_GUDANG`).
   Isi email & password awal, lalu sampaikan langsung ke orangnya.
5. Di HP lain: buka link → **Masuk** → **Ambil data dari cloud**.

## 5. Pasang sebagai aplikasi di HP
* **Android (Chrome):** buka link → menu ⋮ → **Install app** / **Tambahkan ke Layar utama**.
* **iPhone (Safari):** buka link → tombol **Bagikan** → **Tambahkan ke Layar Utama**. Selalu buka dari ikon di layar utama.

## Cara kerja sehari-hari
* Data tersimpan di HP dan dikirim ke cloud otomatis (±20 detik, atau segera setelah ada perubahan).
* Saat sinyal hilang aplikasi tetap bisa dipakai. Tanda **"N Belum terkirim"** di header akan hilang sendiri begitu online.
* Bila dua orang mengubah data yang sama hampir bersamaan, perubahan yang terkirim terakhir yang dipakai.
* Lupa password: OWNER membuka **Settings → Daftar Pengguna → Atur ulang password**.
* Keluar dari akun: tombol **Keluar** di kanan atas.
