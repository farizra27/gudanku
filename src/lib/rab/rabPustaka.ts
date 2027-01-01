/**
 * Isi Pustaka Editor DWG: satu artikel per fitur atau aturan. Murni data (dimuat belakangan lewat import()).
 * Setiap PR yang menambah atau mengubah fitur Editor DWG wajib memperbarui artikelnya di sini.
 * Teks di antara *bintang* = nama tombol, tab, atau isian PERSIS seperti di layar (diperiksa oleh tests/pustaka.test.mjs).
 */
import type { SearchGo } from './rabSearch';

export type PustakaCat = 'mulai' | 'ruangan' | 'lantai' | 'dinding' | 'bukaan' | 'fasad' | 'struktur' | 'besi' | 'tangga' | 'finishing' | 'listrik' | 'pipa' | 'taman' | 'tiga' | 'berbagi' | 'logic' | 'rab';

export const PUSTAKA_CATS: { id: PustakaCat; label: string }[] = [
  { id: 'mulai', label: 'Mulai & tampilan' },
  { id: 'ruangan', label: 'Ruangan' },
  { id: 'lantai', label: 'Lantai, elevasi & tanah' },
  { id: 'dinding', label: 'Dinding' },
  { id: 'bukaan', label: 'Pintu, jendela & pagar' },
  { id: 'fasad', label: 'Fasad & ornamen' },
  { id: 'struktur', label: 'Struktur beton' },
  { id: 'besi', label: 'Besi tulangan & semen' },
  { id: 'tangga', label: 'Tangga & atap' },
  { id: 'finishing', label: 'Finishing & interior' },
  { id: 'listrik', label: 'Lampu & kelistrikan' },
  { id: 'pipa', label: 'Pemipaan' },
  { id: 'taman', label: 'Area, taman & kolam' },
  { id: 'tiga', label: 'Tampilan 3D' },
  { id: 'berbagi', label: 'Unduh, import & berbagi' },
  { id: 'logic', label: 'Aturan umum' },
  { id: 'rab', label: 'Hitungan ke RAB' },
];

export interface Pustaka {
  id: string;
  cat: PustakaCat;
  title: string;
  /** Satu kalimat: apa ini dan gunanya. */
  sum: string;
  /** Langkah memakai, berurutan. */
  how?: string[];
  /** Cara kerja: aturan yang dipakai sistem. */
  logic?: string[];
  /** Rumus, ditulis seperti di buku. */
  calc?: string[];
  /** Bawaan & batas: [nama, nilai]. */
  num?: [string, string][];
  /** Hal yang sering keliru atau belum bisa. */
  note?: string[];
  /** Pengaruhnya ke RAB. */
  rab?: string;
  keys?: [string[], string][];
  /** Kata lain untuk pencarian. */
  kw?: string;
  rel?: string[];
  /** Tempatnya di editor. */
  go?: SearchGo;
}

type Rest = Omit<Pustaka, 'id' | 'cat' | 'title' | 'sum'>;
const list = (cat: PustakaCat, rows: [string, string, string, Rest][]): Pustaka[] => rows.map(([id, title, sum, rest]) => ({ id, cat, title, sum, ...rest }));

const STRUCT: SearchGo = { bar: 'bar-edit-struktur' };
const ROOMS: SearchGo = { tab: 'rooms', area: 'ruangan' };

export const PUSTAKA: Pustaka[] = [
  ...list('mulai', [
    ['susunan', 'Susunan layar editor', 'Letak menu di Editor DWG, supaya tahu harus mencari di mana.', {
      logic: [
        'Baris atas pertama: lantai, pilihan 2D, 3D, dan Tampak, Lock Edit, Undo, Redo, Unduh, dan Simpan.',
        'Baris atas kedua: *Edit Struktur*, *Mode & Layer*, *Dimensi*, Overlay, serta *Teks & Dots*.',
        'Deretan ikon di samping (di HP: di bawah layar): semua panel, dari *Cari* sampai *Cek Denah* dan *Pustaka*.',
        'Di layar 1920 px ke atas, baris kedua terbuka penuh dan bisa diciutkan. Edit Struktur pindah ke bar ikon di bawah denah 2D.',
      ],
      kw: 'menu tata letak layout toolbar sidebar', rel: ['geser-zoom', 'hp', 'simpan-undo'],
    }],
    ['geser-zoom', 'Geser, zoom, dan putar pandangan', 'Memindahkan pandangan tanpa mengubah denah.', {
      num: [['Zoom', '25 sampai 800%'], ['Zoom 100%', 'Bangunan dan Area pas di layar, tanpa jalan']],
      keys: [[['Scroll'], 'Geser denah'], [['Ctrl', 'Scroll'], 'Perbesar atau perkecil'], [['Ctrl', 'Seret'], 'Putar kanvas'], [['N'], 'Kembali ke tampilan Normal']],
      note: ['Putaran kanvas hanya mengubah pandangan. Untuk mengubah arah rumah, lihat Fasad menghadap.', 'Di HP: seret satu jari untuk menggeser, cubit dua jari untuk zoom.'],
      kw: 'pan kompas rotasi perbesar', rel: ['arah-fasad'],
    }],
    ['layer', 'Mode & Layer dan filter tampilan', 'Memilih apa yang terlihat di denah: kolom, sloof, balok, plint, listrik, pipa, besi, dan peil.', {
      how: ['Buka *Mode & Layer* di baris atas kedua.', 'Centang satu atau beberapa elemen.', 'Tekan N untuk mematikan semua filter sekaligus.'],
      logic: ['Selama filter aktif, hanya benda yang cocok dengan filter itu yang bisa diklik. Ini mencegah salah pilih saat denah ramai.', 'Mode Bersih, Hanya Tampilkan Ruangan, dan Hide Furniture hanya mengubah tampilan. RAB tidak berubah.'],
      note: ['Bila sebuah benda tidak bisa diklik, periksa dulu apakah ada filter yang aktif.'],
      go: { bar: 'bar-mode' }, kw: 'normal bersih filter sembunyikan elemen layer', rel: ['kunci'],
    }],
    ['dimensi', 'Garis dimensi', 'Menampilkan ukuran di denah. Beberapa jenis bisa dinyalakan bersamaan.', {
      logic: ['Sudut ke sudut ruangan: ukuran tiap sisi ruangan.', 'Intersection ke intersection: jarak antar pertemuan dinding.', 'Kolom luar dan keliling bangunan diukur sampai muka luar, bukan as dinding.'],
      go: { bar: 'bar-dimensi', el: 'dims-toggle' }, kw: 'ukuran panjang garis', rel: ['gross'],
    }],
    ['teks', 'Ukuran teks, dots, dan skala UI', 'Membuat nama ruangan, titik sudut, atau seluruh tampilan editor lebih besar atau lebih kecil.', {
      num: [['Skala UI', '100% (50 sampai 150%, langkah 5)']],
      logic: ['Tersimpan per perangkat, jadi HP dan laptop bisa berbeda.'],
      go: { bar: 'bar-settings', el: 'font-room' }, kw: 'font huruf zoom besar kecil',
    }],
    ['patch-note', 'Patch Note', 'Riwayat pembaruan aplikasi per hari, dibuka tanpa keluar dari editor.', {
      how: ['Buka bagian *Teks & Dots* di baris atas kedua, lalu tekan *Patch Note*.', 'Pilih nama aplikasi untuk menyaring. Yang dipilih lebih dulu adalah RaB.Ku.', 'Tekan sebuah tanggal untuk membuka atau menutup rinciannya.'],
      logic: ['Isinya sama dengan Patch Note di Settings aplikasi.', 'Tanda *Baru* tampil sampai versi terakhir dibuka di perangkat ini.'],
      go: { do: 'patch' }, kw: 'versi riwayat pembaruan update changelog settings', rel: ['teks'],
    }],
    ['overlay', 'Overlay lantai lain', 'Menampilkan bayangan lantai lain di belakang lantai aktif untuk mencocokkan dinding dan kolom.', {
      how: ['Buka bagian Overlay di baris atas kedua dan pilih lantainya.', 'Geser bayangan bila letaknya belum cocok, lalu simpan posisinya.', 'Tekan tanda silang di sebelah pilihan untuk mematikan.'],
      go: { bar: 'bar-alat' }, kw: 'bayangan sejajarkan lantai bawah', rel: ['kelola-lantai'],
    }],
    ['cari', 'Cari', 'Mencari fitur, ruangan, pintu, lampu, pipa, dan catatan di semua lantai.', {
      how: ['Buka tab *Cari* dan ketik kata apa saja.', 'Klik hasilnya. Lantai, panel, dan bendanya langsung terbuka.'],
      logic: ['Semua kata yang diketik harus ada. Judul yang diawali kata itu tampil lebih dulu.', 'Hasil berjudul Pustaka membuka penjelasannya di sini.'],
      go: { tab: 'search' }, kw: 'search temukan',
    }],
    ['ukur-jarak', 'Ukur jarak dinding dan kolom', 'Mengukur jarak dinding ke dinding, kolom ke kolom, atau kolom ke dinding langsung di denah 2D.', {
      how: ['Tekan U atau ikon penggaris di kanan denah.', 'Klik objek pertama, lalu objek kedua. Garis ukur dan angkanya langsung muncul.', 'Pilih *As* atau *Muka dalam* di panel *Ukur jarak*, untuk ukuran berikutnya atau untuk tiap ujung ukuran yang sudah ada.', 'Untuk mengukur beberapa sisi dari objek yang sama, nyalakan *Tahan objek*.', 'Tekan nomor satu ukuran untuk menjadikannya patokan. Selisih ukuran lain langsung tertulis.', 'Tarik label angkanya bila menutupi gambar.'],
      logic: ['Dinding: *As* adalah garis sisi ruangan, dan *Muka dalam* masuk satu tebal dinding dari garis itu bila ukurannya gross, sama dengan dimensi Sudut–Sudut Ruangan.', 'Kolom: *As* adalah titik tengahnya, dan *Muka dalam* adalah permukaan yang menghadap objek lain.', 'Sisi tanpa dinding tidak punya tebal, jadi kedua angkanya sama.', 'Bila dua kolom tidak sebaris, *Arah ukur* bisa lurus, mendatar, atau tegak.', 'Ukuran mengikuti objeknya, jadi angkanya berubah saat dinding atau kolom digeser.', 'Ukuran ikut ke PDF dan DXF bila dimensi ditampilkan dan ukurannya tidak disembunyikan.'],
      calc: ['Dinding ke dinding: jarak as − 2 × tebal dinding. Contoh 4,00 − 0,12 − 0,12 = 3,76 m', 'Kolom ke kolom: jarak as − setengah lebar tiap kolom. Contoh dua kolom 20 cm berjarak as 3,00 m: 3,00 − 0,10 − 0,10 = 2,80 m'],
      note: ['Saat *Lock Edit* menyala, ukuran hanya sementara dan tidak disimpan.', 'Ukuran tidak tampil di 3D, gambar kerja, dan tautan klien.'],
      keys: [[['U'], 'Buka atau tutup Ukur jarak'], [['Esc'], 'Batalkan objek pertama, lalu tutup']],
      go: { do: 'measure' }, kw: 'measurement measure ukur penggaris meteran dimensi as muka dalam patokan selisih', rel: ['dimensi', 'gross', 'kalkulator'],
    }],
    ['kalkulator', 'Kalkulator', 'Kalkulator mengambang yang memahami satuan dan bisa mengambil angka langsung dari denah.', {
      how: ['Tekan K atau ikon kalkulator di kanan denah.', 'Ketik rumus, misalnya 3,5 m × 4 + 120 cm.', 'Untuk mengambil angka dari denah, pilih Luas, Keliling, atau Panjang sisi, lalu klik objeknya. Klik lagi untuk mengeluarkannya.', 'Klik isian di panel mana pun, lalu tombol Isi untuk menuliskan hasilnya di sana.'],
      logic: ['Satuan m dan cm disesuaikan sendiri dengan isian tujuan.', 'Hitungan material memakai koefisien yang sama dengan Saran RAB.', 'Kalkulator tidak mengubah denah atau RAB, kecuali lewat tombol Isi.'],
      num: [['Sisa potong keramik', '5% (bisa diubah)'], ['Cat per galon', '5 kg (bisa diubah)'], ['Riwayat', '30 hitungan terakhir per perangkat']],
      keys: [[['K'], 'Buka atau tutup kalkulator']],
      go: { do: 'calc' }, kw: 'hitung rumus material segitiga kemiringan luas',
    }],
    ['catatan', 'Catatan di denah', 'Menulis keterangan bebas di kanvas.', {
      note: ['Catatan tidak masuk RAB dan tidak dikirim ke tautan klien.'], go: { do: 'note' }, kw: 'note tulisan teks',
    }],
    ['cek-denah', 'Cek Denah', 'Daftar peringatan otomatis, supaya kesalahan ketahuan sebelum dibangun.', {
      how: ['Buka tab *Cek Denah*. Angka di ikonnya adalah jumlah peringatan.', 'Klik satu peringatan untuk menuju lokasinya.', 'Bila memang disengaja, abaikan. Peringatan yang diabaikan bisa ditampilkan lagi.'],
      logic: ['Ruangan tanpa pintu, jendela, atau lampu.', 'Dinding yang tidak sampai ke balok.', 'Daun pintu yang bertabrakan, bukaan yang bertumpuk, dan pintu yang terhalang perabot.', 'Balok kurang tinggi: di bawah bentang ÷ 16, atau di bawah bentang ÷ 8 untuk ujung yang menggantung.', 'Balok tanpa kolom dan jarak kolom yang melebihi batas.', 'Pipa menembus struktur, dan ruangan basah tanpa floor drain.', 'Ukuran anak tangga di luar batas nyaman.', 'Lampu tanpa saklar, lantai tanpa Rumah MCB, dan meteran yang belum dipasang.'],
      note: ['Cek ini hanya mengingatkan dan tidak mengubah denah. Hitungan struktur tetap perlu ahli struktur.'],
      go: { tab: 'check' }, kw: 'peringatan warning error salah periksa', rel: ['balok', 'kenyamanan-tangga'],
    }],
    ['simpan-undo', 'Simpan otomatis, Undo, dan Redo', 'Perubahan tersimpan sendiri dan bisa dibatalkan.', {
      logic: ['Tombol Simpan hanya penegasan. Simpan otomatis selalu berjalan, juga saat offline.', 'Perubahan yang berjarak kurang dari 0,5 detik digabung menjadi satu langkah Undo.', 'Saat Live Edit, Undo hanya membatalkan perubahan Anda sendiri.'],
      num: [['Langkah Undo', 'Paling banyak 60']],
      keys: [[['Ctrl', 'Z'], 'Undo'], [['Ctrl', 'Y'], 'Redo'], [['Esc'], 'Tutup alat yang aktif']],
      kw: 'batalkan ulangi save', rel: ['versi-denah', 'live'],
    }],
    ['versi-denah', 'Versi denah 7 hari', 'Lantai yang terhapus atau tertimpa masih bisa dipulihkan.', {
      how: ['Tutup editor dan buka halaman Ruangan & Ukuran.', 'Buka tab Denah dan cari bagian versi denah, lalu tekan *Pulihkan* di versi yang diinginkan.'],
      logic: ['Cadangan dibuat saat lantai dihapus, ditimpa import, atau diganti versi lain.', 'Ruangan yang dihapus satu per satu dalam 30 menit dihitung satu penghapusan.', 'Memulihkan juga membuat cadangan lebih dulu, jadi langkah itu pun bisa dibatalkan.'],
      kw: 'backup pulihkan terhapus hilang cadangan', rel: ['simpan-undo'],
    }],
    ['hp', 'Memakai editor di HP', 'Perbedaan cara pakai di layar kecil.', {
      logic: ['Tahan benda sekitar 0,4 detik untuk mengangkatnya. Geseran biasa hanya menggeser denah.', 'Tab ada di bawah layar. Panelnya punya ukuran setengah dan penuh.', 'Edit Ruangan membuka halaman penuh dengan denah di atasnya, lengkap dengan tombol Tambah Dots dan Hapus Dots.', 'Pilih banyak memakai tombol, karena tidak ada Shift: tab *Grup Ruangan* untuk ruangan, *Pilih Dots* untuk titik sudut.', 'Untuk menempel, tahan kanvas lalu tekan tombol Paste.', 'Di 3D ada dua analog: kiri untuk memutar pandangan, kanan untuk bergerak.'],
      kw: 'mobile ponsel android iphone sentuh',
    }],
    ['pintasan', 'Semua tombol pintas', 'Daftar tombol keyboard dan mouse di komputer.', {
      keys: [
        [['Shift', 'Klik ruangan'], 'Pilih banyak ruangan'], [['Shift', 'Klik dots'], 'Pilih banyak dots'], [['Shift', 'Klik dinding'], 'Ganti jenis dinding'], [['Shift', 'Klik jendela'], 'Pilih beberapa jendela'],
        [['X', 'Klik dinding'], 'Tambah titik sudut'], [['X', 'Klik titik'], 'Hapus titik sudut'], [['X', 'Klik pipa'], 'Hapus sisi pipa'],
        [['Panah'], 'Geser 5 cm (Shift 50 cm, Ctrl 1 cm)'], [['Ctrl', 'G'], 'Jadikan grup'], [['Ctrl', 'Shift', 'G'], 'Lepas grup'],
        [['Ctrl', 'C'], 'Salin'], [['Ctrl', 'V'], 'Tempel'], [['Ctrl', 'Z'], 'Undo'], [['Ctrl', 'Y'], 'Redo'],
        [['N'], 'Tampilan Normal'], [['K'], 'Kalkulator'], [['U'], 'Ukur jarak'], [['Esc'], 'Tutup atau keluar dari alat'],
      ],
      kw: 'shortcut keyboard hotkey', rel: ['gerak-3d'],
    }],
  ]),

  ...list('ruangan', [
    ['tambah-ruangan', 'Tambah ruangan', 'Membuat ruangan baru dengan menarik kotak di denah.', {
      how: ['Pilih *Edit Struktur*, Ruangan, *Tambah Ruangan*.', 'Klik lalu tarik di denah seukuran ruangan. Edit Ruangan langsung terbuka.', 'Atau tekan tanda + di deretan ikon untuk ruangan dengan ukuran bawaan.'],
      logic: ['Ruangan menempel ke ruangan lain dan dinding yang bersentuhan langsung dianggap dinding bersama.'],
      num: [['Sisi terpendek', '50 cm'], ['Grid', '5 cm']], keys: [[['Shift', 'Seret'], 'Bentuk persegi']],
      go: { do: 'add-room' }, kw: 'buat kamar baru room', rel: ['dinding-bersama', 'snap'],
    }],
    ['edit-ruangan', 'Edit Ruangan', 'Satu tempat untuk semua pengaturan sebuah ruangan.', {
      how: ['Klik ruangan di denah, lalu tekan Edit. Bisa juga dari tab *Ruangan dan Area*.', 'Pilih tabnya: Pintu dan Jendela, Lantai & Plafon, Kelistrikan, Warna Cat, Panel Kisi & Rak, Dinding Tambahan, Radius Sudut, dan lainnya.'],
      logic: ['Mengubah nilai yang mengikuti Universal atau grup berarti memutus ruangan itu saja. Ruangan lain tidak berubah.'],
      go: ROOMS, kw: 'pengaturan kamar ukuran panjang lebar tinggi', rel: ['universal', 'gross', 'info-ruangan'],
    }],
    ['dots', 'Titik sudut (dots)', 'Mengubah ruangan menjadi bentuk apa pun lewat titik sudutnya.', {
      how: ['Klik ruangan supaya titiknya muncul.', 'Tarik titik untuk mengubah bentuk.', 'Tahan X lalu klik dinding untuk menambah titik, atau klik titik untuk menghapusnya. Di HP pakai tombol Tambah Dots dan Hapus Dots.', 'Panjang tiap sisi dan derajat sudut juga bisa diketik di Edit Ruangan.'],
      logic: ['Titik menempel ke sudut lain, ke sumbu mendatar atau tegak, dan ke 45°.', 'Isi ruangan (dinding tambahan, dak, listrik, plafon, LED) ikut terbawa saat dinding bergeser.'],
      num: [['Jumlah titik', 'Minimal 3'], ['Menempel ke sudut', '20 cm'], ['Langkah', '5 cm']],
      go: ROOMS, kw: 'bentuk bebas polygon L segitiga sudut', rel: ['banyak-dots', 'radius'],
    }],
    ['banyak-dots', 'Geser banyak dots bersama', 'Memilih beberapa titik sekaligus lalu menggesernya bersama.', {
      how: ['Shift + klik titik-titiknya. Di HP: *Edit Struktur*, Ruangan, *Pilih Dots*.', 'Tarik salah satu titik, atau pakai tombol panah.', 'Nyalakan *Ikutkan dots yang menempel* bila sudut ruangan sebelah harus ikut.'],
      logic: ['Titik ruangan, tanah, dinding tambahan, dak, void, balok, dan garis atap boleh dicampur.', 'Titik lain yang berjarak sampai 2 cm dianggap menempel.', 'Pilihan batal bila jumlah titiknya berubah.'],
      note: ['Belum berlaku untuk titik pipa, railing, lisplang, dan topian.'],
      go: STRUCT, kw: 'multiple select pilih banyak titik', rel: ['pilih-banyak', 'dots'],
    }],
    ['radius', 'Radius Sudut', 'Membuat sudut ruangan melengkung.', {
      how: ['Buka Edit Ruangan, tab *Radius Sudut*, lalu isi radius tiap sudut.'],
      logic: ['Luas, keliling, dan luas dinding dihitung ulang menurut lengkungnya. Untuk Area, radius hanya gambar.'],
      go: ROOMS, kw: 'lengkung bulat curve',
    }],
    ['gross', 'Ukuran gross dan bersih', 'Aturan dasar ukuran ruangan: P × L sudah termasuk dinding atau belum.', {
      logic: ['Bawaannya gross: P × L yang diketik sudah termasuk tebal dinding.', 'Ruangan bertitik bebas memakai luas gambarnya.'],
      calc: ['Ukuran dalam = (P − 2 × tebal dinding) × (L − 2 × tebal dinding)', 'Contoh: 3,00 × 4,00 m dengan dinding 12 cm = 2,76 × 3,76 = 10,38 m²'],
      num: [['Tebal dinding', '12 cm']],
      rab: 'Luas lantai memakai ukuran dalam. Mengubah pilihan ini mengubah volume keramik dan pekerjaan lantai lain.',
      kw: 'net bersih kotor luas out to out tebal', rel: ['luas'],
    }],
    ['potong-garis', 'Potong Garis', 'Membelah ruangan dengan garis, termasuk garis miring mengikuti batas tanah.', {
      how: ['Pilih *Edit Struktur*, Ruangan, *Potong Garis*.', 'Tarik garis melewati ruangan. Atau klik satu sisi tanah untuk memotong sejajar sisi itu.', 'Pilih bagian yang disimpan, lalu tekan Potong.'],
      logic: ['Bagian terbesar tetap menjadi ruangan lama beserta pengaturannya. Bagian lain diberi nama dengan akhiran (2).', 'Bisa memotong semua lantai sekaligus.'],
      num: [['Jarak dari batas tanah', '0 sampai 1000 cm'], ['Potongan diabaikan', 'Di bawah 0,05 m²']], keys: [[['Shift', 'Seret'], 'Kunci sudut per 15°']],
      go: STRUCT, kw: 'cut belah bagi miring', rel: ['tanah'],
    }],
    ['salin-ruangan', 'Salin dan tempel ruangan', 'Menggandakan ruangan beserta isinya, juga ke lantai atau RAB lain.', {
      how: ['Pilih ruangan, tekan Ctrl + C.', 'Pindah lantai bila perlu, lalu Ctrl + V. Di HP: tahan kanvas, lalu tekan Paste.'],
      logic: ['Ikut tersalin: kolom manual, balok, sloof, plint, perabot, objek, saklar, dan stopkontak.', 'Tidak ikut: Rumah MCB dan meteran, karena cukup satu.', 'Nama salinan diberi akhiran (2).'],
      kw: 'copy paste duplikat', rel: ['salin-ukuran', 'template'],
    }],
    ['salin-ukuran', 'Salin ukuran', 'Menyalin bentuk dan P × L saja ke ruangan lain.', {
      how: ['Klik ruangan sumber, tekan ikon penggaris, pilih *Salin ukuran*.', 'Klik ruangan tujuan, tekan ikon penggaris, pilih *Tempel ukuran*.'],
      logic: ['Nama, bukaan, dan pengaturan ruangan tujuan tetap. Sudut kiri atasnya tidak bergeser.', 'Bukaan, cat, dan listrik pindah ke sisi yang cocok.'],
      kw: 'penggaris copy size dimensi', rel: ['salin-ruangan'],
    }],
    ['pilih-ruangan', 'Pilih banyak ruangan', 'Menggeser, memutar, atau mengatur beberapa ruangan tanpa membuat grup.', {
      how: ['Shift + klik ruangan satu per satu. Di HP: tab *Grup Ruangan*, *Pilih di denah*.', 'Tarik salah satunya untuk menggeser, tarik lingkaran putar untuk memutar, atau buka *Setelan*.'],
      logic: ['Diperlakukan sebagai grup sementara dan tidak pernah disimpan.', 'Elevasi bersama hanya untuk ruangan di satu lantai.', 'Pilihan kosong saat pindah lantai.'],
      go: { tab: 'group' }, kw: 'multiple select multi pilih', rel: ['grup', 'pilih-banyak'],
    }],
    ['grup', 'Grup Ruangan', 'Menyatukan beberapa ruangan supaya bergerak dan diatur bersama.', {
      how: ['Pilih beberapa ruangan, lalu tekan Ctrl + G atau *Jadikan grup*.', 'Klik sekali memilih seluruh grup. Klik dua kali membuka satu ruangan di dalamnya.', 'Titik putar (anchor) bisa digeser. Klik dua kali untuk mengembalikannya ke tengah.'],
      logic: ['Satu ruangan hanya boleh berada di satu grup. Grup boleh melintasi beberapa lantai.', 'Semua isi ikut bergerak: tangga, perabot, kolom, balok, sloof, taman, dan pipa.', 'Setelan grup mencakup elevasi, cat dalam dan luar, daya dan warna lampu, ceiling clearance, elevasi saklar, stopkontak, dan ball valve, serta gagang pintu.', 'Setelan yang tidak sama ditulis Beragam. Mengubahnya di satu ruangan memutus ruangan itu dari setelan grup.', 'Grup yang tersisa kurang dari 2 ruangan bubar sendiri.'],
      note: ['Atap otomatis tetap tepat hanya bila grup diputar kelipatan 90°.'],
      keys: [[['Ctrl', 'G'], 'Jadikan grup'], [['Ctrl', 'Shift', 'G'], 'Lepas grup'], [['Shift', 'Putar'], 'Kunci per 15°']],
      go: { tab: 'group' }, kw: 'group kelompok gabung anchor', rel: ['universal', 'pilih-ruangan'],
    }],
    ['template', 'Template ruangan dan rumah', 'Menyimpan ruangan atau rumah untuk dipakai lagi di proyek lain.', {
      how: ['Buka tab *Template* dan simpan ruangan terpilih atau seluruh rumah.', 'Seret template ke denah 2D atau 3D. Putar atau cerminkan sebelum menekan *Selesai*.'],
      logic: ['Rumah yang ditempel menjadi bangunan tambahan. Di proyek kosong, menjadi denah proyek.', 'Template bisa dijadikan denah proyek, dan langkah itu bisa di-Undo.'],
      go: { tab: 'tpl' }, kw: 'simpan contoh pustaka rumah', rel: ['salin-ruangan'],
    }],
    ['unit', 'Tipe Unit (rumah deret, kos)', 'Menggandakan layout menjadi beberapa unit berjajar.', {
      how: ['Buka tab *Tipe Unit* dan isi jumlah unitnya.', 'Pilih bentuk sama atau dicerminkan.', 'Nyalakan Buat RAB pada unit yang dihitung biayanya.'],
      logic: ['Mirror mencerminkan setiap unit kedua.', 'Unit duplikat hanya gambar sampai Buat RAB dinyalakan.', 'Unit yang dijadikan berbeda punya denah dan hitungan sendiri.'],
      num: [['Jumlah unit', '1 sampai 12']], note: ['Denah multi-unit hanya bisa memutar kompas, bukan seluruh denah.'],
      go: { tab: 'units' }, kw: 'kontrakan mirror duplikat deret', rel: ['arah-fasad'],
    }],
    ['info-ruangan', 'Informasi Ruangan', 'Ringkasan satu ruangan: ukuran, luas, jumlah bata, bukaan, lampu, dan alat listrik.', {
      how: ['Klik ruangan, lalu tekan ikon i.'], logic: ['Angka bertanda bintang adalah perkiraan.'], go: ROOMS, kw: 'info rangkuman detail',
    }],
  ]),

  ...list('lantai', [
    ['kelola-lantai', 'Tambah dan atur lantai', 'Menambah, menggandakan, mengganti nama, mengurutkan, atau menghapus lantai, termasuk Basement.', {
      how: ['Buka pilihan lantai di baris atas, lalu *Kelola Lantai*.', 'Ubah daftarnya, lalu tekan *Simpan*.'],
      logic: ['Rooftop selalu menjadi lantai paling atas.', 'Lantai yang dihapus tersimpan 7 hari di versi denah.'],
      calc: ['Dasar lantai = dasar lantai di bawahnya + dinding tertinggi + tinggi balok + tebal dak'],
      num: [['Tinggi lantai', '2 sampai 8 m (di Tampak)'], ['Tinggi dinding bawaan', '3 m']],
      kw: 'tingkat basement duplikat lantai', rel: ['overlay', 'versi-denah', 'atap'],
    }],
    ['elevasi', 'Elevasi ruangan dan beda peil', 'Menaikkan atau menurunkan lantai sebuah ruangan, misalnya garasi atau kamar mandi.', {
      how: ['Buka Edit Ruangan dan isi elevasinya dalam cm.', 'Untuk beberapa ruangan, Shift + klik ruangannya lalu isi di bar elevasi.'],
      logic: ['±0,00 adalah acuan. Lantai lebih rendah ditulis minus.', 'Dinding dan kolom otomatis memanjang mengikuti peil yang turun.', 'Lantai di atasnya ikut naik atau turun.', 'Dinding yang lebih rendah dari tinggi lantainya diberi peringatan, karena tidak sampai ke balok. Tekan *Samakan* untuk memperbaikinya.'],
      rab: 'Tambahan dinding, kolom, penahan tanah, dan urugan ikut dihitung.',
      go: ROOMS, kw: 'peil level tinggi lantai turun naik 0,00', rel: ['landai', 'penahan'],
    }],
    ['landai', 'Lantai miring dan anchor kelandaian', 'Membuat lantai landai, misalnya untuk ramp garasi.', {
      how: ['Di Edit Ruangan lantai terbawah, buka pengaturan peil dan nyalakan lantai miring.', 'Tentukan arah dan turunnya. Geser jangkar di denah untuk menentukan di mana kemiringan mulai.'],
      logic: ['Luas lantai dikalikan faktor miring, jadi sedikit lebih besar dari luas datarnya.', 'Area seperti carport juga bisa landai.', 'Pagar dan pintu garasi turun mengikuti lantai di bawahnya.', 'Bila sisi atas dan bibirnya sama tinggi, lantai masih datar dan muncul peringatan.'],
      note: ['Hanya untuk lantai terbawah.'], go: ROOMS, kw: 'ramp miring garasi carport anchor jangkar', rel: ['elevasi', 'garasi'],
    }],
    ['penahan', 'Penahan tanah', 'Menahan tanah di sisi ruangan yang lebih rendah.', {
      logic: ['Dipilih per sisi: sloof tambahan, pondasi beton, atau batu kali.', 'Sloof di perbatasan bisa ikut turun ke ruangan yang rendah.', 'Di Area, sisi Tanpa Dinding juga bisa diberi penahan.'],
      rab: 'Masuk Tanah & Pondasi.', go: ROOMS, kw: 'retaining wall turap batu kali', rel: ['elevasi'],
    }],
    ['tanah-jalan', 'Kelandaian tanah dan jalan', 'Mengatur kemiringan tanah di sekitar rumah dan jalan di depannya.', {
      calc: ['Turun muka tanah = kemiringan % × jarak dari pusat bangunan ke arah turunnya'],
      logic: ['Jalan punya sisi, lebar, jarak, kelandaian, dan elevasi yang boleh minus.', 'Kolom yang tertanam dan dinding pagar mengikuti muka tanah.'],
      num: [['Kelandaian jalan', '0 sampai 30%']], go: { tab: 'ground' }, kw: 'road kontur ground aspal', rel: ['elevasi'],
    }],
    ['tanah', 'Luas Tanah', 'Menggambar bidang tanah di bawah denah untuk mencocokkan bangunan dengan batasnya.', {
      how: ['Buka tab *Luas Tanah* dan tambah bidang tanah.', 'Isi panjang sisi dan sudutnya, atau tarik titiknya.', 'Pilih sudut mana yang bergeser saat panjang sisi diubah.'],
      logic: ['Terpisah dari luas bangunan dan tidak mengurangi apa pun.', 'Ruangan yang didekatkan ke sisi tanah akan menempel. Ini bisa dimatikan per bidang.', '*Bring to Top* dan *Bring Backward* mengatur apakah tanah digambar di atas atau di bawah ruangan.'],
      num: [['Jarak menempel', '25 cm']], note: ['Bidang tanah belum tampil di 3D.'],
      go: { tab: 'plot' }, kw: 'kavling plot lahan batas site', rel: ['dinding-tanah', 'potong-garis', 'arah-fasad'],
    }],
    ['dinding-tanah', 'Dinding dan struktur tanah', 'Tembok keliling di garis tanah, lengkap dengan kolom, balok, sloof, dan pondasinya.', {
      how: ['Di tab *Luas Tanah*, atur penempatan dan tinggi dinding untuk semua sisi atau per sisi.', 'Di denah, Shift + klik sisi tanah untuk berganti jenis: Luar, Dempet ruang, Dempet tetangga, Tanpa dinding.', 'Nyalakan bagian struktur yang diperlukan dan tambahkan bukaan gerbang.', 'Tekan *Edit struktur di denah* untuk mengubah satu per satu: klik kolom, sloof, balok, atau pondasinya, lalu seret, ubah ukurannya, atau hapus. *Kembalikan semua* mengembalikan yang buatan sistem.'],
      logic: ['Dempet tetangga digambar tebal di muka luarnya. Batanya dihitung penuh, tetapi plester, aci, dan cat hanya muka dalam.', 'Bagian yang berimpit dengan dinding bangunan memakai struktur bangunan, jadi tidak terhitung dua kali.', 'Kolom anak dan balok hanya dipasang di sisi yang berdinding.', 'Bisa dihubungkan tegak lurus ke dinding bangunan terdekat.'],
      num: [['Tinggi dinding', '2 m (0,3 sampai 12)'], ['Jarak kolom induk', '3 m'], ['Hubungan terjauh', '4 m']],
      rab: 'Masuk RAB, termasuk besinya.', keys: [[['Shift', 'Klik sisi tanah'], 'Ganti jenis dinding']], go: { tab: 'plot' }, kw: 'pagar keliling tembok batas gerbang mepet tetangga dempet', rel: ['tanah'],
    }],
    ['arah-fasad', 'Fasad menghadap dan kompas', 'Menentukan arah utara rumah. Ada dua cara dengan akibat berbeda.', {
      logic: ['Putar kompas: denah tetap seperti gambar, hanya arah utaranya yang berubah. Nama sisi, Tampak, dan matahari 3D ikut.', 'Putar denah: seluruh lantai, tanah, taman, dan jalan ikut berputar.', 'Isian putar di kartu kompas hanya memutar tampilan kanvas.', 'Sebutan Tampak Depan di gambar kerja mengikuti fasad.'],
      num: [['Fasad bawaan', 'Selatan, toleransi 45° ke kiri dan kanan']],
      go: { tab: 'plot', find: 'Fasad menghadap' }, kw: 'utara selatan timur barat orientasi rotasi', rel: ['tanah', 'matahari'],
    }],
  ]),

  ...list('dinding', [
    ['jenis-dinding', 'Jenis dinding per sisi', 'Tiap sisi ruangan punya status yang menentukan gambar dan hitungannya.', {
      how: ['Shift + klik dinding untuk berganti jenis, atau pilih di Edit Ruangan.'],
      logic: ['Luar: dinding luar bangunan, difinishing di kedua muka.', 'Dempet Ruang: dipakai bersama ruangan sebelah, bata dihitung sekali.', 'Dempet Tetangga: menempel bangunan tetangga, muka luarnya tidak dikerjakan.', 'Sisi Terbuka: tanpa dinding, bisa diberi railing atau kaca.', 'Dinding Parapet: tembok pendek dari bata atau beton.', 'Tanpa Dinding: menyatu dengan ruangan sebelah. Di Area, sisi ini juga tanpa balok.'],
      keys: [[['Shift', 'Klik dinding'], 'Ganti jenis berurutan']],
      go: ROOMS, kw: 'luar dempet terbuka parapet tanpa dinding status', rel: ['dinding-bersama', 'hitung-dinding'],
    }],
    ['dinding-bersama', 'Dinding bersama', 'Bagaimana sistem memperlakukan dinding yang dipakai dua ruangan.', {
      logic: ['Ruangan yang ditempelkan otomatis menjadi Dempet Ruang di kedua sisi.', 'Pasangan bata dihitung satu kali lalu dibagi rata ke ruangan pemakainya.', 'Plester, aci, dan cat dihitung per muka, jadi tiap ruangan menghitung muka dalamnya sendiri.', 'Railing dan parapet dipasang sekali. Sisi pasangannya menjadi Tanpa Dinding.', 'Bila status dan denah berbeda, muncul tombol *Samakan dengan denah*.'],
      kw: 'shared wall dempet dobel dua kali', rel: ['jenis-dinding', 'hitung-dinding'],
    }],
    ['dinding-tambahan', 'Dinding Tambahan', 'Sekat atau parapet di dalam ruangan yang tidak mengikuti batas ruangan.', {
      how: ['Buka Edit Ruangan, tab *Dinding Tambahan*, lalu gambar garisnya.', 'Atur bentuknya dengan dots. Pilih penuh atau parapet, bata atau beton.'],
      logic: ['Dinding bata penuh otomatis mendapat kolom praktis di setiap ujung dan sudut.'],
      num: [['Tinggi parapet', '1 m']], rab: 'Bata, plester, aci, dan cat dihitung untuk kedua mukanya.', go: ROOMS, kw: 'sekat partisi', rel: ['kolom'],
    }],
    ['bahan-dinding', 'Bahan dinding', 'Memilih hebel, bata merah, atau batako untuk seluruh proyek.', {
      how: ['Buka tab *Struktur*, *Ukuran Struktur*, lalu gulir ke bagian Dinding.', 'Di kartu *Bahan Dinding*, klik bahan yang dipakai.', 'Tebal dinding di denah diatur di kartu *Tebal Dinding Jadi*, tepat di bawahnya.'],
      num: [['Hebel', '8,75 buah/m², tebal 10 cm'], ['Bata merah', '70 buah/m², tebal 11 cm'], ['Batako', '12,5 buah/m², tebal 10 cm']],
      logic: ['Pasangan ½ bata = satu lapis bata utuh yang ditidurkan memanjang searah dinding. Tebalnya sama dengan lebar satu bata, sekitar 11 cm, yaitu setengah dari panjangnya. Batanya tidak dipotong dua.', 'Pasangan 1 bata tebalnya dua kali lipat, sekitar 22 cm. RaB.Ku menghitung pasangan ½ bata, yang umum untuk rumah tinggal.', 'Tebal dinding jadi = bahan dinding ditambah plester, acian, dan cat di kedua muka. Mengganti bahan tidak mengubah angka itu.', 'Lebar balok gantung ikut tebal bahan dinding tanpa plester.', 'Pilihan yang sama ada di Saran RAB, *Kebutuhan Material*.'],
      rab: 'Mengganti bahan menandai baris dinding dengan Cek Harga saat RAB diperbarui.', go: { tab: 'struct', find: 'Bahan Dinding' }, kw: 'bata ringan batako hebel tebal setengah bata 1/2 bata satu bata pasangan ganti bahan', rel: ['hitung-dinding', 'ukuran-struktur'],
    }],
    ['bentuk-dinding', 'Tinggi dan bentuk satu dinding', 'Mengubah panjang, tinggi, atau bentuk satu bidang dinding.', {
      how: ['Di 3D, klik ruangan lalu pilih edit dinding dan tarik titiknya. Bisa juga dari Tampak.'],
      logic: ['Tidak bisa melebihi panjang sisi atau tinggi ruangan, tetapi bisa ditarik turun sampai muka tanah.', 'Dinding bersama berubah di kedua ruangan.'], rab: 'Luas dinding mengikuti bentuk barunya.', go: { do: 'view3d' }, kw: 'miring tinggi wall shape', rel: ['tampak'],
    }],
    ['bukaan-polos', 'Bukaan tanpa pintu', 'Lubang di dinding tanpa daun pintu.', {
      logic: ['Tinggi bukaan 0 berarti terbuka penuh tanpa pasangan di atasnya.', 'Bila diisi, sistem menambah balok gantung setinggi 10 cm dan pasangan bata sampai puncak dinding.'],
      go: ROOMS, kw: 'lubang terbuka lorong tinggi bukaan', rel: ['balok-gantung'],
    }],
    ['railing', 'Railing, parapet, dan kaca tepi', 'Pengaman di Sisi Terbuka dan tepi void.', {
      how: ['Atur tipenya di *Finishing*, *Tipe Railing*.', 'Pasang per sisi dari Edit Ruangan.'],
      logic: ['Mengubah satu tipe mengubah semua tepi yang memakai tipe itu.', 'Parapet mendapat kolom praktis dan ring balok sendiri. Kolom praktis itu ada di tiap ujung dan tiap jarak maksimal kolom, dan bisa digeser, dihapus, atau dikembalikan lewat filter Kolom.'],
      num: [['Tinggi railing', '0,9 m'], ['Parapet', 'Tebal 15 cm, tinggi 1 m']], go: { tab: 'finish', fin: 'railing' }, kw: 'pagar balkon guardrail kaca', rel: ['jenis-dinding', 'railing-tangga'],
    }],
  ]),

  ...list('bukaan', [
    ['bukaan-proyek-lain', 'Bukaan & Pagar per proyek', 'Hanya yang terpasang di proyek ini yang tampil; tipe dari proyek lain ada di dropdown.', {
      how: ['Buka tab *Bukaan & Pagar*, lalu pilih jenisnya.', 'Buka dropdown *Dari proyek lain* dan tekan *Pakai* untuk menyalin tipenya ke proyek ini.'], logic: ['Tipe yang belum terpasang ada di dropdown *Belum dipasang di proyek ini*.', 'Tipe yang disalin berdiri sendiri: mengubahnya tidak mengubah proyek asalnya.'], go: { tab: 'types', find: 'Pintu' }, kw: 'salin pakai ulang tipe model', rel: [],
    }],
    ['tipe-bukaan', 'Tipe dan unit bukaan', 'Dasar semua pintu, jendela, dan pagar: satu tipe dipakai banyak unit.', {
      logic: ['Tipe punya kode, misalnya P1 atau J1. Mengubah tipe mengubah semua unit dengan kode itu.', 'Letak, arah, dan elevasi ambang diatur per unit.', 'Ukuran tipe adalah ukuran daun. Kusen 5 cm ditambahkan di luarnya.'],
      calc: ['Lubang pintu = (lebar + 10 cm) × (tinggi + 5 cm)', 'Lubang jendela = (lebar + 10 cm) × (tinggi + 10 cm)', 'Contoh: pintu 90 × 220 cm perlu lubang 100 × 225 cm'],
      num: [['P1', '1,00 × 2,50 m'], ['P2', '0,90 × 2,20 m'], ['P3', '0,80 × 2,10 m'], ['J1', '1,20 × 1,20 m'], ['BV1', '0,60 × 0,40 m']],
      rab: 'Jumlah per tipe masuk Kusen, Pintu & Jendela.', go: { tab: 'types' }, kw: 'kusen daun ukuran kode', rel: ['pasang-bukaan', 'tabel-kusen'],
    }],
    ['pasang-bukaan', 'Memasang pintu dan jendela', 'Menaruh bukaan ke dinding di 2D atau 3D.', {
      how: ['Buka tab *Bukaan & Pagar*.', 'Seret kartu tipenya ke dinding (di HP: seret titik-titik di kartunya). Kotak hijau berarti muat, merah berarti tidak.', 'Tanpa menyeret: di komputer klik *Pasang* di kartunya, di HP ketuk titik-titiknya, lalu pilih dindingnya.', 'Geser di sepanjang dinding, balik arah, atau ketik jaraknya.', 'Klik bukaannya di denah atau 3D, lalu ikon tempat sampah di sebelah tombol tutup setelannya. Tipenya tetap ada, dan bukaan lain di dinding itu tidak bergeser. Dalam satu grup jendela, sisanya merapat dengan jarak grup.'],
      logic: ['Di 3D hanya dinding yang terlihat yang bisa dipasangi.', 'Bila bukaan bertumpuk, Shift + klik menampilkan daftar pilihannya.'],
      num: [['Langkah geser', '10 cm (1 sampai 100)']], go: { tab: 'types' }, kw: 'seret drag drop', rel: ['tipe-bukaan'],
    }],
    ['pintu', 'Jenis pintu', 'Pilihan cara buka pintu ruangan.', {
      logic: ['Swing, geser, barn door, double swing, double bifold (lipat), dan single swing dengan engsel atas-bawah.', 'Di 3D, pintu terbuka sendiri saat didekati.', 'Arah buka dipakai Cek Denah untuk mencari daun yang bertabrakan.'],
      go: { tab: 'types', find: 'Pintu' }, kw: 'swing sliding lipat barn bifold', rel: ['pisah-daun', 'gagang', 'warna-daun'],
    }],
    ['garasi', 'Pintu Garasi Indoor', 'Pintu besar dengan rel dan animasi sendiri.', {
      logic: ['Jenis: sectional ke plafon, sectional samping, rolling door, tilt-up, double swing, double bifold, dan geser.', 'Tidak mengubah tinggi ambang atas jendela.', 'Tidak ikut Gagang/Handle Pintu universal.', 'Di lantai yang turun atau landai, kakinya turun ke titik terendah sepanjang pintu. Ambang atasnya tetap, jadi pintunya bertambah tinggi.', 'Elevasinya bisa diisi sendiri: klik pintunya di denah.'],
      calc: ['Tinggi pintu = tinggi tipe + turunnya lantai'],
      note: ['Rolling door tidak bisa memakai Desain panel.'], rab: 'Punya baris sendiri: kusen, daun, dan rel garasi. Pintu yang bertambah tinggi mendapat baris sendiri, juga di Tabel Pintu & Jendela.', go: { tab: 'types' }, kw: 'rolling door sectional tilt up carport landai turun ambang', rel: ['desain-panel', 'landai'],
    }],
    ['jendela', 'Jenis jendela dan elevasi ambang', 'Model jendela serta tinggi pemasangannya.', {
      logic: ['Standar, swing horizontal 1 sampai 6 daun, top-hung, double swing, dan kustom.', 'Ambang atas jendela mengikuti lubang pintu tertinggi, atau 2,15 m bila tidak ada pintu.', 'Elevasi per unit mengalahkan elevasi per tipe, jadi jendela bisa ditumpuk ke atas.'],
      calc: ['Ambang bawah = ambang atas − tinggi lubang, kecuali diisi sendiri'],
      go: { tab: 'types', find: 'Jendela' }, kw: 'ambang sill elevasi tinggi casement', rel: ['jendela-kustom', 'grup-jendela'],
    }],
    ['jendela-kustom', 'Jendela kustom', 'Beberapa kaca dengan ukuran dan cara buka berbeda dalam satu kusen.', {
      how: ['Di *Bukaan & Pagar*, Jendela, tekan Edit lalu pilih model kustom.', 'Klik satu kaca untuk membagi, mengatur ukuran, dan memilih jenis bukaannya.'],
      num: [['Ukuran kaca', 'Minimal 10 cm'], ['Jumlah kaca', 'Paling banyak 24'], ['Tiang antar kaca', '5 cm']],
      note: ['Gambarnya dilihat dari dalam ruangan.'], go: { tab: 'types', find: 'Jendela' }, kw: 'bagi kaca pane mullion mati', rel: ['jendela'],
    }],
    ['grup-jendela', 'Grup jendela', 'Menyatukan beberapa jendela di satu dinding dengan jarak yang tetap.', {
      how: ['Shift + klik beberapa jendela di dinding dan ruangan yang sama. Di HP: *Pilih banyak jendela*.', 'Tekan *Jadikan grup*, lalu isi jaraknya.'],
      logic: ['Jendela pertama menjadi patokan letak.', 'Jarak −5 cm berarti kusennya menyatu. Luas kusen yang menumpuk hanya dikurangi sekali.'],
      num: [['Jarak', '−5 sampai 500 cm']], kw: 'jarak antar jendela gabung minus', rel: ['jendela', 'pilih-banyak'],
    }],
    ['pisah-daun', 'Posisi pisah daun', 'Membuat daun kiri dan kanan tidak sama lebar.', {
      how: ['Edit tipe pintu, garasi, atau pagar berdaun dua.', 'Isi lebar salah satu daun. Daun lainnya menyesuaikan.'],
      logic: ['Berlaku untuk double swing, lipat, dan geser. Pada pintu lipat, yang diatur adalah titik temu kedua pasang daun.'],
      num: [['Lebar tiap daun', 'Minimal 20 cm']], note: ['Kiri dan kanan dilihat dari luar.'], go: { tab: 'types', find: 'Pintu' }, kw: 'lebar daun kiri kanan', rel: ['pintu'],
    }],
    ['warna-daun', 'Warna daun dan kusen', 'Memberi warna berbeda untuk daun dan kusennya.', {
      logic: ['*Warna daun* yang kosong mengikuti *Warna kusen*.', 'Kayu bebas warna. Aluminium hitam atau putih.', 'Tidak ditawarkan bila daunnya memakai foto desain pintu atau Desain panel.'],
      rab: 'Tidak mengubah RAB.', go: { tab: 'types', find: 'Pintu' }, kw: 'cat pintu hex kayu aluminium', rel: ['desain-panel'],
    }],
    ['gagang', 'Gagang/Handle Pintu', 'Memasang lever, knob, pull handle, atau smart door lock di semua pintu sekaligus.', {
      how: ['Buka *Finishing*, *Gagang/Handle Pintu*, lalu nyalakan universalnya.', 'Pilih jenis, warna, dan tinggi pasang.', 'Putus pintu yang ingin berbeda dari daftar atau dari kartu pintunya.'],
      logic: ['Pintu berdaun dua memakai 2 set. Smart door lock hanya 1 set, di daun kanan dilihat dari luar.', 'Pintu geser menonjol di satu muka saja.', 'Pintu garasi tidak ikut.'],
      num: [['Tinggi pasang', '105 cm (40 sampai 180)'], ['Panjang pull handle', '60 cm (20 sampai 240)']],
      rab: 'Jumlah set masuk RAB.', note: ['Tampil di 3D dan Tampak, tidak digambar di denah 2D.'],
      go: { tab: 'finish', fin: 'handle' }, kw: 'handle kunci knob lever pull smart lock', rel: ['universal'],
    }],
    ['desain-panel', 'Desain panel (pagar, pintu, garasi)', 'Merancang isi daun sendiri: bilah kayu, plat, kaca, perforasi, atau kombinasinya.', {
      how: ['Edit tipe pagar, pintu, atau pintu garasi, lalu pilih *Desain panel*.', 'Mulai dari contoh, atau belah bidangnya tegak dan mendatar.', 'Klik satu bagian untuk memilih isian, bahan, dan warnanya.'],
      logic: ['Satu desain berlaku untuk seluruh bukaan, lalu dipotong per daun.', 'Kembali ke Standar tidak menghapus desainnya.'],
      num: [['Ukuran bagian', 'Minimal 10 cm'], ['Jumlah bagian', 'Paling banyak 24']], note: ['Gambarnya dilihat dari luar.', 'Gerbang di garis Luas Tanah belum bisa memakainya.'],
      rab: 'Rangka, isian, dan plat dihitung menurut desainnya.', go: { tab: 'types', find: 'Pagar' }, kw: 'panel bilah wpc kayu plat perforasi custom', rel: ['tali-air', 'rangka-laser'],
    }],
    ['tali-air', 'Tali air dan bevel', 'Alur hias di permukaan plat pagar, garasi, atau pintu.', {
      how: ['Di *Desain panel*, pilih bagian berisi plat atau panel solid, lalu atur *Tali air & bevel*.', 'Pakai pola berulang, atau garis bebas dengan dots.'],
      logic: ['Alur kotak, bevel V, atau bevel datar.', 'Kedalaman bevel dibatasi lebar dan sudutnya supaya bentuknya masuk akal.'],
      rab: 'Dihitung per meter panjang alur.', go: { tab: 'types', find: 'Pintu' }, kw: 'groove nat garis chevron diagonal', rel: ['desain-panel'],
    }],
    ['rangka-laser', 'Bentuk rangka, hollow, dan cutting laser', 'Mengubah garis luar daun, ukuran besi hollow, dan motif plat berlubang.', {
      how: ['Di *Desain panel*, tekan *Atur bentuk rangka (dots)* untuk sisi atas miring, puncak, atau lengkung.', 'Pilih ukuran dan tebal hollow. Beratnya per meter langsung terlihat.', 'Untuk plat bermotif, pilih isian *Cutting laser*.'],
      logic: ['Bentuk yang bersilangan atau terlalu sempit ditolak.', 'Kusen pintu tetap kotak.'],
      num: [['Hollow', '2 × 2 sampai 10 × 10 cm'], ['Tebal plat laser', '1,5 sampai 4 mm'], ['Lubang per bagian', 'Paling banyak 300']],
      rab: 'Menghitung panjang rangka miring, luas plat, dan lembar cutting laser per tebal.', go: { tab: 'types', find: 'Pagar' }, kw: 'laser cutting motif besi frame lengkung', rel: ['desain-panel'],
    }],
    ['pagar', 'Pagar dan gerbang', 'Pagar di dinding ruangan atau berdiri sendiri.', {
      logic: ['Bisa dipasang di sisi Tanpa Dinding, misalnya muka garasi. Kolom, balok, dan sloofnya tetap dihitung.', 'Elevasinya mengikuti kelandaian lantai atau tanah, atau diisi sendiri.', 'Di dalam ruangan yang lantainya turun, tingginya bertambah. Di Area, pagar hanya ikut turun dengan tinggi tetap.', 'Pagar berdiri sendiri punya elevasi ujung awal dan ujung akhir.'],
      go: { tab: 'types', find: 'Pagar' }, kw: 'gate gerbang besi', rel: ['desain-panel', 'dinding-tanah'],
    }],
    ['tabel-kusen', 'Tabel Pintu & Jendela', 'Daftar kusen untuk tukang: kode, ukuran, bahan, arah buka, jumlah, dan letaknya.', {
      how: ['Tekan tombol tabel di tab *Bukaan & Pagar*.', 'Ubah langsung di tabel, per tipe atau per unit. Denah dan RAB ikut.', 'Unduh sebagai Excel, atau cetak lewat Gambar Kerja.'],
      note: ['Kiri dan kanan di tabel dilihat dari dalam ruangan.'], go: { tab: 'types', find: 'Tabel Pintu' }, kw: 'daftar kusen excel schedule', rel: ['tipe-bukaan', 'gambar-kerja'],
    }],
  ]),

  ...list('fasad', [
    ['topian', 'Topian', 'Kanopi beton di atas pintu atau jendela.', {
      logic: ['Hanya untuk bukaan di dinding Luar.', 'Bentuknya bisa diedit dengan dots dan sudutnya diberi radius.', 'Cat sisi atas, bawah, dan tepi bisa berbeda. Topian juga bisa diberi lampu.'],
      num: [['Tebal', '8 cm'], ['Lebih ke samping', '15 cm']], rab: 'Beton, besi, dan bekistingnya dihitung.', go: { tab: 'types' }, kw: 'kanopi beton overstek', rel: ['kantilever'],
    }],
    ['kantilever', 'Kantilever jendela', 'Bingkai beton yang menonjol di sekeliling jendela.', {
      logic: ['Empat sisinya bisa dinyalakan sendiri-sendiri, jadi bisa berbentuk C, O, atau tidak simetris.', 'Lebar keluarnya bisa berbeda di tiap sudut.', 'Balok ambang dan kolom praktisnya ditambahkan otomatis.'],
      num: [['Tebal', '8 cm'], ['Keluar', '40 cm (5 sampai 200)'], ['Jarak dari kusen', '0 sampai 150 cm']], note: ['Kiri dan kanan dilihat dari luar.'],
      go: { tab: 'types', find: 'Kantilever' }, kw: 'cantilever box beton bingkai', rel: ['topian'],
    }],
    ['kaca-sudut', 'Kaca Sudut', 'Jendela kaca mati yang menerus di sudut rumah.', {
      logic: ['Kolom di sudut itu otomatis digeser ke tepi kaca.'], num: [['Ukuran bawaan', 'Sisi 0,6 dan 1,0 m, tinggi 1,5 m'], ['Sisi terkecil', '0,2 m']],
      note: ['Belum ada di lembar detail kusen pada gambar kerja.'], go: { tab: 'types', find: 'Kaca Sudut' }, kw: 'corner glass pojok', rel: ['kolom'],
    }],
    ['roster', 'Roster', 'Bidang lubang angin dari keping bermotif.', {
      logic: ['Jumlah keping dihitung dari ukuran bidang dan ukuran kepingnya.', 'Bisa di dinding ruangan, Dinding Tambahan, atau berdiri sendiri.'],
      num: [['Keping', '20 × 20 × 10 cm'], ['Cadangan pecah', '5%']], go: { tab: 'types', find: 'Roster' }, kw: 'ventilasi breeze block lubang angin',
    }],
    ['arch', 'Ornamen Arch', 'List lengkung dan bidang berwarna di muka dinding.', {
      logic: ['Bentuk setengah lingkaran, lengkung rendah, atau bebas dengan dots.', 'Di atas topian atau kantilever, kakinya duduk di pelat dan ikut bergeser.', 'Tidak boleh menabrak bukaan, roster, atau topian.'],
      num: [['Lebar', '1,5 m (0,3 sampai 8)'], ['Lebar list', '10 cm (3 sampai 40)'], ['Tonjolan', '3 cm (1 sampai 30)']], rab: 'List per meter dan cat bidang per m². Bidangnya dikurangi dari cat dinding.',
      go: { tab: 'types', find: 'Arch' }, kw: 'lengkung profil hias',
    }],
    ['lisplang', 'Lisplang Beton', 'Bibir beton di tepi luar dak dan balok.', {
      how: ['Pilih *Edit Struktur*, *Lisplang Beton*, lalu klik tepi dak. Bisa untuk semua tepi satu lantai.'],
      logic: ['Lisplang yang maju dari dak disambung pelat setebal dak, dan pelat itu ikut dihitung.', 'Tiap sisi bisa berbeda dari pengaturan lantainya.'],
      num: [['Tebal', '8 cm (5 sampai 40)'], ['Tinggi', '30 cm (10 sampai 200)'], ['Keluar', '0 sampai 150 cm']], go: STRUCT, kw: 'listplank fascia bibir', rel: ['dak'],
    }],
    ['tampak', 'Mode Tampak dan Potongan', 'Melihat dan mengedit rumah dari samping.', {
      how: ['Pilih Tampak di sebelah 2D dan 3D, lalu pilih arah atau potongan.', 'Geser bukaan, topian, lisplang, atau garis elevasi langsung di gambarnya.'],
      logic: ['Saat ukuran bukaan diubah, pilih untuk yang itu saja (tipe baru dibuat) atau semua yang bertipe sama.', 'Garis potong digeser di denah kecil.'],
      go: { do: 'elev' }, kw: 'elevation section potongan fasad depan', rel: ['gambar-kerja'],
    }],
  ]),

  ...list('struktur', [
    ['struktur-otomatis', 'Bagaimana struktur dibuat otomatis', 'Kolom, sloof, balok, ring, dan dak disusun dari dinding yang Anda gambar.', {
      logic: ['Kolom induk di pojok dan pertemuan dinding.', 'Cakar ayam di bawah kolom induk lantai terbawah, sloof di bawah dindingnya.', 'Balok induk di lantai atas. Ring balok di lantai teratas atau tepat di bawah Rooftop.', 'Yang Anda hapus diingat sebagai dihapus, jadi tidak muncul lagi saat denah dihitung ulang dan bisa dikembalikan.', 'Segmen dikenali dari letaknya. Bila dindingnya dipindah, segmen itu dianggap baru.'],
      note: ['Ukuran bawaan adalah kebiasaan umum rumah tinggal, bukan hasil hitungan struktur.'],
      go: { tab: 'struct' }, kw: 'auto generate kolom balok', rel: ['ukuran-struktur', 'otomatis'],
    }],
    ['ukuran-struktur', 'Ukuran struktur', 'Ukuran beton untuk seluruh proyek, yang bisa diubah per titik.', {
      num: [['Kolom utama K1', '20 × 20 cm'], ['Kolom praktis KP', '13 × 13 cm'], ['Balok induk', '15 × 30 cm'], ['Balok anak', '12 × 20 cm'], ['Sloof', '15 × 20 cm'], ['Dak', 'Tebal 12 cm'], ['Cakar ayam', '80 × 80 × 20 cm, dalam 1 m'], ['Jarak kolom terjauh', '3 m']],
      logic: ['Satu kolom atau balok bisa punya ukuran sendiri, lalu dikembalikan ke ukuran proyek.', 'Ukuran bisa diambil dari atau disimpan ke Master Ukuran Struktur.'],
      go: { tab: 'struct' }, kw: 'dimensi beton k1 kp master', rel: ['struktur-otomatis'],
    }],
    ['kolom', 'Kolom induk dan kolom praktis', 'Menambah, menghapus, menggeser, atau memutar kolom.', {
      how: ['Nyalakan filter Kolom di *Mode & Layer*, lalu klik kolomnya.', 'Untuk menambah, pakai *Edit Struktur*, Kolom.'],
      logic: ['Kolom praktis otomatis di tengah dinding panjang bawaannya mati. Nyalakan di tab *Struktur*.', 'Kolom di dinding parapet setinggi parapetnya. Yang otomatis bisa digeser atau dihapus seperti kolom lain.'],
      calc: ['Tinggi kolom = dinding + balok atau ring + dak + tambahan beda peil + parapet', 'Beton kolom = panjang × lebar × tinggi × jumlah'],
      num: [['Langkah geser', '1 sampai 100 cm']], go: { bar: 'bar-mode', el: 'show-KOLOM' }, kw: 'k1 kp tiang column', rel: ['kolom-area', 'cakar-ayam'],
    }],
    ['kolom-area', 'Kolom di balkon dan Area', 'Kolom penyangga carport, teras, atau balkon.', {
      logic: ['Muncul di tiap sudut bila kolom dicentang di struktur Area itu.', 'Bisa dihapus satu per satu, atau semua kolom di Area itu.'], rab: 'Beton dan besinya ikut berubah.',
      go: { tab: 'rooms', area: 'area' }, kw: 'tiang carport teras', rel: ['area'],
    }],
    ['cakar-ayam', 'Cakar ayam dan kolom tanam', 'Pondasi telapak di bawah kolom induk.', {
      calc: ['Beton cakar ayam = jumlah × sisi² × tebal', 'Galian = jumlah × (sisi + 0,4)² × kedalaman', 'Contoh 10 titik 80 cm, tebal 20 cm: 10 × 0,8² × 0,2 = 1,28 m³ beton'],
      logic: ['Posisinya terhadap kolom punya 9 pilihan, berguna di batas tanah.', 'Kolom tanam dihitung dari atas cakar ayam sampai bawah sloof.'],
      go: STRUCT, kw: 'footplat telapak pondasi', rel: ['kolom', 'sloof'],
    }],
    ['sloof', 'Sloof', 'Balok beton di bawah dinding lantai terbawah.', {
      how: ['Pakai *Edit Struktur*, Sloof untuk menambah atau menghapus ruasnya.'], calc: ['Panjang sloof = panjang as dinding lantai terbawah'],
      logic: ['Di 3D, lantai jadi di sisi tanpa dinding dan di ambang pintu luar menutup sloof sampai sisi luarnya. Ukuran ruangan dan volume RAB tidak berubah.', 'Sloof di perbatasan ruangan rendah bisa ikut turun.'], go: STRUCT, kw: 'tie beam balok bawah', rel: ['penahan'],
    }],
    ['balok', 'Balok lantai induk dan anak', 'Balok penopang dak lantai atas.', {
      how: ['Nyalakan filter Balok Struktur Lantai atau Balok Induk & Anak, lalu klik baloknya. Keduanya bisa menambah, mengubah, menggeser, dan menghapus balok.', 'Di kartu balok, pilih Balok Induk, Balok Anak, atau Ring Balok untuk mengganti jenisnya. Letak balok tidak berubah.', 'Untuk menambah: *Edit Struktur*, lalu klik dua titik.', 'Filter Balok Induk & Anak memberi warna, kode tipe, dan ukuran tiap balok di semua lantai dan Rooftop.'],
      logic: ['Balok Induk & Anak ikut menyala bersama Balok Struktur Lantai. Di lantai terbawah, yang tampil adalah balok di atasnya.', 'Tabel ukuran dan panjang tiap tipe ada di halaman Ruangan & Ukuran, tab Struktur, Informasi Struktur, Denah Struktur 2D. Balok berwarna milik lantai itu, balok abu-abu menopang dak lantai itu, dan balok penopang Rooftop ada di tab Rooftop.', 'Ujung balok bisa menumpu kolom lantai ini, kolom lantai bawah, atau bebas.', 'Balok di atas satu ruangan bisa dimatikan seluruhnya atau per sisi.', 'Bila beberapa balok bertumpuk, muncul daftar pilihan.'],
      calc: ['Tinggi balok yang disarankan minimal bentang ÷ 16', 'Contoh: bentang 4 m memerlukan balok setinggi 25 cm atau lebih'],
      keys: [[['Shift', 'Klik'], 'Kunci arah per 45°']], go: STRUCT, kw: 'beam bentang dak', rel: ['cek-denah', 'dak'],
    }],
    ['ring', 'Ring Balok Atap', 'Balok pengikat di puncak dinding.', {
      logic: ['Dipakai di lantai teratas atau tepat di bawah Rooftop. Lantai lain memakai balok induk.', 'Ukurannya terpisah dari balok induk.'], go: STRUCT, kw: 'ringbalk', rel: ['balok', 'atap'],
    }],
    ['balok-gantung', 'Balok gantung dan balok di dinding', 'Balok kecil di atas pintu dan jendela, atau balok manual di dinding.', {
      logic: ['Dibuat otomatis di atas bukaan dan bertumpu 15 cm di tiap sisi.', 'Diedit lewat pintu atau jendelanya. Lebarnya mengikuti tebal bahan dinding.', 'Balok manual minimal satu ujungnya harus di dinding. Balok yang melayang tidak dibentuk dan diberi peringatan.'],
      num: [['Tinggi', '15 cm']], go: { bar: 'bar-mode', el: 'show-GANTUNG' }, kw: 'lintel latei ambang', rel: ['bukaan-polos'],
    }],
    ['dak', 'Dak lantai dan void', 'Pelat beton lantai atas beserta lubangnya.', {
      how: ['Buka Edit Ruangan, *Ruangan Dak Lantai*, lalu atur bentuk dak dan voidnya dengan dots.'],
      calc: ['Luas dak = luas lantai atas + bagian menonjol − void − lubang tangga'],
      logic: ['Tepi void ditutup balok bila ada balok di situ. Bila tidak ada, ditutup gypsum. Penutup ini hanya tampilan 3D.'],
      num: [['Tebal', '12 cm']], go: ROOMS, kw: 'slab pelat lantai lubang', rel: ['balok', 'tangga'],
    }],
    ['plint', 'Plint', 'List kaki dinding di dalam ruangan.', {
      calc: ['Panjang plint = muka dalam dinding − lebar pintu, ditambah parapet dan tangga'], logic: ['Kamar mandi tidak diberi plint.', 'Ruasnya bisa ditambah, dihapus, dan dipulihkan dari *Edit Struktur*.'],
      go: { bar: 'bar-mode', el: 'show-PLINT' }, kw: 'skirting kaki dinding',
    }],
  ]),

  ...list('besi', [
    ['besi', 'Besi Tulangan', 'Tulangan utama, begel, dan stek untuk semua beton, lengkap dengan beratnya.', {
      how: ['Buka tab *Struktur*, *Besi Tulangan* untuk mengubah diameter, jumlah, dan jarak.', 'Nyalakan filter Besi Tulangan untuk melihatnya di 2D dan 3D.', 'Klik satu kolom, sloof, atau balok untuk melihat rinciannya.'],
      num: [['Kolom utama K1', '8 Ø12, begel Ø8 jarak 15 cm'], ['Kolom praktis KP', '4 Ø8, begel Ø6 jarak 15 cm'], ['Sloof', '4 Ø12, begel Ø8 jarak 15 cm'], ['Balok induk', '6 Ø12, begel Ø8 jarak 15 cm'], ['Ring dan balok anak', '4 Ø10, begel Ø8 jarak 15 cm'], ['Balok gantung', '4 Ø8, begel Ø6 jarak 15 cm'], ['Cakar ayam', '2 lapis Ø12 jarak 15 cm'], ['Dak', '2 lapis Ø10 jarak 15 cm']],
      logic: ['Jumlah batang tidak bisa di bawah batas minimal: kolom induk 8, balok induk 6, lainnya 4.', 'Letak tiap batang bisa diseret.'],
      note: ['Angka bawaan bukan pengganti hitungan ahli struktur.'], rab: 'Berat besi (kg) masuk RAB per jenis struktur.',
      go: { tab: 'struct', find: 'Besi Tulangan' }, kw: 'pembesian rebar tulangan', rel: ['hitung-besi', 'begel'],
    }],
    ['hitung-besi', 'Rumus berat besi dan begel', 'Cara sistem menghitung kilogram dan jumlah batang.', {
      calc: ['Berat (kg/m) = d² ÷ 162, dengan d dalam mm', 'Contoh Ø12: 12² ÷ 162 = 0,889 kg/m, atau 10,67 kg per batang 12 m', 'Panjang 1 batang balok = jarak bersih antar balok penumpu + masuk ke tiap balok penumpu (lebarnya − selimut) + hak di kedua ujung', 'Contoh jarak bersih 4 m, balok penumpu 15 cm, selimut 2,5 cm, hak 5 cm: 400 + 12,5 + 12,5 + 5 + 5 = 435 cm', 'Sambungan lewatan = 40 × diameter', 'Jumlah begel = panjang ruas ÷ jarak, dibulatkan ke atas', 'Panjang begel = 2 × ((lebar − 2 × selimut) + (tinggi − 2 × selimut)) + 2 × hak begel'],
      num: [['Panjang batang', '12 m'], ['Hak bawaan', '5 cm'], ['Selimut beton', '2,5 cm'], ['Selimut KP dan balok gantung', '1 cm'], ['Penjangkaran', '30 cm'], ['Stek', '50 cm']],
      logic: ['Begel dihitung per ruas antar kolom, bukan dari panjang total.', 'Besi balok masuk sampai sisi luar balok yang menumpunya. Ujung tanpa balok penumpu berhenti di ujung baloknya.', 'Panjang hak dipilih di *Besi Tulangan*, *Hak (kait) besi*: 5 cm, isi sendiri, atau rumus SNI 2847:2019 menurut diameter besi.'], kw: 'kg berat sengkang 162 lonjor hak kait hook panjang batang', rel: ['besi'],
    }],
    ['begel', 'Ukuran Begel Universal', 'Menyamakan diameter besi begel di semua kolom dan balok.', {
      logic: ['Jarak begel tetap bisa berbeda per titik.', 'Tiap jenis atau tiap titik bisa diputus lalu disambungkan lagi.', 'Pelat tidak ikut: cakar ayam, dak, dan tangga.', 'Pengaturan per titik hilang bila dindingnya digeser.'],
      go: { tab: 'struct', find: 'Besi Tulangan' }, kw: 'sengkang diameter', rel: ['universal', 'besi'],
    }],
    ['stek-kolom', 'Besi kolom lantai atas', 'Dua cara menyambung kolom antar lantai.', {
      logic: ['*Ditanam di balok induk*: kolom atas mulai dari balok, tanpa stek.', '*Dipasang di atas dak* (bawaan): kolom bawah menembus dak dengan stek 50 sampai 100 cm.', 'Kolom teratas menerus setinggi parapet. Tanpa parapet, ujungnya ditekuk ke balok.'],
      go: { tab: 'struct', find: 'Besi Tulangan' }, kw: 'stek anchorage sambungan', rel: ['besi'],
    }],
    ['semen', 'Mutu beton dan sak semen', 'Kebutuhan semen untuk seluruh cor struktur.', {
      logic: ['Koefisien mengikuti SNI 7394:2008.', 'Dak bisa memakai mutu sendiri lewat *Mutu beton dak*.', 'Mutu di bawah K-200 diberi peringatan, karena di bawah mutu minimal beton struktur.', 'Belum termasuk cadangan.'], num: [['Mutu bawaan', 'K-225, 371 kg semen per m³'], ['Pilihan mutu', 'K-100 sampai K-300'], ['Isi sak', '50 atau 40 kg']],
      calc: ['Sak = volume beton × kg semen per m³ ÷ isi sak, dibulatkan ke atas', 'Contoh 10 m³ K-225: 10 × 371 ÷ 50 = 75 sak'], go: { tab: 'struct' }, kw: 'cor beton k100 k125 k150 k175 k225 zak dak', rel: ['ukuran-struktur'],
    }],
  ]),

  ...list('tangga', [
    ['tangga', 'Tangga', 'Membuat tangga lurus, L, U, putar, atau trap pendek.', {
      how: ['Buka tab *Tangga* dan pilih bentuknya, atau pakai tangga otomatis dan pilih void tujuannya.', 'Susun urutan anak tangga dan bordes dengan menyeretnya.', 'Bila arah naiknya terbalik, tekan *Balik arah naik*.'],
      logic: ['Jumlah anak tangga dihitung dari tinggi lantai.', 'Lubang tangga mengurangi luas dak.', 'Tangga yang disalin sebagai tampilan tidak masuk RAB.', 'Bagian bawahnya: plat miring, zig-zag, balok tengah, balok samping, atau kantilever.'],
      go: { tab: 'stairs' }, kw: 'bordes winder putar L U stair', rel: ['kenyamanan-tangga', 'bawah-tangga', 'trap'],
    }],
    ['kenyamanan-tangga', 'Rumus tangga yang nyaman', 'Hubungan tinggi dan lebar anak tangga.', {
      calc: ['Jumlah tanjakan = tinggi ÷ 17,5 cm, dibulatkan', 'Lebar pijakan (G) = 63 cm − 2 × tinggi tanjakan (R)', 'Nyaman bila 2R + G = 60 sampai 65 cm', 'Contoh tinggi 3,42 m: 20 tanjakan, R = 17,1 cm, G = 28,8 cm'],
      num: [['Tinggi tanjakan nyaman', '15 sampai 19 cm'], ['Lebar pijakan', '22 sampai 32 cm']], go: { tab: 'stairs' }, kw: 'optrede antrede riser tread', rel: ['tangga'],
    }],
    ['trap', 'Trap tangga', 'Undakan pendek 1 sampai 3 anak tangga, misalnya di teras.', {
      how: ['Buka trapnya di tab *Tangga*, lalu isi elevasi kakinya.', 'Matikan *Menempel ke Ruangan* supaya trap berdiri bebas.'],
      logic: ['Menonjol atau terbenam ke lantai, berisi beton atau bata.', 'Selama menempel, kakinya mengikuti lantai ruangan atau Area di bawahnya, termasuk peil dan kelandaiannya.', 'Trap bebas dihitung dari ±0,00 lantainya, dan tidak ikut bila ruangan pindah.'], num: [['Tinggi', '20 sampai 50 cm'], ['Anak tangga', 'Paling banyak 3'], ['Tinggi satu anak', 'Paling tinggi 20 cm']],
      rab: 'Isi dan keramiknya dihitung.', go: { tab: 'stairs' }, kw: 'undakan step teras elevasi bebas lepas', rel: ['tangga'],
    }],
    ['railing-tangga', 'Railing tangga', 'Tiang dan pegangan di sepanjang tangga.', {
      how: ['Pilih tangganya, lalu taruh tiang di kanvas. Pegangan tersambung sendiri.'], num: [['Tinggi pegangan', '0,9 m']], go: { tab: 'stairs' }, kw: 'handrail tiang pegangan', rel: ['railing'],
    }],
    ['bawah-tangga', 'Ruang bawah tangga', 'Ruangan kecil di bawah badan tangga, misalnya gudang atau kamar mandi.', {
      logic: ['Dinding dan kolom dipotong mengikuti kemiringan tangga.', 'Lampunya menempel di bawah tangga dan kabelnya lewat dinding penuh.'], go: { tab: 'stairs' }, kw: 'gudang kolong', rel: ['kabel'],
    }],
    ['mezzanine', 'Mezzanine dan split level', 'Setengah lantai di dalam ruangan dengan tangga pendek.', {
      logic: ['Mezzanine: pelat, balok, dan kolom beton. Ruang di bawahnya tetap terpakai.', 'Split level: urugan dan rabat, atau pelat beton.', 'Peringatan muncul bila tinggi di bawahnya kurang dari 2,1 m.'],
      num: [['Elevasi mezzanine', '2,5 m (1,2 sampai 4,5)'], ['Elevasi split level', '0,9 m (0,2 sampai 1,6)']], rab: 'Punya bagian pekerjaan sendiri.', go: { tab: 'stairs', find: 'Mezzanine' }, kw: 'setengah lantai antara loft',
    }],
    ['atap', 'Bentuk atap dan rooftop', 'Atap perisai, pelana, satu sisi, gabungan, atau datar.', {
      how: ['Buka lantai Rooftop dan klik ruangan atapnya.', 'Pilih bentuk, kemiringan, letak nok, dan overstek.'],
      logic: ['Garis nok, jurai, dan talang dalam dibuat otomatis dan bisa diubah menjadi garis manual.', 'Bisa lebih dari satu rooftop dalam satu rumah.', 'Atap tanpa dak dipilih di *Kelola Lantai* untuk rumah yang atapnya langsung di atas dinding.'],
      num: [['Kemiringan', '0 sampai 60°'], ['Letak nok', '10 sampai 90%']], note: ['Atap otomatis selalu kotak. Bentuk L atau U perlu garis atap manual.'],
      kw: 'roof pelana perisai limas nok overstek', rel: ['genteng', 'rangka-atap', 'kuda-kuda'],
    }],
    ['genteng', 'Material atap dan genteng', 'Memilih penutup atap, termasuk genteng keramik Kanmuri, KIA, dan M-Class.', {
      how: ['Edit ruangan atap, buka *Material atap*, lalu pilih kartunya.', 'Ganti bentuk, warna, dan permukaan glasir atau doff bila perlu.'],
      logic: ['Satu material untuk semua, atau berbeda per bidang.', 'Memilih genteng menambah spesifikasinya ke Master Spesifikasi Material bila belum ada. Isi per m² dan jarak reng ikut data gentengnya.', 'Keping timbul hanya terlihat di 3D Realistis.'],
      num: [['Kemiringan minimal genteng keramik', '30° (M-Class 25°)'], ['Cadangan', '5%']], note: ['Angka katalog genteng tetap perlu dicek estimator.'], kw: 'espanica milenio spandek metal penutup', rel: ['atap'],
    }],
    ['rangka-atap', 'Rangka baja ringan dan talang', 'Kuda-kuda, reng, jurai, sekrup, dan talang dihitung dari bentuk atap.', {
      num: [['Jarak kuda-kuda genteng berat', '1,0 m'], ['Jarak kuda-kuda penutup ringan', '1,2 m'], ['Sekrup', '20 per m² (perkiraan)'], ['Dynabolt', '4 per kuda-kuda (perkiraan)'], ['Batang baja', '6 m'], ['Talang', '4 m per batang']],
      logic: ['Panjang nok dan jurai memakai panjang miringnya.', 'Talang dan ampig otomatis dan bisa dimatikan.'], calc: ['Luas atap miring = luas datar ÷ cos kemiringan', 'Contoh 100 m² pada 30°: 100 ÷ 0,866 = 115,5 m²'],
      rab: 'Rangka satu baris per m². Jumlah batang ada di Kebutuhan Material.', kw: 'truss reng jurai ampig', rel: ['atap'],
    }],
    ['kuda-kuda', 'Void kuda-kuda dan manhole', 'Ruang di bawah atap dan lubang akses ke atasnya.', {
      logic: ['Dinding kuda-kuda punya ring balok dan kolom praktis yang ikut dihitung.', 'Void kuda-kuda tidak menghilangkan plafon ruangan di bawahnya.', 'Manhole punya 4 jenis tutup, parapet, dan tangga monyet.'], kw: 'gewel lubang akses', rel: ['atap'],
    }],
  ]),

  ...list('finishing', [
    ['cat', 'Pengecatan', 'Warna cat dalam dan luar, untuk seluruh rumah atau per sisi.', {
      how: ['Buka *Finishing*, *Pengecatan* dan pilih warna luar serta dalam.', 'Untuk satu ruangan atau satu sisi, buka Edit Ruangan, *Warna Cat*.'],
      logic: ['Tiap sisi bisa diputus dari warna universal, lalu disambungkan lagi.', 'Balok dan dak yang tampak mengikuti cat dinding, kecuali diatur sendiri.', 'Area ikut cat luar.', 'Dinding ampig bisa dicat 0, 1, atau 2 muka.'],
      num: [['Cat alkali', '1 lapis'], ['Cat dinding', '3 lapis'], ['Cat plafon', '3 lapis'], ['Paling banyak', '5 lapis']],
      rab: 'Urutannya: plester, aci, pengamplasan, cat alkali, lalu cat. Warna tidak mengubah volume.', go: { tab: 'finish', fin: 'paint' }, kw: 'warna hex alkali amplas lapis', rel: ['universal', 'hitung-dinding'],
    }],
    ['keramik', 'Keramik lantai', 'Bahan dan ukuran keramik untuk seluruh rumah, per ruangan, atau per Area.', {
      how: ['Buka Edit Ruangan, bagian Lantai & Plafon, lalu pilih keramiknya.', 'Untuk ukuran atau bahan lain, pilih Custom.', 'Tekan *Pakai untuk semua ruangan yang belum diatur* untuk menjadikannya keramik rumah.'],
      logic: ['Ruangan mengikuti keramik rumah sampai diatur sendiri.', 'Area tidak ikut keramik rumah. Tanpa pilihan sendiri, Area dihitung tanpa keramik.', 'Bahan: keramik, granit, marmer, teraso, tegel, batu alam, vinyl, dan parket.', 'Jumlah keping dihitung dari susunannya di lantai, termasuk potongan, lalu ditambah cadangan.', 'Di 3D digambar dengan nat 5 mm.'],
      num: [['Ukuran', '30, 40, 60, 80, 100 cm, 60 × 120, atau Custom'], ['Ukuran Custom', '5 sampai 300 cm per sisi'], ['Bila belum dipilih', '60 × 60 cm, isi 4'], ['Cadangan pecah', '3%']], note: ['Isi per dus adalah perkiraan. Cek kemasan aslinya.'], rab: 'Satu baris per jenis dan ukuran, lengkap dengan keping dan dus.',
      go: ROOMS, kw: 'granit lantai tile ubin dus marmer teraso tegel vinyl parket', rel: ['desain-lantai', 'luas'],
    }],
    ['desain-lantai', 'Input Design lantai', 'Memakai gambar keramik asli di lantai 3D.', {
      how: ['Di Edit Ruangan, bagian Lantai & Plafon, tekan *Input Design*.', 'Pilih gambar JPG atau PNG satu keping, lalu isi nama, tipe, dan ukurannya.', 'Tekan *Simpan desain*. Desainnya langsung dipakai di ruangan itu dan bisa dipilih di ruangan lain.'],
      logic: ['Satu gambar sama dengan satu keping. Bila perbandingan sisinya berbeda, gambar dipotong di tengah.', 'Warna mengikuti gambar.', 'Mengubah ukuran di Master Data berlaku untuk pemakaian berikutnya. Ruangan yang sudah memakainya tetap.'],
      note: ['Semua desain tersimpan di Settings, Master Data, Desain Keramik.'], go: ROOMS, kw: 'gambar foto motif tekstur jpg png upload keramik marmer', rel: ['keramik'],
    }],
    ['keramik-universal', 'Keramik universal: lantai, dinding, dan motif', 'Satu motif untuk semua ruangan, dengan ruangan yang bisa diputus sendiri.', {
      how: ['Buka tab Finishing, lalu *Keramik*. Isian yang sama ada di halaman Ruangan & Ukuran, tab Finishing.', 'Nyalakan *Keramik lantai universal* atau *Keramik dinding universal*, lalu pilih motifnya.', 'Tekan *Upload motif* untuk memakai gambar JPG atau PNG sendiri.', 'Tekan ikon rantai di satu ruangan untuk memutus atau menyambungkannya lagi.'],
      logic: ['Keramik dinding universal berlaku untuk semua kamar mandi. Ruangan lain, misalnya dapur, ditambahkan dari daftar di bawahnya.', 'Motif bawaan hanya mengubah tampilan. Bahan, ukuran, dan isi dus tidak berubah.', 'Permukaan Glossy, Satin, dan Matt mengatur kuat pantulan cahaya di Realistis dan Super Realistis.', 'Permukaan Timbul membaca bagian gelap gambar sebagai cekungan, jadi gambar yang diupload ikut berbayang.', 'Keramik dinding digambar di 3D sesudah diatur.'],
      calc: ['Luas keramik dinding = keliling dinding × tinggi pasang'], num: [['Bila belum diatur', '25 × 40 cm, tinggi 1,8 m'], ['Tinggi pasang', '0,1 sampai 6 m'], ['Cadangan pecah', '3%']],
      note: ['Pintu dan jendela tidak mengurangi luas keramik dinding.'], rab: 'Satu baris per bahan dan ukuran, terpisah untuk lantai dan dinding, lengkap dengan keping dan dus.',
      go: { tab: 'finish', fin: 'tile' }, kw: 'motif marmer teraso kayu glossy matt satin timbul relief kamar mandi dapur backsplash upload', rel: ['keramik', 'desain-lantai', 'universal'],
    }],
    ['plafon', 'Plafon dan Ceiling Clearance', 'Jarak plafon dari bawah balok induk.', {
      logic: ['Clearance 0 berarti tepat di bawah balok induk.', 'Universalnya berlaku untuk semua ruangan dalam. Area dan Rooftop tidak ikut.', 'Ruangan terbuka tanpa dak di atasnya tidak digambar plafonnya.', 'Pipa air kotor, air hujan, dan kabel mendatar selalu berada di ruang ini, di atas plafon.', 'Bila sisi bawah pipa keluar dari plafon, atau pipanya lewat di ruangan tanpa plafon, muncul peringatan berisi Ceiling Clearance minimalnya. Peringatannya ada di tab Pemipaan, di isian plafon ruangan itu, dan di Cek Denah.', 'Tombol di peringatan mengisi angkanya. Ruangan yang ikut Universal menjadi diatur sendiri.'],
      note: ['Peringatan muncul bila tinggi bersih kurang dari 2,4 m.'], go: { tab: 'finish', fin: 'ceiling' }, kw: 'ceiling gypsum tinggi', rel: ['plafon-tingkat', 'universal'],
    }],
    ['plafon-tingkat', 'Plafon bertingkat', 'Drop ceiling dengan satu atau dua tingkat tambahan.', {
      logic: ['Bentuk: bingkai keliling, pulau tengah, satu sisi, atau bebas dengan dots.', 'Tiap tingkat bisa punya warna sendiri dan LED di tepinya.'], num: [['Tingkat tambahan', 'Paling banyak 2'], ['Turun', '10 cm'], ['Lebar bingkai', '50 cm']],
      rab: 'Menambah sisi tegak, list tepi, dan catnya.', go: { tab: 'finish', fin: 'ceiling' }, kw: 'drop ceiling up level', rel: ['plafon', 'led'],
    }],
    ['kisi-rak', 'Panel Kisi & Rak', 'Kisi kayu dan rak dinding di sisi ruangan, bisa berlampu LED.', {
      how: ['Buka Edit Ruangan, *Panel Kisi & Rak*, lalu pilih sisinya.', 'Seret letaknya di denah bila perlu.'], logic: ['Terputus sendiri di pintu dan jendela.', 'Rak yang berada di depan kisi maju sendiri.', 'LED-nya bisa disambung ke saklar dan ikut Lighting universal.'],
      num: [['Lebar kisi', '3 cm (1 sampai 30)'], ['Sela kisi', '2 cm (0 sampai 50)'], ['Tebal panel', '4 cm (1,5 sampai 20)'], ['Rak', '3 papan, dalam 25 cm']], rab: 'Panel per m² dan rak per meter papan.', go: ROOMS, kw: 'wall panel slat kayu ambalan shelf', rel: ['led'],
    }],
    ['ornamen-dinding', 'Ornamen Dinding', 'List hias di muka dinding ruangan.', { how: ['Buka Edit Ruangan, tab *Ornamen Dinding*.'], go: ROOMS, kw: 'moulding wainscoting list', rel: ['arch'] }],
    ['waterproofing', 'Waterproofing', 'Pelapis anti bocor untuk dinding luar, kamar mandi, balkon, dan dak.', {
      calc: ['2 komponen = luas lantai + keliling × naik dinding', 'Contoh kamar mandi 1,5 × 2 m, naik 50 cm: 3 + 7 × 0,5 = 6,5 m²', 'Cat waterproofing = muka luar yang bukan fasad − bukaan + parapet'],
      num: [['Naik dinding', '50 cm (sampai 100)'], ['Dinding kamar mandi', '50, 120, 180 cm, atau sampai atas']], logic: ['Muka luar yang sudah memakai cat waterproofing tidak dihitung lagi di cat dinding, kecuali Anda memilih keduanya.', 'Tiap ruangan mengikuti proyek kecuali diatur sendiri.'],
      go: { tab: 'finish', fin: 'paint' }, kw: 'bocor sika anti air', rel: ['kamar-mandi', 'cat'],
    }],
    ['kamar-mandi', 'Kamar mandi: shower, niche, dan kemiringan', 'Shower screen kaca, ceruk dinding, dan lantai miring ke floor drain.', {
      num: [['Shower screen', 'Tinggi 2 m, kaca 8 mm'], ['Pintu shower', 'Minimal 45 cm'], ['Dalam niche', '8 cm'], ['Kemiringan lantai', '1%']], logic: ['Shower screen dan niche bisa digeser dan ditarik di denah, 3D, dan Potongan.'],
      go: { tab: 'types', find: 'Shower' }, kw: 'toilet wc ceruk floor drain', rel: ['waterproofing', 'pipa-otomatis'],
    }],
    ['furniture', 'Furniture', 'Perabot dan sanitasi di 2D dan 3D.', {
      how: ['Buka *Finishing*, *Furniture*, lalu seret bendanya ke denah atau langsung ke 3D.', 'Di 3D, seret bendanya untuk memindahkan, atau klik lalu *Edit Furniture*. Di HP tahan dulu, lalu geser; lepas tanpa menggeser untuk memunculkan tombolnya.', 'Klik bendanya di 2D atau 3D untuk memutar: tekan 90° untuk seperempat putaran, atau seret pegangan putarnya ke sudut lain.'], logic: ['Geseran melompat per 5 cm. Tahan Shift untuk per 1 cm di 3D.', 'Putaran berjalan per 1° dan menempel ke kelipatan 15°. Tahan Shift supaya selalu kelipatan 15°.', 'Kran, shower, kran WC, dan water heater menempel ke dinding, punya elevasi, dan tersambung ke pipa otomatis.', 'Simbolnya bisa diganti lewat Master Finishing.'],
      rab: 'Tidak masuk RAB, kecuali meja beton, dindingnya, dan tower air. Alat sanitasi ikut dihitung bila jaringan pipanya ada.', go: { tab: 'finish', fin: 'furn' }, kw: 'mebel kasur sofa meja kompor sink putar rotate', rel: ['meja-beton'],
    }],
    ['meja-beton', 'Beton non-Struktur (meja beton)', 'Meja dapur atau meja kerja dari beton beserta dinding penyangganya.', { rab: 'Masuk RAB di bagian railing, parapet, kaca, dan meja beton.', go: { tab: 'finish', fin: 'beton' }, kw: 'meja dapur kitchen', rel: ['furniture'] }],
  ]),

  ...list('listrik', [
    ['lampu', 'Lampu', 'Downlight, pendant, chandelier, lampu sorot, dan TL per ruangan.', {
      how: ['Buka *Finishing*, *Lighting*, lalu seret kartu lampunya ke ruangan mana pun di denah 2D atau 3D. Edit Ruangan tidak perlu dibuka.', 'Untuk banyak ruangan sekaligus, klik kartunya, lalu klik ruangannya satu per satu. Tekan *Selesai* atau Esc untuk berhenti.', 'Bisa juga lewat Edit Ruangan, *Kelistrikan*, lalu tambah kelompok lampu.', 'Isi jumlah, jarak, dan margin. Geser atau putar tata letaknya di denah.'],
      logic: ['Lampu yang diseret menempel ke tengah ruangan dan sejajar lampu lain. Jenis yang sama di satu ruangan masuk ke kelompok yang sudah ada, jadi watt, warna, dan saklarnya ikut.', 'Lampu tidak bisa dipasang di rooftop atau tepat di atas lampu lain.', 'Satu lampu atau satu baris punya margin atas dan bawah sendiri (juga kiri dan kanan). Mengisi yang satu mengubah yang lain. Margin diukur dari muka dalam dinding.', 'Satu kelompok bergerak bersama bila diseret sambil menahan Shift.', 'Daya dan warna cahaya universal ada di *Finishing*, *Lighting*. Tiap lampu bisa diputus.', 'Makin besar watt, makin terang di 3D.'],
      num: [['Jumlah per kelompok', '1 sampai 60'], ['Warna cahaya', '1000 sampai 6500 K'], ['Daya', 'Paling besar 500 W']],
      rab: 'Satu baris per jenis lampu. Ruangan tanpa lampu ditaksir 1 titik per 9 m².', go: { tab: 'finish', fin: 'light' }, kw: 'downlight kelvin watt pendant chandelier tl', rel: ['saklar', 'universal', 'led'],
    }],
    ['led', 'LED strip', 'Lampu garis putih atau RGB di plafon atau dinding.', {
      how: ['Seret *LED strip putih* atau *LED strip RGB* dari *Finishing*, *Lighting* ke ruangannya.', 'Klik LED-nya untuk mengatur letak, warna, dan watt.'],
      logic: ['Dipasang di tepi plafon bertingkat, tepi atas dinding, mendatar, atau tegak. Terputus di pintu dan jendela.', 'LED RGB mengabaikan warna cahaya universal, tetapi tetap ikut watt.'],
      num: [['Daya', '10 W per meter'], ['Warna', '3000 K'], ['Adaptor', '120 W, cadangan 20%']], calc: ['Contoh 15 m: 15 × 10 × 1,2 = 180 W, jadi 2 adaptor 120 W'], rab: 'Strip, profil aluminium, adaptor, dan controller RGB.',
      go: { tab: 'finish', fin: 'light', find: 'LED' }, kw: 'strip rgb cove', rel: ['plafon-tingkat', 'lampu'],
    }],
    ['saklar', 'Saklar dan saklar tukar', 'Saklar 1 sampai 4 tombol yang bisa menyalakan lampu di ruangan mana pun.', {
      how: ['Seret *Saklar* dari *Finishing*, *Kelistrikan* ke dinding mana pun, atau tambah di Edit Ruangan, *Kelistrikan*.', 'Hubungkan tiap tombol ke lampunya.', 'Untuk dua saklar dengan lampu yang sama, pakai two-way.'],
      logic: ['Tombol pertama saklar baru langsung terhubung ke lampu di ruangan itu yang belum punya saklar.', 'Two-way bisa beda lantai, cocok untuk lampu tangga.', 'Di 3D, klik saklar untuk menyalakan atau mematikan lampunya.'], num: [['Elevasi', '1,2 m dari lantai']], rab: 'Tombol two-way punya baris saklar tukar.',
      go: { tab: 'finish', fin: 'elec' }, kw: 'switch gang two way tukar hotel', rel: ['lampu', 'kabel'],
    }],
    ['stopkontak', 'Stopkontak listrik dan AC', 'Titik colokan di dinding.', {
      how: ['Buka *Finishing*, *Kelistrikan*, lalu seret kartunya ke dinding di denah 2D atau 3D. Atau klik kartunya, lalu klik dindingnya satu per satu.'],
      num: [['Stopkontak listrik', '0,4 m'], ['Stopkontak AC', '2,2 m']], logic: ['Elevasinya bisa universal, per grup, atau per titik. Dibatasi tinggi dinding.'], go: { tab: 'finish', fin: 'elec' }, kw: 'colokan outlet', rel: ['mcb'],
    }],
    ['mcb', 'Rumah MCB dan meteran', 'Panel pembagi listrik per lantai dan meteran utama.', {
      how: ['Buka *Finishing*, *Kelistrikan*, lalu seret *Rumah MCB* atau *Meteran Listrik* ke dinding di denah 2D atau 3D.', 'Elevasinya diisi di daftar *Rumah MCB & meteran* di tab yang sama.'],
      logic: ['Satu lantai punya satu Rumah MCB, dan satu unit punya satu meteran. Bila sudah ada, geser yang lama.', 'Di dinding luar, kotaknya menempel di sisi luar.', 'Isinya MCB C20, C16, dan C10, diatur di halaman 3D sendiri.', 'Cek Denah mengingatkan bila satu lantai belum punya Rumah MCB atau MCB-nya kurang.', 'Di 3D, klik meteran untuk mematikan semua lampu.', 'Di 3D, klik Rumah MCB untuk membuka tuasnya. MCB yang dimatikan memutus kabel, stopkontak, saklar, dan lampu di jalurnya.', 'MCB sumber listrik memutus seluruh isi kotak dan lantai di atasnya. MCB lantai atas memutus Rumah MCB lantai itu.', 'Posisi tuas hanya untuk tampilan: tidak disimpan, dan tidak mengubah denah atau RAB.'],
      num: [['Elevasi', '1,6 m']], go: { tab: 'finish', fin: 'elec' }, kw: 'panel box sekring kwh pln beban', rel: ['kabel'],
    }],
    ['kabel', 'Jalur kabel otomatis', 'Kabel dibuat sendiri dari meteran sampai lampu dan stopkontak.', {
      logic: ['Kabel mendatar selalu berada di atas plafon, dalam ruang Ceiling Clearance.', 'Kabel menempel ke dinding tepat di bawah balok. Hanya kabel ke titik lampu yang lepas dari dinding.', 'Warnanya mengikuti MCB.', 'Klik kabel untuk melihat ukuran, panjang, dan tujuannya: saat filter Kelistrikan aktif, atau di *Mode MEP* 3D tanpa filter apa pun.'],
      num: [['Meteran ke Rumah MCB', 'NYM 4 × 6 mm²'], ['Rumah MCB ke saklar', 'NYM 2 × 2,5 mm²'], ['Saklar ke lampu', 'NYM 2 × 1,5 mm²'], ['Antar saklar two-way', 'NYM 3 × 1,5 mm²'], ['Ke stopkontak', 'NYM 3 × 2,5 mm²'], ['Pipa conduit', '20 mm, 25 mm untuk 4 × 6']],
      note: ['Panjang kabel ada di Ringkasan Bangunan dan belum menjadi baris RAB, supaya tidak dobel dengan instalasi titik.'], go: { bar: 'bar-mode', el: 'show-LISTRIK' }, kw: 'nym conduit eterna supreme wiring', rel: ['plafon', 'mcb'],
    }],
  ]),

  ...list('pipa', [
    ['pipa-otomatis', 'Pipa otomatis', 'Jaringan pipa dibuat sendiri setelah titik air dan alatnya dipasang.', {
      how: ['Pasang alat dari tab *Pemipaan*: sumur atau meteran, pompa, septictank, dan floor drain.', 'Pasang tower air, kran, shower, dan WC dari *Finishing*.', 'Nyalakan filter Pemipaan untuk melihat jalurnya.'],
      logic: ['Air bersih: sumur atau meteran, pompa, tower air, lalu kran, shower, WC, dan water heater.', 'Air kotor: WC ke septictank lalu resapan.', 'Pipa air kotor dan air hujan yang mendatar selalu di atas plafon, dalam Ceiling Clearance.', 'Di ruangan tanpa plafon pipanya terlihat utuh di 3D.', 'Air buangan: floor drain, wastafel, dan sink ke got. Bila belum ada titik got, sementara ke pembuangan air hujan.', 'Pipa tidak menembus kolom, balok, sloof, tangga, atau cakar ayam. Dak boleh ditembus.', 'Di dalam dinding hanya pipa ½" dan ¾" yang menuju kran atau shower.', 'Tiap tikungan menjadi knee dan tiap pertigaan menjadi T.'],
      note: ['Proyek yang sudah punya pipa manual bawaannya mati, supaya tidak terhitung dua kali.'], rab: 'Meter pipa, knee, T, dan ball valve masuk RAB. Satu batang = 4 m.',
      go: { tab: 'pipe' }, kw: 'plumbing air bersih kotor buangan', rel: ['ukuran-pipa', 'edit-pipa', 'kemiringan-pipa'],
    }],
    ['ukuran-pipa', 'Ukuran pipa', 'Diameter pipa per jenis untuk seluruh rumah.', {
      num: [['Utama dari tower', '1"'], ['Pipa utama air bersih', '¾"'], ['Cabang air bersih', '½"'], ['WC', '4"'], ['Floor drain', '3"'], ['Wastafel', '2"']], go: { tab: 'finish', fin: 'pipe' }, kw: 'diameter inci pvc', rel: ['pipa-otomatis', 'universal'],
    }],
    ['kemiringan-pipa', 'Kemiringan pipa buangan', 'Pipa kotor, buangan, dan air hujan dibuat miring supaya air mengalir.', {
      calc: ['Turun = panjang mendatar × kemiringan', 'Contoh 6 m pada 2%: turun 12 cm'], how: ['Klik roof drain di denah atau 3D, lalu isi *Panjang pipa turun (cm)* untuk menaikkan atau menurunkan pipa air hujannya.'],
      logic: ['Panjang di RAB mengikuti garis miringnya.', 'Geseran yang membuat air mengalir naik ditolak.', 'Pipa roof drain dihitung dari knee terakhir sebelum pipa turun ke pembuangan, lalu naik sesuai kemiringan ke tiap roof drain.', 'Roof drain yang pipanya bergabung ikut naik atau turun bersama.', 'Panjang otomatis tidak menembus balok. Panjang yang Anda isi sendiri dipakai walaupun menembus balok, dan Anda diberi tahu jumlahnya.'],
      num: [['Kemiringan', '2% (paling besar 10%)']], go: { tab: 'finish', fin: 'pipe' }, kw: 'slope miring roof drain pipa hulu turun plafon knee', rel: ['pipa-otomatis', 'plafon'],
    }],
    ['edit-pipa', 'Mengubah jalur pipa', 'Menggeser, menghapus, atau menambah pipa di jaringan otomatis.', {
      how: ['Klik pipa untuk melihat ukuran, panjang, dan tujuannya.', 'Seret sisi, knee, atau T untuk memindahkannya.', 'Tahan X lalu klik pipa untuk menghapus satu sisi. Jalurnya disambung lagi lewat jalan lain.', 'Tambah cabang sendiri dari kartu pipa.'],
      logic: ['Geseran yang menabrak struktur ditolak.', 'Bila tidak ada jalan lain setelah dihapus, pipa yang sama dibuat lagi dan Anda diberi tahu.', 'Pipa tambahan harus mulai dari pipa otomatis.'],
      go: { tab: 'pipe' }, kw: 'geser hapus cabang knee tee', rel: ['bungkus-pipa', 'pipa-otomatis'],
    }],
    ['bungkus-pipa', 'Pembungkus pipa', 'Menutup pipa yang terlihat dengan papan semen atau dinding.', {
      how: ['Klik satu pipa, lalu Shift + klik pipa lain di dekatnya.', 'Pilih penutupnya.'], logic: ['Sisi yang dekat dinding disambungkan ke dinding.'], num: [['Jarak antar pipa', 'Paling jauh 50 cm']], go: { tab: 'pipe' }, kw: 'shaft boks tutup', rel: ['edit-pipa'],
    }],
    ['titik-air', 'Elevasi titik air dan ball valve', 'Tinggi kran, shower, water heater, dan katup dari lantai.', {
      num: [['Kran', '0,6 m'], ['Shower', '1,0 m'], ['Kran WC', '0,5 m'], ['Water heater', '1,7 m'], ['Ball valve', '1,0 m']], logic: ['Ball valve dipasang satu per ruangan yang punya kran atau shower, satu per water heater, dan di pipa masuk serta keluar tower.', 'Nilai universal bisa diputus per alat.'], go: { tab: 'finish', fin: 'pipe' }, kw: 'tinggi keran katup stop kran', rel: ['universal'],
    }],
    ['septictank', 'Septictank, resapan, dan tab Ground', 'Bagian pemipaan yang tertanam di tanah.', {
      logic: ['Tampil di tab Ground, di 2D dan 3D. Tutup septictank terlihat di lantai 1.', 'Pipa angin septictank: klik septictank, tambahkan ujungnya, lalu letakkan bebas.'], go: { tab: 'pipe' }, kw: 'resapan bak kontrol ventilasi', rel: ['pipa-otomatis'],
    }],
    ['ground-tank', 'Ground tank', 'Tandon air tertanam dari beton atau bata.', {
      num: [['Sisi', '0,9 sampai 8 m'], ['Dalam', '1 sampai 4 m'], ['Dinding dan dasar', '15 cm'], ['Tutup', '12 cm'], ['Ruang udara', '20 cm']], calc: ['Isi (liter) = panjang dalam × lebar dalam × tinggi air × 1000'],
      note: ['Tebal dan besi bawaan bukan hasil hitungan struktur.'], rab: 'Galian, beton atau bata, besi, bekisting, dan pelapis.', go: { tab: 'pipe' }, kw: 'tandon tanam pompa', rel: ['pipa-otomatis'],
    }],
  ]),

  ...list('taman', [
    ['area', 'Area: carport, teras, balkon', 'Ruang luar yang memakai alat yang sama dengan ruangan.', {
      logic: ['Luas Area tidak masuk Luas Bangunan.', 'Kolom, sloof, balok, ring, dak, dan dinding Area dinyalakan satu per satu.', 'Atap garasi: terbuka, beton, kaca, atau kaca sunlight.', 'Balok Area bisa dihapus dan dipulihkan.', 'Keramik, tebal pasangan lantai, dan kemiringan Area diatur sendiri. Tanpa pengaturan, lantainya rata dengan peil.', 'Lantai Area bisa berupa rumput: gajah mini, jepang, atau sintetis, dengan tinggi, tebal tanah subur, dan warna sendiri. Pilih di Edit Ruangan, *Lantai & Plafon*, *Jenis & ukuran*. Baris rumputnya menggantikan paving atau lantai Area itu di RAB.'], go: { tab: 'rooms', area: 'area' }, kw: 'parkir teras garasi balkon', rel: ['kolom-area', 'luas'],
    }],
    ['taman', 'Taman, paving, dan pot', 'Rumput, paving, pohon, serta pot bata, hebel, atau beton.', {
      how: ['Buka tab *Taman & Kolam*, lalu seret elemennya ke denah atau 3D.', 'Bisa juga dari halaman Ruangan & Ukuran, tab *Data Denah*, *Area*, pilihan *+ Taman / Kolam…*. Letaknya di kanan bangunan, lalu geser di denah.', 'Dekatkan sisi atau sudutnya ke dinding, Area, atau elemen lain sampai garis kuning muncul. Tahan Shift untuk menggeser bebas.', 'Klik di luar elemennya untuk membatalkan pilihan.'], logic: ['Sisi dan sudut rumput, paving, pot, dan kolam menempel dalam jarak 15 cm, juga ke dinding miring. Elemen ikut berputar bila selisih arahnya paling banyak 20°. Pohon tidak menempel.', 'Luas rumput dan paving dihitung bersih, dikurangi kolam, pot, dan rumah.', 'Tinggi rumput bisa diisi 1 sampai 60 cm dan helainya tampil di 3D. Tinggi ini tidak mengubah volume RAB.', 'Pot di atas dak mendapat alas beton, waterproofing, dan peringatan beban.'],
      num: [['Sisi', '0,2 sampai 60 m'], ['Tinggi pohon', '0,5 sampai 15 m']], rab: 'Masuk bagian Taman & Kolam.', go: { tab: 'land' }, kw: 'lanskap tanaman pohon', rel: ['kolam'],
    }],
    ['kolam', 'Kolam ikan dan kolam renang', 'Kolam dengan galian, beton, dan pelapisnya, termasuk infinity pool.', {
      num: [['Dalam kolam ikan', '0,3 sampai 3 m'], ['Dalam kolam renang', '0,4 sampai 4 m']], logic: ['Kolam renang bisa punya dasar miring, bak limpahan, tangga, bangku, dan lampu.', 'Halaman Ruangan & Ukuran, tab *Data Denah*, *Kolam Renang* menampilkan potongan kolam dan rincian *Struktur*, *Waterproofing*, dan *Pasangan keramik*. Di sana diisi tebal dasar dan dinding, jumlah lapis waterproofing, serta bahan, ukuran, dan isi dus keramiknya. Isian yang sama ada di kartu kolam di Editor DWG.'], calc: ['Luas waterproofing = dasar miring + dinding dalam + bak limpahan', 'Pasangan keramik = luas waterproofing + sisi tegak tangga + muka sisi infinity', 'Jumlah keping = luas pasangan + 5% cadangan, dibagi luas satu keping', 'Besi = 2 lapis tipe Dak Lantai proyek di dasar dan dinding, + 10% sambungan'], rab: 'Masuk bagian Taman & Kolam, angkanya sama dengan tab Kolam Renang.', note: ['Tebal dan besi bawaan bukan hasil hitungan struktur.'], go: { tab: 'land', find: 'Kolam renang' }, kw: 'pool infinity koi waterproofing keramik mosaik struktur beton besi data denah', rel: ['taman'],
    }],
    ['objek', 'Vegetasi dan kendaraan', 'Pohon, tumbuhan kecil, mobil, dan motor.', { rab: 'Vegetasi dihitung, kendaraan tidak.', go: { tab: 'rooms', area: 'vegetasi' }, kw: 'mobil motor semak', rel: ['taman'] }],
  ]),

  ...list('tiga', [
    ['gerak-3d', 'Bergerak di 3D', 'Terbang bebas mengelilingi rumah, atau pindah ke mode Jalan untuk menjelajahinya.', {
      keys: [[['W', 'A', 'S', 'D'], 'Maju, kiri, mundur, kanan'], [['Q', 'E'], 'Turun dan naik'], [['Shift'], 'Lebih cepat'], [['Klik kanan', 'Seret'], 'Putar pandangan'], [['Scroll'], 'Maju atau mundur']],
      logic: ['Klik lantai untuk membuka ruangan. Klik pintu atau jendela untuk mengeditnya. Di HP harus ditahan.', 'Klik tangga, trap, mezzanine, atau split level untuk memunculkan tombol editnya, misalnya *Edit Tangga* atau *Edit Trap*. Tangga tampilan tidak digambar di 3D.', 'Bentuk ruangan tetap diedit di 2D.'], go: { do: 'view3d' }, kw: 'wasd terbang navigasi klik tangga trap mezzanine', rel: ['jalan-3d', 'gaya-3d'],
    }],
    ['jalan-3d', 'Mode Jalan: menjelajahi rumah di 3D', 'Berjalan di dalam rumah setinggi mata orang, termasuk naik turun tangga.', {
      how: ['Di 3D, tekan *Jalan* di kanan atas. Di HP, tekan ikon telapak kaki.', 'Berjalan dengan tombol panah atau W A S D. Tahan Shift untuk berlari. Di HP pakai analog Gerak.', 'Seret layar untuk menoleh.', 'Klik lantai, tanah, atau anak tangga untuk pindah ke titik itu.', 'Tombol lantai di atas tengah memindahkan Anda ke titik awal lantai itu.', 'Tekan *Terbang* atau Esc untuk kembali ke kamera bebas.'],
      logic: ['Kaki selalu menempel di lantai, dak, anak tangga, atau tanah. Karena itu Anda tidak bisa jatuh atau melayang.', 'Berjalan ke arah tangga membuat Anda naik atau turun sendiri. Lantai aktif ikut berganti begitu Anda menginjak dak lantai berikutnya.', 'Dinding, jendela, kolom, pagar, dan railing menahan. Pintu dan perabot bisa dilewati.', 'Tepi balkon, tepi void, dan sisi samping tangga menahan. Bila arahnya miring, Anda bergeser di sepanjang tepinya.', 'Atap, dinding, dan sisi tegak anak tangga tidak bisa diklik untuk pindah.', 'Bila dak di atas tangga belum diberi void, tangganya tetap bisa dinaiki dan muncul peringatan. Untuk turun lagi lewat tangga itu, void harus dibuat dulu.', 'Selama berjalan, rumah tampil utuh di semua lantai dan denah tidak bisa diubah.'],
      num: [['Tinggi mata', '1,55 m dari pijakan'], ['Naik atau turun per langkah', 'paling tinggi 30 cm'], ['Jarak badan ke dinding', '25 cm'], ['Halaman yang bisa dijalani', 'sampai 10 m di luar rumah dan lahan']],
      go: { do: 'view3d' }, kw: 'jelajah walk jalan kaki tangga naik turun lantai game void', rel: ['gerak-3d', 'gaya-3d'],
    }],
    ['gaya-3d', 'Gaya tampilan 3D', 'Wireframe, Hidden Line, Realistis, dan Super Realistis.', {
      logic: ['Realistis: tekstur, bayangan, dan langit.', 'Super Realistis: ditambah semak, rumput, dan lantai menurut jenis ruangan. Pohon hanya tampil bila Anda memasangnya sendiri di tab Taman & Kolam.', 'Di Super Realistis, warna langit dan kabut di kejauhan mengikuti jam matahari, daun tembus cahaya, dan dasar kolam mendapat pola cahaya air di siang hari.', 'Pantulan rumah di lantai mengilap dan air kolam hanya ada di komputer, supaya HP tetap ringan. Efek ini tidak dipakai di mode Realistis dan Render Foto.', 'Tanaman sekitar rumah itu tidak tumbuh di dalam atau di bawah Ruangan, Area, dan halaman berdinding. Taman yang dipasang sendiri tetap tampil.', 'Dinding bisa tegak, dipotong bila menghalangi pandangan, atau rendah.', 'Cat bisa dimatikan untuk melihat struktur aslinya.', 'Atap bisa menampilkan penutup, rangka, atau keduanya.', 'Mode Struktur: tombol di kiri atas 3D menampilkan *Struktur saja*, yaitu cakar ayam, sloof, kolom, balok, dak, tangga, sampai rangka atap di semua lantai. Klik kolom, balok, atau sloof untuk melihat info besinya.', 'Struktur tanah ikut tampil di Mode Struktur. Bila dinding tanahnya belum punya struktur, tombol *Tambah struktur tanah* memasang kolom induk, balok induk, sloof, dan pondasi (ikut masuk RAB).', '*Mode MEP*: tombol MEP di kiri atas 3D menampilkan lampu, saklar, stopkontak, kabel, pipa, talang, dan tangki di semua lantai dengan warna per jenis. Bangunannya menjadi tembus pandang.', 'Di Mode MEP semua instalasi bisa diklik untuk diatur: kabel, pipa, lampu, saklar, Rumah MCB, sanitair, dan tangki. Filter Kelistrikan atau Pemipaan tidak perlu dinyalakan. Di HP cukup diketuk.', 'Geseran *Ruangan transparan* mengatur persentasenya: 0% padat, 100% ruangannya hilang. Persentasenya diingat di perangkat itu.', 'Di Mode MEP, saklar dan stopkontak digambar sebagai kotak 12 cm supaya terlihat. Perabot, taman, rangka atap, dan pondasi tidak digambar.'], go: { do: 'view3d' }, kw: 'mep transparan instalasi listrik kabel pipa struktur rangka wireframe hidden line realistis dinding potong rendah', rel: ['aliran-3d', 'matahari', 'render'],
    }],
    ['aliran-3d', 'Lihat aliran listrik dan air di 3D', 'Garis berjalan di sepanjang kabel dan pipa menurut arah alirannya, dengan warna per jaringan.', {
      how: ['Di 3D, nyalakan MEP di kiri atas, lalu tekan tombol Aliran di bawahnya sampai *Lihat aliran*.', 'Pilih jaringannya di panel bawah: semua, listrik, lampu, air bersih, air kotor, atau air hujan. *Jeda* menghentikan garisnya, *Jalankan* melanjutkannya.', 'Klik kran, wastafel, lampu, stopkontak, tangki, atau pipa untuk melihat jalurnya saja. Di HP, ketuk. Tekan *Atur* untuk membuka isiannya, atau *Lihat semua* untuk mengembalikannya.', 'Klik Rumah MCB untuk membuka tuasnya, lalu matikan salah satunya: garis di jalur itu berhenti dan kabelnya menjadi abu-abu. *Nyalakan semua* mengembalikannya.', 'Pilih listrik lalu geser *Alat yang menyala*, atau pilih air hujan lalu geser *Hujan*, untuk melihat hasil hitungannya.'],
      logic: ['Warna garisnya: kuning untuk listrik, biru muda untuk air bersih, coklat untuk WC dan air kotor, hijau untuk air hujan.', 'Garisnya memakai jalur kabel dan pipa yang sama dengan denah dan RAB, jadi ikut berubah saat jalurnya digeser.', 'Listrik mengalir dari meteran ke panel lalu ke alat. Air bersih dari meteran atau tandon ke kran. Air kotor dari alat ke septictank dan resapan. Air hujan dari talang dan roof drain ke pembuangan.', 'Di dalam Rumah MCB arusnya terlihat dari kabel sumber, lewat MCB sumber dan sisir penghubung, lalu ke tiap MCB.', 'Kabel utama ikut diam bila semua MCB di ujungnya mati, karena tidak ada lagi alat yang memakai listriknya. Beban MCB yang mati dikurangkan dari hitungan.', 'Bawaannya *Diam*. Garis berhenti saat dijeda, saat penggesernya 0, dan saat tab browser tidak terlihat.', 'Selama aliran menyala, klik menyorot jalurnya dulu dan perabot tidak bisa digeser. Karena itu tetap bisa dipakai saat Lock Edit menyala dan di tautan klien.', 'Di tautan klien hanya garisnya yang tampil, tanpa hitungan beban dan hujan.', 'Tanda di batang hasil adalah batasnya. Batang merah berarti melewati batas.'],
      calc: ['Kabel utama: beban menyala (VA) ÷ 220 V, dibandingkan dengan batas arus kabelnya.', 'Tegangan terjauh: paling rendah 211 V, yaitu turun 4% dari 220 V. Dihitung seolah semua beban grup ada di ujung kabel, jadi hasilnya sengaja di sisi aman.', 'Air dari atap: luas atap × hujan per jam × 0,95.', 'Pipa terpenuh: air dari atap yang masuk ke satu pipa tegak, dibandingkan dengan daya alir pipa itu saat terisi sepertiga.'],
      note: ['Kecepatan garis selalu sama, bukan kecepatan air atau arus yang sebenarnya.', 'Arah pipa yang digambar sendiri ditebak dari kemiringan dan alat di ujungnya.', '*Daya PLN* yang Anda pilih tersimpan di RAB. Bila belum dipilih, dipakai saran dari hitungan beban.'],
      go: { do: 'view3d' }, kw: 'animasi gerak aliran arus kabel pipa mep beban pln hujan talang jeda mcb matikan tuas', rel: ['gaya-3d', 'mcb'],
    }],
    ['matahari', 'Matahari dan malam hari', 'Melihat arah cahaya menurut jam, tanggal, dan arah rumah.', {
      logic: ['Posisi matahari dihitung dari jam, tanggal, lintang, dan arah utara.', 'Malam hari lampu menyala. Rumah yang belum diberi lampu akan gelap.', 'Siang hari lampu awalnya mati dan bisa dinyalakan lewat saklar.', 'Geseran *Pendar lampu* di panel Matahari mengatur silaunya, dari 0% sampai 150%. Bawaannya 40%, dan terang ruangan tidak berubah. Pilihannya diingat di perangkat itu dan muncul bila denahnya punya lampu.', 'Di Realistis dan Super Realistis, cahaya langit masuk lewat jendela, pintu, dan sisi terbuka, lalu memantul di dalam. Makin jauh dari bukaan makin redup, dan ruangan tanpa jendela tetap remang sampai lampunya dinyalakan.', 'Pintu yang tertutup dianggap masih meloloskan sebagian cahaya, kecuali tampilan Bukaan dipilih tertutup.', 'Hitungannya diperbarui sendiri beberapa detik setelah dinding, lantai, atap, atau bukaan berubah.', 'Bila rumah dilihat dari luar tanpa atap atau dengan dinding terpotong, ruangannya dibuat lebih terang supaya tetap terbaca.'], go: { do: 'view3d' }, kw: 'gelap terang dalam ruangan jendela siang bayangan sun cahaya', rel: ['arah-fasad', 'saklar'],
    }],
    ['render', 'Render Foto', 'Gambar berkualitas foto dari posisi kamera saat ini.', { how: ['Atur posisi kamera di mode Realistis, lalu jalankan *Render Foto*.', 'Tunggu sampai selesai, lalu unduh sebagai PNG.'], note: ['Kamera tidak boleh digerakkan selama proses.'], go: { do: 'view3d' }, kw: 'photo png gambar', rel: ['gaya-3d', 'screenshot'] }],
  ]),

  ...list('berbagi', [
    ['pdf', 'Unduh PDF dan DXF', 'Mencetak denah atau membukanya di AutoCAD.', { logic: ['PDF: A3 mendatar, satu halaman per lantai, dengan pilihan isi yang disembunyikan.', 'DXF: dalam milimeter dan terbagi per layer.'], go: { do: 'pdf' }, kw: 'cetak print autocad', rel: ['gambar-kerja'] }],
    ['gambar-kerja', 'Gambar Kerja', 'PDF berkop dan berskala, dari daftar gambar sampai jadwal bahan, semuanya dibaca dari denah yang sama.', {
      how: ['Buka menu Unduh, pilih *Gambar Kerja*.', 'Centang bagian atau lembar yang diperlukan, lalu isi kop.', 'Tekan *Unduh gambar kerja*.'],
      logic: ['Kertas A3 atau A4 mendatar, skala otomatis atau dipilih.', 'Lembar hanya dibuat bila isinya ada di denah: tanpa tangga berarti tanpa lembar tangga.', 'Nomor gambar urut per bagian (ARS-01, ARS-02, dan seterusnya) dan bergeser sendiri bila lembarnya bertambah.', 'Status bawaannya DRAF sampai Anda menggantinya.', 'Isi kop dan pilihan lembar tersimpan di RAB.', 'Ruangan yang disembunyikan di layar tetap digambar.'],
      note: ['Bahan yang belum dipilih di denah ditulis apa adanya di lembarnya.'], go: { do: 'work' }, kw: 'shop drawing kop skala', rel: ['tampak', 'tabel-kusen'],
    }],
    ['gambar-kerja-struktur', 'Lembar struktur di Gambar Kerja', 'Denah pondasi, kolom, balok, ring, detail beton dan besi, rangka atap, serta pemeriksaan awal kekuatannya.', {
      how: ['Buka *Gambar Kerja*, centang bagian Struktur.', 'Isi *Daya dukung tanah (kN/m²)* dan *Gempa SDS (g)* bila sudah ada hasil ujinya.'],
      logic: ['Kode elemen (F1, K1, KP1, S1, B1, BA1, RB1, BG1, P1) sama di semua lembar. Elemen yang ukuran atau besinya berbeda mendapat kode baru, misalnya K2.', 'Nama garis as juga sama di semua lantai.', 'Balok dianggap menumpu di kolom induk yang dekat garisnya, jadi bentangnya diukur antar tumpuan.', 'Hasil di atas 100% ditulis KURANG dan masuk daftar yang masih harus diputuskan.'],
      calc: ['Terpakai = beban dibagi kemampuan, atau nilai minimum dibagi yang ada', 'Beban terfaktor = 1,4 D, atau 1,2 D + 1,6 L'],
      num: [['Daya dukung tanah', '150 kN/m² (perkiraan)'], ['Gempa SDS', '0,75 g (perkiraan)'], ['Beban hidup', 'Kamar 1,44, ruang lain 1,92, balkon 2,88, atap 0,96 kN/m²']],
      note: ['Hitungannya pemeriksaan awal. Ahli struktur harus memeriksa dan mengesahkannya sebelum dipakai membangun.'], go: { do: 'work' }, kw: 'sni balok kurang aman pondasi detail pembesian begel kait lewatan', rel: ['gambar-kerja', 'ukuran-struktur'],
    }],
    ['gambar-kerja-mep', 'Lembar listrik, AC & air di Gambar Kerja', 'Panel dan grup, rencana lampu, stop kontak, pipa, isometri, serta hitungan daya, PK AC, terang lampu, dan air.', {
      how: ['Buka *Gambar Kerja*, centang bagian Listrik & Air.', 'Buka *Penghuni & AC tiap ruang* untuk mengisi jumlah orang dan mengganti PK.'],
      logic: ['Denah Listrik gabungan tetap ada. Rencana lampu dan rencana stop kontak dipisah ke lembar sendiri.', 'Lampu diberi kode saklar dan tombolnya, misalnya 2b berarti saklar S2 tombol b.', 'PK yang disarankan adalah ukuran terkecil yang cukup untuk beban ruangnya. PK yang Anda pilih dipakai di hitungan daya.', 'Daya AC hanya dihitung untuk ruang yang sudah punya stopkontak AC.', 'Isometri dan rencana pipa mengikuti jalur pipa di denah, termasuk pipa yang Anda gambar sendiri dan peil tiap ruangan.'],
      calc: ['Beban AC = luas × 500, ditambah 10% untuk dinding barat, 10% lantai teratas, 10% plafon di atas 3 m, 600 tiap orang di atas dua, dan 4.000 bila ada dapur (BTU/jam)', 'Daya PLN = (lampu × 80% + stopkontak × 40% + AC) × 1,2, lalu naik ke daya PLN berikutnya', 'Lux = jumlah lumen × bagian cahaya yang sampai ÷ luas'],
      num: [['Stopkontak', '200 VA per titik'], ['Tegangan turun', 'Panel 1,5%, lampu 3%, stopkontak 4%'], ['Pemakaian air', '120 liter per orang per hari'], ['Sumur bor ke septictank', 'Paling dekat 10 m']],
      note: ['Semua hitungan ini perkiraan awal dan harus diperiksa ahli listrik dan plambing.'], go: { do: 'work' }, kw: 'pk ac btu daya pln va mcb kabel lux terang isometri pipa tegangan arde rccb', rel: ['gambar-kerja'],
    }],
    ['gambar-kerja-belanja', 'Daftar belanja & denah letak bahan', 'Semua bahan dari denah diberi nomor, dibagi per tahap belanja, dan ditunjukkan letaknya di denah.', {
      how: ['Buka *Gambar Kerja*, centang bagian *Volume & Belanja*.', 'Tekan *Unduh Excel daftar belanja* untuk daftar yang bisa diisi harganya.'],
      logic: ['Satu bahan punya satu nomor. Nomornya sama di PDF, di denah letak, dan di Excel.', 'Tahapnya: pondasi & struktur, dinding sebelum plester, atap & sebelum plafon, finishing, lalu setelah pengecatan.', 'Denah letak dibuat per pekerjaan: struktur, dinding, atap, lampu & saklar, stop kontak & panel, air, plafon, penutup lantai, cat, serta pintu & jendela.', 'Gambar isometrinya diambil dari model 3D editor: lubang pintu, peil, kolom, balok, pipa, dan rangka atapnya sama dengan yang Anda lihat di 3D. Rumah bertingkat digambar per lantai supaya lantai atas tidak menutupi lantai bawah.', 'Jumlah, total, dan lembar CEK di Excel memakai rumus, jadi ikut berubah saat Anda mengganti angka.', 'Harga diambil dari rincian modal terakhir di RAB Anda dengan nama dan satuan yang sama. Yang belum ada dikosongkan, dan CEK menulis PERIKSA.'],
      calc: ['Jumlah bahan = volume pekerjaan × koefisien', 'Besi beton = panjang tiap diameter dipotong dari batang 12 m, dihitung per batang utuh'],
      note: ['Pekerjaan tanpa barang, misalnya galian dan pembersihan, tidak masuk daftar. Namanya ditulis di bawah daftar.'], go: { do: 'work' }, kw: 'belanja bahan material nomor keyplan letak excel cek cocok periksa tahap harga isometri 3d', rel: ['gambar-kerja'],
    }],
    ['menu-belanja', 'Menu Belanja', 'Semua bahan dari denah dalam kemasan toko, dengan harga, asal harga, dan lima tahap belanja.', {
      how: ['Buka RAB proyeknya, lalu pilih *Menu Belanja* di menu halaman.', 'Isi *Harga satuan*, atau tekan *Masukkan daftar harga* untuk menempel chat toko atau memilih file Excel, CSV, dan PDF.', 'Periksa kecocokannya, lalu tekan *Simpan*. Harga yang ragu tidak dipilih otomatis.'],
      logic: ['Nomor barang sama dengan nomor di denah letak Gambar Kerja.', 'Harga dipakai menurut urutan: isian Anda, master GudanKu yang nama dan satuannya cocok, lalu rincian modal RAB.', 'Barang tanpa harga dan harga yang lebih tua dari 6 bulan ditandai merah.', 'Pekerjaan yang dibeli borongan ditulis di bagian Biaya menurut harga pekerjaan dan tidak ditambahkan ke total bahan.', 'Stok gudang, batas beli, dan centang sudah dibeli tetap ada di tab Jadwal & Stok.'],
      calc: ['Jumlah beli = kebutuhan semua tahap × (1 + cadangan) ÷ isi kemasan, dibulatkan ke atas', 'Total bahan = jumlah semua kelompok = jumlah lima tahap'],
      num: [['Cadangan kabel dan pipa', '10%'], ['Cadangan dos dan keramik dinding', '5%'], ['Semen', 'Sak 50 kg'], ['Kabel NYM', 'Rol 50 m']],
      note: ['Total belum termasuk upah, alat, dan ongkos kirim.'], kw: 'belanja harga toko whatsapp tempel excel pdf semen besi kemasan sak dus tahap', rel: ['gambar-kerja-belanja'],
    }],
    ['gambar-kerja-tapak', 'Analisa tapak: matahari, bayangan, KDB, hujan', 'Jam sinar matahari tiap jendela, bayangan rumah di halaman, KDB, KLB, KDH, dan air hujan.', {
      how: ['Gambar Luas Tanah dulu dan atur arah utaranya.', 'Buka *Gambar Kerja*, centang bagian *Analisa Tapak*.', 'Buka *Lintang, hujan & batas KDB* untuk mengisi lintang lokasi, curah hujan, dan batas dari pemerintah daerah.'],
      logic: ['Jam sinar dihitung tiap setengah jam pada tanggal 21 tiap bulan, untuk jendela yang menghadap luar.', 'Dinding, lantai atas, atap, topian, dan dinding tanah ikut menghalangi matahari.', 'Tanpa Luas Tanah, hanya lembar matahari dan bayangan yang dibuat.', 'Halaman yang belum diberi Area dihitung sebagai tanah terbuka.'],
      calc: ['KDB = (rumah + ½ beratap tanpa dinding) ÷ luas tanah', 'KLB = luas semua lantai ÷ luas tanah', 'KDH = (taman + tanah terbuka) ÷ luas tanah', 'Panjang bayangan = tinggi ÷ tan(tinggi matahari)', 'Limpasan = luas × tinggi hujan × bagian yang mengalir'],
      num: [['Bagian yang mengalir', 'Atap 95%, perkerasan 85%, tanah 20%'], ['Hujan bawaan', '120 mm sehari, 250 mm sebulan'], ['Lintang bawaan', '5,1° selatan']],
      note: ['Bangunan tetangga dan pohon tidak dihitung.', 'Angka hujan bawaan masih perkiraan.'], go: { do: 'work' }, kw: 'matahari sinar jendela sore bayangan teduh kdb klb kdh gsb hujan limpasan resapan tampungan tapak lintang', rel: ['gambar-kerja'],
    }],
    ['unduh-3d', 'Unduh 3D untuk SketchUp dan Blender', 'Seluruh rumah sebagai file 3D dalam meter.', { logic: ['GLB: untuk Blender dan SketchUp 2024 ke atas, dengan tekstur, warna, dan titik lampu.', 'DAE: untuk SketchUp versi lama, warna saja.'], go: { do: 'exp3d' }, kw: 'glb dae export' }],
    ['screenshot', 'Mode Screenshot', 'Menyembunyikan semua menu supaya layar bisa difoto bersih.', { how: ['Buka menu Unduh, pilih *Mode Screenshot*. Di HP ada di menu titik tiga.', 'Geser dan zoom seperlunya, lalu ambil gambar layar.', 'Tekan Esc atau ketuk layar, lalu *Selesai*.'], logic: ['Denah tidak bisa diedit selama mode ini.'], go: { do: 'shot' }, kw: 'tangkapan layar bersih', rel: ['render'] }],
    ['import', 'Import DXF, foto, dan PDF', 'Membaca denah yang sudah ada menjadi ruangan, pintu, dan jendela.', {
      how: ['Tutup editor dan buka halaman Ruangan & Ukuran, tab Denah.', 'Pilih file. Foto diluruskan dengan 4 sudut dan 2 ukuran.', 'Tinjau hasilnya, lalu pilih Tambah atau Timpa lantai.'],
      logic: ['Satu file untuk satu lantai.', 'Foto diproses di browser dan tidak disimpan.', 'Lantai yang tertimpa tersimpan 7 hari.'], num: [['DXF', 'Paling besar 5 MB'], ['Foto dan PDF', 'Paling besar 40 MB']],
      note: ['File DWG harus disimpan ulang sebagai DXF.', 'Tulisan di foto tidak dibaca, jadi nama ruangan diisi sendiri.'], kw: 'autocad dwg jiplak scan', rel: ['versi-denah'],
    }],
    ['live', 'Live Edit dan Bagikan', 'Beberapa orang membuka denah yang sama bersamaan.', {
      logic: ['Tingkat akses per proyek: Pemilik, Bisa edit, Hanya lihat, atau Tidak ada akses.', 'Hanya bagian yang berubah yang dikirim. Bila dua orang mengubah nilai yang sama, yang terakhir berlaku.', 'Filter dan dimensi tetap milik tiap perangkat.'], kw: 'kolaborasi share figma izin akses', rel: ['tautan-klien', 'simpan-undo'],
    }],
    ['tautan-klien', 'Tautan 3D untuk klien', 'Klien melihat rumah 3D tanpa akun.', {
      logic: ['Public: siapa pun yang memegang tautan.', 'Limited: satu tautan per orang, terkunci di perangkat pertama yang membukanya, dengan batas waktu.', 'Restricted: tautan ditutup.', 'Klien tidak menerima harga, catatan, material, atau kop gambar kerja.'], num: [['Batas waktu bawaan', '24 jam']], kw: 'share link public limited restricted', rel: ['live'],
    }],
  ]),

  ...list('logic', [
    ['universal', 'Universal: induk dan anak', 'Satu nilai untuk semua benda sejenis, dengan pengecualian per benda.', {
      logic: ['Urutan yang menang: nilai sendiri, lalu nilai grup, lalu Universal, lalu bawaan.', 'Memutus sebuah benda menyalin nilai yang sedang berlaku, jadi tampilannya tidak melompat.', 'Mengubah nilai di benda yang masih ikut berarti memutus benda itu saja.', 'Benda baru otomatis ikut induknya.', 'Universal dimatikan: tiap benda kembali ke nilainya sendiri. Nilai asli tidak pernah hilang.', 'Yang punya Universal: warna dan daya lampu, Ceiling Clearance, cat dalam dan luar, elevasi saklar, stopkontak, titik air, dan ball valve, ukuran dan kemiringan pipa, begel, serta gagang pintu.'],
      note: ['Bila satu benda tidak berubah saat Universal diganti, benda itu sudah diputus. Sambungkan lagi dari panelnya.'], go: { tab: 'finish', fin: 'light' }, kw: 'induk anak putus sambung ikut global master', rel: ['grup', 'begel'],
    }],
    ['pilih-banyak', 'Apa saja yang bisa dipilih banyak', 'Ringkasan pilih banyak di seluruh editor.', {
      logic: ['Ruangan: geser, putar, dan setelan bersama.', 'Dots: digeser bersama walaupun jenisnya berbeda.', 'Jendela di dinding yang sama: dijadikan grup.', 'Pipa: dibungkus bersama.', 'Lampu satu kelompok: Shift + seret.', 'Filter dan dimensi: beberapa sekaligus.'],
      note: ['Belum bisa: perabot, kolom, balok, pintu, tangga, dan taman.'], kw: 'multiple select shift multi', rel: ['pilih-ruangan', 'banyak-dots', 'grup-jendela'],
    }],
    ['snap', 'Menempel (snap) dan langkah geser', 'Mengapa benda berhenti di tempat tertentu saat digeser.', {
      num: [['Grid', '5 cm'], ['Ruangan ke ruangan', '25 cm'], ['Sudut ke sudut', '20 cm'], ['Ruangan ke sisi tanah', '25 cm'], ['Bukaan', 'Langkah 10 cm'], ['Tombol panah', '5 cm, Shift 50 cm, Ctrl 1 cm']],
      logic: ['Tombol panah berlaku untuk ruangan, grup, dots, tangga, dan tanah. Belum untuk perabot, kolom, dan balok.'], kw: 'magnet grid geser panah lengket', rel: ['pintasan'],
    }],
    ['otomatis', 'Otomatis dan diubah sendiri', 'Apa yang terjadi pada ubahan Anda saat denah dihitung ulang.', {
      logic: ['Kolom, sloof, balok, plint, kabel, pipa, dan plafon dihitung ulang setiap denah berubah.', 'Yang Anda tambah dan yang Anda hapus disimpan terpisah, jadi tidak hilang.', 'Yang dihapus bisa dikembalikan ke otomatis.', 'Ubahan yang terikat pada satu dinding hilang bila dinding itu dipindah.'], kw: 'reset pulihkan kembalikan hitung ulang', rel: ['struktur-otomatis', 'edit-pipa'],
    }],
    ['kunci', 'Lock Edit dan RAB yang disetujui', 'Mencegah denah berubah tanpa sengaja.', {
      logic: ['*Lock Edit*: denah hanya bisa dilihat, digeser, dan dijelajahi. Tersimpan per perangkat.', 'RAB yang sudah disetujui hanya bisa dilihat.', 'Filter tampilan yang aktif juga membatasi benda yang bisa diklik.'], note: ['Bila semua klik terasa tidak berfungsi, periksa Lock Edit lebih dulu.'], kw: 'kunci terkunci tidak bisa edit klik', rel: ['layer'],
    }],
  ]),

  ...list('rab', [
    ['luas', 'Luas lantai, bangunan, dan tanah', 'Perbedaan angka luas yang ditampilkan.', {
      calc: ['Luas lantai = luas ruangan − void, dikali faktor miring bila landai', 'Luas Bangunan = jumlah luas ruangan × jumlah unit, tanpa Rooftop dan Area', 'Luas Tanah = gabungan tapak ruangan dan Area di Lantai 1'],
      logic: ['Bagian yang bertumpuk dihitung sekali.', 'Ruangan yang menumpang di atas ruangan lain mengurangi luas ruangan di bawahnya.'], note: ['Luas Tanah di Ringkasan Bangunan adalah tapak rumah. Ukuran kavling ada di tab Luas Tanah.'], kw: 'm2 lb lt ringkasan', rel: ['gross', 'tanah'],
    }],
    ['hitung-dinding', 'Rumus bata, plester, dan cat', 'Cara luas dinding dihitung.', {
      calc: ['Luas sisi = panjang yang tertutup dinding × tinggi', 'Pasangan bata = luas sisi × bagian bata', 'Plester, aci, dan cat = luas sisi × jumlah muka', 'Contoh dinding luar 4 × 3 m: bata 12 m², plester 24 m²', 'Contoh dinding bersama 4 × 3 m: bata 6 m² per ruangan, plester 12 m² per ruangan'],
      num: [['Luar', 'Bata 1, muka 2'], ['Dempet Ruang', 'Bata ½, muka 1'], ['Dempet Tetangga', 'Bata 1, muka 1'], ['Tanpa Dinding', '0']],
      logic: ['Bukaan mengurangi bata 1 kali dan plester serta cat 2 kali, hanya bila *Kurangi luas bukaan* aktif di RAB itu.', 'Dinding Tambahan, beda peil, dan sisi kolom yang menonjol ditambahkan.'], kw: 'm2 volume dinding acian', rel: ['dinding-bersama', 'bahan-dinding'],
    }],
    ['saran-rab', 'Saran RAB dari denah', 'Denah diubah menjadi daftar pekerjaan beserta volumenya.', {
      logic: ['Harga dicari di Master Pekerjaan tahun terbaru, lalu di RAB lain. Uraiannya harus mirip minimal 50% dan satuannya sama.', 'Baris hasil saran ditandai Perkiraan.', 'Bagian yang belum digambar memakai taksiran.'],
      calc: ['Pembersihan lahan = (lebar + 2) × (panjang + 2)', 'Bouwplank = keliling + 8 m', 'Urugan kembali = ⅓ galian'], num: [['Lampu belum digambar', '1 titik per 9 m²'], ['Belum ada saklar', '1 saklar dan 2 stopkontak per ruangan'], ['Keramik dinding kamar mandi', 'Tinggi 1,8 m']],
      kw: 'auto rab otomatis taksiran harga', rel: ['update-rab', 'tidak-masuk-rab'],
    }],
    ['update-rab', 'Memperbarui RAB setelah denah berubah', 'Volume RAB mengikuti denah tanpa menghapus uraian yang sudah Anda ubah.', {
      logic: ['Tiap baris mengingat asalnya di denah, jadi tetap dikenali walaupun uraiannya diedit.', 'Volume lama disimpan dan barisnya diberi tanda berubah.', 'Pekerjaan yang belum ada di RAB ditambahkan.', 'Volume yang diketik sendiri ditandai kuning bila berbeda lebih dari 20% dari denah.'], kw: 'sinkron lengkapi volume', rel: ['saran-rab'],
    }],
    ['tidak-masuk-rab', 'Yang tidak masuk RAB', 'Benda di denah yang hanya untuk gambar.', {
      logic: ['Furnitur, kecuali meja beton, dindingnya, dan tower air.', 'Mobil, motor, jalan, dan catatan.', 'Tangga salinan tampilan.', 'Unit duplikat tanpa Buat RAB.', 'Bidang Luas Tanah, kecuali dinding dan strukturnya.', 'Panjang kabel, yang hanya tampil di Ringkasan Bangunan.', 'Warna cat dan semua pengaturan 3D.'], kw: 'gambar saja tidak dihitung biaya', rel: ['saran-rab', 'furniture'],
    }],
  ]),
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.,]+/g, ' ').trim();
type Topic = Omit<Pustaka, 'cat'>;
const indexes = new WeakMap<readonly Topic[], { p: Topic; t: string; k: string; all: string }[]>();

/** Semua kata harus ada; yang cocok di judul tampil dulu, lalu kata kunci, lalu isi. */
export function findPustaka<T extends Topic = Pustaka>(q: string, items: readonly T[] = PUSTAKA as readonly Topic[] as readonly T[]): T[] {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  let index = indexes.get(items);
  if (!index) indexes.set(items, (index = items.map((p) => {
    const t = norm(p.title);
    const k = `${t} ${norm(`${p.kw || ''} ${p.sum}`)}`;
    return { p, t, k, all: `${k} ${norm([...(p.how || []), ...(p.logic || []), ...(p.calc || []), ...(p.note || []), p.rab || '', ...(p.num || []).flat(), ...(p.keys || []).map((x) => x[1])].join(' '))}` };
  })));
  const has = (s: string) => words.every((w) => s.includes(w));
  return index
    .filter((x) => has(x.all))
    .map((x, i) => ({ x, i, s: x.t.startsWith(words.join(' ')) ? 0 : has(x.t) ? 1 : has(x.k) ? 2 : 3 }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((r) => r.x.p as T);
}
