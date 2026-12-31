/**
 * Isi Pustaka RaB.Ku di luar Editor DWG: proyek, lembar RAB, harga, modal, versi, belanja, dan pengaturan. Murni data.
 * Setiap PR yang menambah atau mengubah fitur RaB.Ku wajib memperbarui artikelnya di sini.
 * Teks di antara *bintang* = nama tombol, tab, atau isian PERSIS seperti di layar (diperiksa oleh tests/pustakaApp.test.mjs).
 */
export type AppCat = 'app-mulai' | 'app-denah' | 'app-lembar' | 'app-harga' | 'app-modal' | 'app-kirim' | 'app-jalan' | 'app-atur';

export const APP_CATS: { id: AppCat; label: string }[] = [
  { id: 'app-mulai', label: 'Proyek & alur kerja' },
  { id: 'app-denah', label: 'Dari denah ke RAB' },
  { id: 'app-lembar', label: 'Lembar RAB' },
  { id: 'app-harga', label: 'Harga & Pustaka Harga' },
  { id: 'app-modal', label: 'Modal & negosiasi' },
  { id: 'app-kirim', label: 'Versi & penawaran' },
  { id: 'app-jalan', label: 'Belanja & pelaksanaan' },
  { id: 'app-atur', label: 'Akses & pengaturan' },
];

export interface AppGuide {
  id: string;
  cat: AppCat;
  title: string;
  sum: string;
  how?: string[];
  logic?: string[];
  calc?: string[];
  num?: [string, string][];
  note?: string[];
  rab?: string;
  keys?: [string[], string][];
  kw?: string;
  rel?: string[];
  /** Halaman tempat fiturnya: [tulisan tombol, alamat]. */
  open?: [string, string];
}
type Rest = Omit<AppGuide, 'id' | 'cat' | 'title' | 'sum'>;
const list = (cat: AppCat, rows: [string, string, string, Rest][]): AppGuide[] => rows.map(([id, title, sum, rest]) => ({ id: `rab-${id}`, cat, title, sum, ...rest, rel: rest.rel?.map((r) => `rab-${r}`) }));

const HOME: [string, string] = ['Buka Daftar Proyek', '/rab'];
const PRICES: [string, string] = ['Buka Pustaka Harga', '/rab?aksi=pustaka'];

export const APP_GUIDE: AppGuide[] = [
  ...list('app-mulai', [
    ['alur', 'Alur kerja dari proyek sampai belanja', 'Urutan memakai RaB.Ku untuk satu rumah, dari proyek baru sampai pekerjaan berjalan.', {
      how: [
        'Buat proyek, lalu buat RAB-nya.',
        'Gambar denah di DWG Editor, atau impor file DXF.',
        'Buka Ruangan dan Ukuran, lalu tekan *Pakai ke lembar RAB*.',
        'Isi harga satuan yang masih kosong dan tambahkan pekerjaan yang tidak ada di denah.',
        'Isi modal di *Modal Internal (RAP)* dan periksa marginnya.',
        'Cek total dan pajak di *Rekap & Negosiasi*, lalu kirim penawaran.',
        'Setelah klien setuju, tandai versinya Disetujui. Lanjutkan ke *Menu Belanja*, *Kontrol Budget*, dan *Addendum (CCO)*.',
      ],
      note: ['RAB juga bisa diisi tanpa denah. Lewati langkah 2 dan 3, lalu ketik pekerjaannya langsung di lembar.'],
      open: HOME, kw: 'mulai langkah urutan cara pakai tutorial', rel: ['buat', 'saran', 'versi'],
    }],
    ['buat', 'Buat RAB baru', 'Membuat lembar RAB untuk sebuah proyek, kosong atau disalin dari proyek lain.', {
      how: ['Tekan *Buat RAB Baru* di sidebar.', 'Pilih proyeknya.', 'Untuk memakai RAB lama sebagai contoh, isi *Salin dari RAB Proyek Lain*.', 'Tekan *Buat RAB*.'],
      logic: ['Dengan *Sesuaikan volume dengan rasio luas tanah*, volume salinan dikali luas tanah proyek baru dibagi luas tanah proyek asal.', 'Satuan ls, unit, titik, bh, dan set tidak ikut dikali.'],
      calc: ['Volume baru = volume lama × (luas tanah baru ÷ luas tanah lama)', 'Contoh: 50 m² × (150 ÷ 100) = 75 m²'],
      open: ['Buat RAB Baru', '/rab?aksi=baru'], kw: 'tambah salin copy duplikat proyek rasio', rel: ['proyek', 'versi'],
    }],
    ['proyek', 'Proyek: buat, ubah, dan cari', 'Kartu proyek di halaman utama memuat total RAB, jumlah versi, dan biaya per m².', {
      how: ['Tekan *Proyek Baru* di Action Hub untuk menambah proyek.', 'Tekan ikon pensil di kartu untuk mengubah nama, pemilik, alamat, atau luas tanah.', 'Saring lewat Pemilik Rumah, Lokasi, Tingkat Rumah, atau status RAB.'],
      logic: ['Proyek dipakai bersama GudanKu dan KasKu. Mengubah nama di sini ikut mengubahnya di sana.', 'Urutan bawaan: proyek yang paling sering dibuka dalam 3 hari terakhir di perangkat ini.', 'Kartu menampilkan versi yang disetujui. Bila belum ada, versi yang sedang dikerjakan.'],
      note: ['Proyek hanya bisa dihapus dari aplikasi tempat proyek itu dibuat, dan ditolak bila sudah dipakai aplikasi lain.'],
      open: HOME, kw: 'pemilik rumah klien lokasi filter urutkan status kartu', rel: ['perm2', 'akses'],
    }],
    ['perm2', 'Biaya per m² dan pekerjaan terlewat', 'Membandingkan biaya per m² sebuah proyek dengan proyek lain untuk menemukan pekerjaan yang lupa dimasukkan.', {
      calc: ['Biaya per m² = subtotal RAB sebelum fee dan PPN ÷ luas tanah'],
      logic: ['Rata-rata pembandingnya diambil dari proyek lain yang punya luas tanah dan RAB.', 'Bila biayanya lebih dari 20% di bawah rata-rata, kartu menampilkan *Cek pekerjaan terlewat*.'],
      note: ['Pembaginya luas tanah, bukan luas bangunan. Rumah kecil di tanah luas akan tampak murah.'],
      open: HOME, kw: 'murah meter persegi rata rata peringatan', rel: ['proyek'],
    }],
    ['cari', 'Cari di seluruh RaB.Ku', 'Satu kolom cari untuk proyek, pekerjaan di semua RAB, harga lama, menu, dan penjelasan di Pustaka.', {
      how: ['Tekan *Cari* di sidebar. Di monitor ultrawide tombolnya ada di bar menu atas, di HP ikon kaca pembesar di atas.', 'Ketik satu atau beberapa kata.', 'Klik hasilnya, atau pilih dengan tombol panah lalu Enter.'],
      logic: ['Semua kata harus cocok, urutannya bebas.', 'Hasil pekerjaan membuka lembar RAB dan menyaring barisnya. Hasil harga membuka Pustaka Harga.', 'Pekerjaan yang sama di beberapa versi satu proyek hanya tampil sekali, dari versi utamanya.', 'Proyek yang tidak boleh Anda buka tidak ikut tampil.'],
      keys: [[['Ctrl', 'K'], 'Buka Cari']],
      note: ['Di dalam DWG Editor, Cari di panel samping mencari isi denah, bukan isi RAB.'],
      kw: 'search pencarian temukan ctrl k', rel: ['lembar', 'pustaka-harga'],
    }],
  ]),
  ...list('app-denah', [
    ['ruangan', 'Ruangan dan Ukuran', 'Halaman penghubung denah dengan lembar RAB: ukuran bangunan, daftar ruangan, dan Saran RAB.', {
      how: ['Di lembar RAB, tekan Ruangan dan Ukuran.', 'Pilih tab *Data Denah*, *Finishing*, atau *Informasi Bangunan*.', 'Tekan gambar denah untuk membuka editor layar penuh.'],
      logic: ['Ukuran yang diubah di sini langsung mengubah denah, begitu juga sebaliknya.', 'Luas bangunan, dinding, lantai, plint, dan waterproofing dihitung ulang setiap ada perubahan.'],
      kw: 'informasi bangunan data denah luas', rel: ['saran', 'update'],
    }],
    ['saran', 'Saran RAB lengkap', 'Daftar pekerjaan dan volume yang dihitung dari denah, siap dimasukkan ke lembar.', {
      how: ['Buka Ruangan dan Ukuran, lalu gulir ke *Saran RAB lengkap*.', 'Pilih bagian yang mau dimasukkan.', 'Tekan *Lihat rincian* bila ingin memeriksa rumus tiap baris.', 'Tekan *Pakai ke lembar RAB*.'],
      logic: ['Baris baru ditambahkan di bawah isi yang sudah ada.', 'Bentuk barisnya mengikuti RAB lama: pembesian masuk ke baris betonnya, amplas dan alkali masuk ke cat, dinding kuda-kuda dan parapet masuk ke baris dinding sejenis. Bekisting tetap baris sendiri.', 'Isi yang digabung tetap bisa dilihat di *RAB Detail*.'],
      rab: 'Harga diambil dari pekerjaan yang sama di RAB aplikasi, lalu dari Excel RAB lama. Yang belum punya harga masuk dengan Rp. 0.',
      kw: 'otomatis hitung denah pekerjaan volume draft', rel: ['taksiran', 'detail', 'update', 'isi-lama'],
    }],
    ['taksiran', 'Tanda taksiran pada pekerjaan listrik dan pipa', 'Menandai volume yang masih perkiraan karena bendanya belum digambar di denah.', {
      logic: ['Lampu, saklar, stop kontak, dan pipa yang belum digambar ditaksir dari jumlah dan jenis ruangan.', 'Titik AC, TV, exhaust fan, water heater, dan pompa juga ditaksir.', 'Setelah digambar di DWG Editor, *Update RAB* memakai jumlah sebenarnya dan tanda *taksiran* hilang.', 'Harga per titik sudah termasuk kabel. Lampu, saklar, dan stop kontaknya dihitung per buah di baris sendiri.', 'Pipa dihitung per meter tiap diameter. Knee dan T masuk ke rincian pipanya.'],
      kw: 'mep listrik pipa lampu titik perkiraan estimasi', rel: ['saran', 'update'],
    }],
    ['update', 'Update RAB setelah denah berubah', 'Menyamakan volume di lembar dengan denah terbaru, dan menambahkan pekerjaan yang belum ada.', {
      how: ['Tekan *Update RAB*. Tombolnya tampil bila volume lembar berbeda dengan denah.', 'Periksa daftar pekerjaan baru dan hapus centang yang tidak perlu.', 'Tekan tombol di bawah untuk menjalankannya.'],
      logic: ['Semua baris yang berasal dari Saran RAB disamakan, termasuk yang volumenya pernah diketik ulang.', 'Harga satuan tidak diubah.', 'Pekerjaan yang mirip dengan baris lama tidak dicentang lebih dulu, supaya tidak terhitung dua kali.', 'Bila satuan barisnya sudah diganti, volume denah dikonversi ke satuan itu.'],
      note: ['Pekerjaan yang diketik sendiri di lembar tidak tersentuh.'],
      kw: 'perbarui sinkron berubah denah volume tambah pekerjaan', rel: ['volume', 'satuan', 'saran'],
    }],
    ['ringkas', 'Ringkas baris lama', 'Mengubah lembar yang dibuat sebelum 1 Januari 2027 ke susunan baris seperti RAB lama.', {
      how: ['Tekan *Ringkas baris* di Ruangan dan Ukuran atau di *RAB Detail*.', 'Bandingkan jumlah sekarang dengan jumlah setelah diringkas.', 'Tekan tombol Ringkas untuk menjalankannya.'],
      logic: ['Pembesian, amplas, alkali, serta pecahan kuda-kuda dan parapet dipindahkan ke baris utamanya.', 'Harga baris yang dipindahkan ikut masuk ke harga satuan baris utamanya.', 'Baris yang sudah punya rincian modal tidak ikut diringkas.'],
      kw: 'gabung besi beton pembesian sederhana', rel: ['detail', 'saran'],
    }],
    ['kebutuhan', 'Kebutuhan Material', 'Jumlah bata, semen, besi, dan bahan lain dari denah, per ruangan dan total.', {
      how: ['Tekan *Kebutuhan Material* di samping tombol Pakai ke lembar RAB.', 'Pilih bahan dinding: hebel, bata merah, atau batako.'],
      num: [['Hebel', '8,75 buah per m²'], ['Bata merah', '70 buah per m²'], ['Batako', '12,5 buah per m²']],
      logic: ['Dinding bersama dihitung sekali. Parapet dan dinding kuda-kuda ikut dijumlah.'],
      kw: 'bata semen bahan jumlah buah', rel: ['belanja'],
    }],
  ]),
  ...list('app-lembar', [
    ['lembar', 'Mengisi lembar RAB', 'Tabel seperti Excel: uraian, volume, satuan, harga satuan, dan total yang dihitung sendiri.', {
      how: ['Tekan *Bagian Pekerjaan* untuk judul besar, misalnya Pekerjaan Dinding.', 'Tekan *Item Pekerjaan* untuk menambah baris.', 'Ketik uraian, volume, satuan, dan harga satuan.'],
      calc: ['Total = volume × harga satuan'],
      logic: ['Nomor dan subtotal tiap Bagian dibuat otomatis.', 'Setiap ketikan tersimpan sendiri. Tombol *Simpan* menandai versi tersimpan dan memasukkan harganya ke Pustaka Harga.', 'Kolom cari di atas lembar hanya menyaring tampilan. Total tidak berubah.'],
      kw: 'tabel baris excel isi item bagian catatan nomor subtotal', rel: ['menu-baris', 'volume', 'tab'],
    }],
    ['menu-baris', 'Menu baris: sisip, duplikat, pindah, hapus', 'Tombol titik tiga di ujung baris berisi semua tindakan untuk baris itu.', {
      logic: ['*Duplikat beserta isinya* pada judul Bagian menyalin seluruh pekerjaan di dalamnya.', 'Baris juga bisa dipindah dengan menyeret pegangan di sebelah kiri nomor.', 'Menghapus Bagian beserta isinya menampilkan daftar pekerjaannya lebih dulu, dengan peringatan bila sudah ada harga.'],
      note: ['Menghapus Bagian beserta isinya tidak bisa dibatalkan.'],
      kw: 'titik tiga sisip insert copy hapus delete geser seret', rel: ['lembar'],
    }],
    ['volume', 'Volume otomatis dan manual', 'Tanda kecil di kolom Volume menunjukkan asal angkanya.', {
      logic: ['Petir kuning: volume mengikuti denah dan berubah sendiri saat denah diubah.', 'Pensil: volume diketik sendiri dan tidak ditimpa. Kembalikan ke otomatis lewat menu baris.', 'Latar kuning: angkanya jauh dari hitungan denah, atau baru saja diperbarui.', 'Arahkan kursor ke angkanya untuk melihat rumus dan volume sebelumnya.'],
      note: ['Uraian yang dikenali, misalnya plesteran dalam m², langsung terisi dari denah. Tulis nama ruangan atau lt.2 di uraiannya untuk membatasi hitungan.'],
      kw: 'petir pensil otomatis ketik rumus', rel: ['update', 'satuan'],
    }],
    ['satuan', 'Mengganti satuan', 'Mengganti satuan baris dan sekaligus menghitung ulang volume serta harganya.', {
      how: ['Klik kolom Satuan, lalu pilih atau ketik satuan yang baru.'],
      logic: ['Bila ukurannya ada di uraian, volume dikonversi. Pagar 4,5 × 2,5 m sebesar 11,25 m2 menjadi 4,5 m\'.', 'Bila ada harga lama untuk satuan baru, harga itu dipakai. Bila tidak ada, harga satuannya dihitung supaya jumlahnya tetap.', 'Bila tidak bisa dikonversi, misalnya ke ls, volume menjadi 1 dan jumlahnya tetap.', 'Kembali ke satuan awal mengembalikan volume dan harga semula.', 'Satuan barang hitungan seperti bh, unit, set, dan titik dianggap berjumlah sama.'],
      calc: ['Volume baru = volume lama × isi satuan', 'Harga satuan baru = jumlah lama ÷ volume baru', 'Contoh: 11,25 m2 ÷ tinggi 2,5 m = 4,5 m\''],
      kw: 'unit konversi m2 m ls ubah nominal', rel: ['riwayat', 'volume'],
    }],
    ['detail', 'RAB Detail', 'Melihat isi tiap pekerjaan, misalnya pembesian di dalam beton, tanpa memecah baris penawaran.', {
      how: ['Buka menu garis tiga di kanan atas, lalu pilih *RAB Detail*.', 'Klik sebuah pekerjaan untuk membuka rinciannya.', 'Tekan *Buka di Lembar RAB* untuk mengisi harganya.'],
      logic: ['Yang tampil adalah volume rincian dan total pekerjaannya. Harga satuan hanya diisi di lembar RAB.', 'Rincian yang masih berupa baris sendiri di lembar ikut dijumlahkan ke pekerjaan induknya di halaman ini.'],
      kw: 'rincian pembesian besi kuda parapet amplas isi pekerjaan', rel: ['saran', 'ringkas'],
    }],
    ['tab', 'Tab lembar', 'Membagi satu RAB menjadi beberapa lembar, misalnya Tahap 1 dan Tahap 2.', {
      how: ['Tekan *Tambah Tab* di atas lembar dan beri nama.', 'Tekan panah kecil di tab untuk mengganti nama atau menghapusnya.'],
      logic: ['Rekap menjumlahkan semua tab.', 'Di Excel penawaran, tiap tab menjadi satu sheet.'],
      kw: 'sheet tahap pisah lembar', rel: ['lembar', 'unduh'],
    }],
    ['stabilo', 'Warna baris', 'Titik warna di kiri uraian menandai seberapa pasti baris itu.', {
      num: [['Hijau', 'Fix'], ['Kuning', 'Perkiraan'], ['Merah', 'Cek Harga']],
      how: ['Klik titik warna untuk mengganti statusnya.'],
      logic: ['Baris yang harganya diisi dari RAB lama otomatis berwarna merah, supaya diperiksa dulu.', 'Warna tidak ikut ke penawaran klien.'],
      kw: 'stabilo merah kuning hijau cek harga tanda highlight', rel: ['isi-lama'],
    }],
    ['fase', 'Fase GudanKu dan Co-Pilot Checklist', 'Menghubungkan baris RAB dengan tahap kerja di GudanKu dan mencari pekerjaan yang belum dianggarkan.', {
      how: ['Pilih *Tampilkan Kolom Fase* di menu garis tiga untuk memeriksa atau mengganti fasenya.', 'Pilih *Co-Pilot Checklist*, lalu pilih fasenya.', 'Tekan *Masukkan ke RAB* pada pekerjaan yang kurang.'],
      logic: ['Fase ditebak dari uraian pekerjaan. Koreksi hanya bila tebakannya salah.', 'Fase dipakai oleh daftar belanja dan *Kontrol Budget*.'],
      kw: 'progres tahap checklist copilot gudangku', rel: ['budget'],
    }],
  ]),
  ...list('app-harga', [
    ['isi-lama', 'Isi harga dari RAB lama', 'Mengisi semua baris Rp. 0 sekaligus dengan harga terakhir dari proyek terakhir di Excel RAB lama.', {
      how: ['Impor Excel RAB lama lebih dulu, cukup sekali.', 'Tekan *Isi harga RAB lama* di atas lembar.', 'Periksa harga dan asalnya, hapus centang yang tidak cocok.', 'Tekan tombol Isi.'],
      logic: ['Nama pekerjaan dicocokkan menurut artinya, jadi "Pasangan dinding bata ringan" cocok dengan "pasang dinding Hebel".', 'Bila ada di beberapa proyek, yang dipakai proyek dengan tanggal terbaru.', 'Baris yang sudah punya harga tidak diubah.', 'Asal harga ditulis kecil di bawah harganya, dan barisnya ditandai Cek Harga.', 'Pekerjaan bertanda (oleh pemilik) tetap Rp. 0.'],
      note: ['Keterangan *ongkos pasang saja* berarti harga itu belum termasuk barangnya. Tambahkan harga barang bila Anda yang membeli.'],
      kw: 'harga kosong nol otomatis proyek terakhir excel lama', rel: ['impor', 'riwayat', 'stabilo'],
    }],
    ['riwayat', 'Riwayat harga saat mengisi harga satuan', 'Daftar harga pekerjaan yang sama dari proyek lain, tampil saat kolom Harga Satuan diklik.', {
      how: ['Klik kolom Harga Satuan.', 'Pilih salah satu harga, atau ketik harga sendiri.'],
      logic: ['Harga yang sedang dipakai disorot hijau dan bertanda *Dipakai*.', 'Yang terbaru di atas. Harga dengan satuan berbeda tampil di bawahnya.', 'Memilih harga bersatuan lain ikut mengganti satuan dan volumenya.', 'Harga yang sama dari versi lain di satu proyek hanya tampil sekali.'],
      note: ['Bila tidak ada yang disorot, harganya diketik sendiri.'],
      kw: 'saran harga history sorot highlight sebelumnya', rel: ['satuan', 'pustaka-harga'],
    }],
    ['impor', 'Impor Excel RAB Lama', 'Memasukkan harga dari file RAB lama ke Pustaka Harga. Tidak membuat RAB baru.', {
      how: ['Buka *Impor Excel RAB Lama* di sidebar.', 'Pilih file .xlsx atau .csv.', 'Isi tahun dan nama proyeknya, lalu periksa barisnya.', 'Tekan tombol Simpan di bawah.'],
      num: [['Kolom wajib', 'Uraian, Satuan, Harga Satuan'], ['Kolom tambahan', 'Proyek, Tanggal, Bagian']],
      logic: ['Bila file punya kolom Proyek, satu file boleh berisi beberapa RAB. Nama dan tahunnya diambil dari kolom itu.', 'Proyek yang sudah pernah diimpor dari file seperti ini dilewati.', 'Baris tanpa volume dan harga dibaca sebagai judul.'],
      note: ['File .xls lama perlu disimpan ulang sebagai .xlsx.', 'Menghapus sebuah impor ikut menghapus harganya dari Pustaka Harga. Harga yang sudah dipakai di RAB tetap.'],
      open: ['Buka Impor Excel', '/rab?aksi=impor'], kw: 'import upload unggah csv xlsx lama', rel: ['isi-lama', 'pustaka-harga'],
    }],
    ['pustaka-harga', 'Pustaka Harga', 'Kumpulan semua harga pekerjaan dari RAB yang disimpan dan Excel yang diimpor.', {
      logic: ['Terisi saat tombol *Simpan* di lembar RAB ditekan, atau saat Excel diimpor.', 'Dipakai untuk saran saat mengetik uraian, riwayat harga, dan Saran RAB.'],
      note: ['Pustaka Harga berisi angka. Pustaka yang sedang Anda baca berisi penjelasan fitur.'],
      open: PRICES, kw: 'daftar harga satuan master pekerjaan database', rel: ['riwayat', 'impor'],
    }],
    ['alat-harga', 'Alat Harga: markup dan pembulatan', 'Menghitung harga jual dari modal, atau membulatkan semua harga ke atas.', {
      how: ['Pilih *Alat Harga* di menu garis tiga.', 'Isi persennya, lalu tekan *Terapkan*. Untuk pembulatan, pilih kelipatan lalu tekan *Bulatkan*.'],
      calc: ['Harga jual = harga modal × (1 + markup)', 'Contoh: Rp. 100.000 × 1,2 = Rp. 120.000'],
      logic: ['Baris yang modalnya masih Rp. 0 dilewati.', '*Duplikat Blok* menyalin semua baris dengan nama blok yang sama, termasuk rincian modalnya.'],
      kw: 'markup persen untung bulat roundup kelipatan blok', rel: ['modal'],
    }],
  ]),
  ...list('app-modal', [
    ['modal', 'Modal Internal (RAP)', 'Lembar yang sama dengan harga modal dan margin. Hanya untuk tim, tidak pernah ikut ke penawaran.', {
      how: ['Buka menu garis tiga, lalu pilih *Modal Internal (RAP)*.', 'Ketik harga modal di Mode Cepat, atau klik ikon di sebelahnya untuk Mode Rinci.', 'Di Mode Rinci, tambahkan material, alat, upah, dan subkon.'],
      calc: ['Margin = (harga jual − harga modal) × volume', 'Margin % = margin ÷ total harga jual'],
      logic: ['Di Mode Rinci, harga modal per satuan = jumlah rincian ÷ volume pekerjaan.', 'Stok sisa proyek dan alat milik sendiri dihitung Rp. 0.'],
      kw: 'rap modal untung laba margin cepat rinci upah subkon', rel: ['lihat-saran', 'rekap'],
    }],
    ['lihat-saran', 'Saran material, alat, dan upah', 'Mengisi rincian modal sebuah pekerjaan dari koefisien, tanpa menghitung satu per satu.', {
      how: ['Tekan ikon lampu di baris pekerjaan.', 'Periksa daftarnya, lalu tekan Pakai pada satu baris atau pakai semuanya.'],
      calc: ['Kebutuhan = koefisien × volume pekerjaan'],
      logic: ['Koefisien diambil dari RAB lama yang sudah dikunci. Bila tidak ada, dari tabel perkiraan AHSP / SNI.'],
      note: ['Koefisien bawaan adalah perkiraan. Periksa dulu sebelum dipakai untuk belanja.'],
      kw: 'koefisien ahsp sni analisa lampu bahan', rel: ['modal', 'aturan'],
    }],
    ['aturan', 'Aturan Saran Item', 'Mengingatkan barang pendukung yang sering terlupa, misalnya nat saat memasang keramik.', {
      how: ['Buka *Aturan Saran Item* di sidebar.', 'Isi kata kunci, barang yang disarankan, dan satuannya.'],
      logic: ['Saat uraian memuat kata kuncinya, RaB.Ku menawarkan barang itu di rincian modal.', 'Hanya pengingat. Tidak ada yang ditambahkan tanpa ditekan.'],
      open: ['Buka Aturan Saran', '/rab?aksi=aturan'], kw: 'companion pendukung nat kata kunci', rel: ['lihat-saran'],
    }],
    ['rekap', 'Rekap: fee, PPN, dan laba', 'Menjumlahkan seluruh pekerjaan menjadi harga akhir untuk klien dan perkiraan laba.', {
      calc: ['Fee = subtotal × persen fee', 'PPN = (subtotal + fee) × persen PPN', 'Grand total = subtotal + fee + PPN', 'Laba bersih = subtotal + fee − (modal + contingency)'],
      logic: ['Fee dan PPN bisa dinyalakan atau dimatikan per versi.', 'PPN adalah titipan pajak, jadi tidak dihitung sebagai laba.', 'Contingency hanya menambah modal internal dan tidak terlihat oleh klien.'],
      kw: 'total pajak ppn jasa kontraktor management contingency laba bersih', rel: ['nego', 'modal'],
    }],
    ['nego', 'Simulasi tawar-menawar', 'Menghitung apa yang aman dipotong saat klien menawar.', {
      how: ['Buka *Rekap & Negosiasi*.', 'Isi harga tawar akhir dari klien.', 'Tekan *Terapkan rekomendasi*, lalu pilih Cara A atau Cara B.'],
      logic: ['Cara A menurunkan harga satuan pekerjaan yang dicentang, dan tidak pernah di bawah modal.', 'Cara B menulis satu baris potongan khusus di rekap.', 'Keduanya tidak dipakai bersamaan.', 'Pekerjaan bermargin tipis dikunci merah supaya tidak ikut dipotong.'],
      note: ['Isi modal lebih dulu. Tanpa modal, margin tidak bisa dinilai.'],
      kw: 'diskon potongan tawar klien cara a cara b', rel: ['rekap'],
    }],
  ]),
  ...list('app-kirim', [
    ['versi', 'Versi dan draft RAB', 'Satu proyek bisa punya beberapa RAB, misalnya Draf Awal dan Setelah Nego.', {
      how: ['Tekan tombol tambah di sebelah nama versi untuk menyalin versi yang sedang dibuka.', 'Pilih nama versi untuk berpindah.', 'Buka *Daftar Versi/Draft RAB* untuk mengganti nama, menghapus, atau menyetujui.'],
      logic: ['Salinan memuat lembar dan denahnya. Mengubah salinan tidak mengubah versi asal.', 'Versi yang Disetujui hanya bisa dibaca. Persetujuannya bisa dibatalkan.', 'Total di Daftar Proyek diambil dari versi yang disetujui.'],
      kw: 'draft revisi salin setujui approve kunci', rel: ['banding', 'addendum'],
    }],
    ['banding', 'Bandingkan dan impor versi', 'Melihat selisih dua versi dan mengambil baris dari versi lain.', {
      how: ['Pilih *Bandingkan & Impor Versi* di menu garis tiga.', 'Pilih versi lama dan versi baru.', 'Centang baris yang mau diambil, atau unduh Excel-nya.'],
      logic: ['Selisih dipisah menurut sebabnya: volume, harga, baris baru, dan baris dihapus.', 'Baris yang diimpor membawa rincian modalnya.', 'Merah berarti harga naik, hijau berarti turun.'],
      kw: 'compare selisih beda versi', rel: ['versi'],
    }],
    ['unduh', 'Unduh Excel dan PDF untuk klien', 'Penawaran yang aman dikirim: tanpa modal, margin, atau stok.', {
      how: ['Tekan *Download* di lembar RAB.', 'Pilih *Download ke Excel*, *Download ke PDF*, atau *PDF Penawaran Klien*.'],
      logic: ['Sebelum file dibuat, isinya diperiksa supaya angka modal tidak ikut.', 'Excel memuat satu sheet untuk tiap tab.'],
      kw: 'download export ekspor cetak print kirim', rel: ['penawaran', 'tab'],
    }],
    ['penawaran', 'PDF Penawaran Klien', 'Surat penawaran lengkap dengan kop, gambar 3D, ringkasan biaya, termin, dan tanda tangan.', {
      how: ['Pilih *PDF Penawaran Klien* di *Download*.', 'Isi kop surat dan tujuannya.', 'Pilih gambar rumah atau unggah *Foto sendiri*.', 'Atur termin sampai jumlahnya 100%.'],
      logic: ['Pilih *Ringkas per Bagian* atau *Dengan lampiran rincian*.', 'Isian kop tersimpan untuk penawaran berikutnya di versi itu.', 'Bila denah masih punya peringatan, muncul pemberitahuan. Unduhan tetap bisa dilanjutkan.'],
      note: ['Bila jumlah termin bukan 100%, PDF belum bisa dibuat.'],
      kw: 'surat kop logo termin pembayaran tanda tangan rekening', rel: ['unduh'],
    }],
    ['tautan', 'Tautan 3D untuk klien', 'Halaman untuk melihat rumah dalam 3D tanpa akun, tanpa harga dan tanpa isi RAB.', {
      how: ['Tekan *Bagikan* di atas lembar, lalu pilih *Tautan 3D klien*.', 'Pilih Public, Limited, atau Restricted.', 'Salin tautannya dan kirim.'],
      logic: ['Public: satu tautan untuk siapa pun yang memilikinya.', 'Limited: tautan per orang dengan batas waktu, terkunci di perangkat yang pertama membukanya.', 'Restricted: semua tautan proyek ditutup.', 'Perubahan izin berlaku langsung. Halaman yang sedang terbuka tertutup dalam sekitar 20 detik.'],
      kw: 'share link lihat klien public limited restricted', rel: ['bagikan'],
    }],
  ]),
  ...list('app-jalan', [
    ['belanja', 'Menu Belanja', 'Semua bahan dari denah dalam kemasan toko, dibagi lima tahap.', {
      how: ['Pilih *Menu Belanja* di menu garis tiga.', 'Isi harga, atau tekan *Masukkan daftar harga* untuk menempel daftar dari WhatsApp atau Excel.', 'Tekan *Excel untuk toko* untuk meminta harga, atau *Unduh Excel* untuk versi lengkap.'],
      calc: ['Jumlah beli = kebutuhan × (1 + cadangan) ÷ isi kemasan, dibulatkan ke atas'],
      num: [['Cadangan kabel dan pipa', '10%'], ['Cadangan dos dan keramik dinding', '5%'], ['Semen', 'sak 50 kg'], ['Keramik lantai', 'dus 1,44 m²'], ['Kabel NYM', 'rol 50 m'], ['Pipa', 'batang 4 m']],
      logic: ['Harga diambil dari isian Anda, lalu barang GudanKu yang cocok, lalu rincian modal.', 'Harga kosong atau lebih dari 6 bulan ditandai merah.', 'Jumlah yang diganti bisa dikembalikan dengan tombol *Hitungan*.', 'Nomor barang sama dengan nomor di Gambar Kerja.'],
      kw: 'beli toko material bahan kemasan excel whatsapp tahap', rel: ['jadwal', 'kebutuhan'],
    }],
    ['jadwal', 'Jadwal & Stok', 'Daftar belanja dari rincian modal, dikurangi stok gudang, dengan batas tanggal pesan.', {
      how: ['Buka *Menu Belanja*, lalu tab *Jadwal & Stok*.', 'Centang barang yang sudah dibeli.'],
      calc: ['Batas pesan = tanggal mulai fase − lama pesan'],
      logic: ['Hanya material dari Mode Rinci yang muncul di sini.', 'Yang lewat batas pesan ditandai terlambat.'],
      kw: 'stok gudang terlambat pesan lead time', rel: ['belanja', 'modal'],
    }],
    ['budget', 'Kontrol Budget', 'Membandingkan modal tiap fase dengan material yang sudah dipakai di GudanKu.', {
      num: [['Waspada', 'mulai 80%'], ['Lewat', 'di atas 100%']],
      logic: ['Pemakaian dibaca dari transaksi GudanKu untuk proyek dan fase yang sama.', 'Fase tanpa modal dan tanpa pemakaian tidak ditampilkan.'],
      note: ['Masih Beta. Upah belum ikut dibandingkan.'],
      kw: 'anggaran realisasi pemakaian boros', rel: ['fase', 'modal'],
    }],
    ['addendum', 'Addendum: pekerjaan tambah dan kurang', 'Mencatat perubahan setelah kontrak disetujui tanpa mengubah RAB awal.', {
      how: ['Buka *Addendum (CCO)* di versi yang sudah disetujui.', 'Isi judulnya, lalu tekan *Buat Addendum*.', 'Tambahkan pekerjaan sebagai tambah atau kurang, lalu tekan *Catat*.', 'Tekan *Setujui Addendum* setelah klien setuju.'],
      calc: ['Nilai kontrak baru = nilai awal + pekerjaan tambah − pekerjaan kurang'],
      kw: 'cco perubahan kontrak tambah kurang', rel: ['versi'],
    }],
  ]),
  ...list('app-atur', [
    ['bagikan', 'Bagikan dan kerja bersama', 'Mengatur siapa yang bisa melihat atau mengubah sebuah proyek, dan melihat perubahan mereka langsung.', {
      how: ['Tekan *Bagikan* di atas lembar.', 'Isi email yang diundang dan pilih izinnya.', 'Kirim pemberitahuannya lewat *WhatsApp* atau *Email*.'],
      logic: ['Kursor dan perubahan orang lain terlihat langsung di lembar dan DWG Editor.', 'Klik foto seseorang untuk mengikuti pandangannya.', 'Undo hanya membatalkan perubahan Anda sendiri.', 'Izin berlaku untuk semua versi RAB dan denah proyek itu.'],
      note: ['Orang yang diundang perlu akun Staff RaB.Ku.'],
      kw: 'share undang live kolaborasi kursor figma izin', rel: ['akses', 'tautan'],
    }],
    ['akses', 'Akses proyek: Public, Limited, Restricted', 'Batas siapa saja di tim yang bisa membuka proyek, per proyek atau per Pemilik Rumah.', {
      num: [['Public', 'Admin dan semua Staff RaB.Ku'], ['Limited', 'Admin dan email yang diundang'], ['Restricted', 'Hanya Admin']],
      logic: ['Bila proyek dan pemiliknya berbeda aturan, yang paling ketat berlaku.', 'Proyek Restricted hilang dari perangkat Staff.', 'Proyek buatan Staff selalu Public.'],
      kw: 'permission izin staff admin owner role', rel: ['bagikan'],
    }],
    ['role', 'Siapa bisa membuka RaB.Ku', 'RaB.Ku, GudanKu, dan KasKu memakai satu akun dengan hak yang berbeda.', {
      num: [['Admin dan Owner', 'Semua aplikasi'], ['Staff RaB.Ku', 'Hanya RaB.Ku'], ['Staff KasKu', 'Hanya KasKu'], ['Staff Gudang dan Mandor', 'Hanya GudanKu']],
      logic: ['Akun dibuat oleh Admin di Settings, *Daftar Pengguna*.', 'RaB.Ku hanya membaca data GudanKu, kecuali proyek dan barang baru.'],
      open: ['Buka Settings', '/settings'], kw: 'akun pengguna login hak role', rel: ['akses'],
    }],
    ['tampilan', 'Tampilan: tema, font, dan skala', 'Menyesuaikan RaB.Ku dengan layar dan mata Anda. Tersimpan per perangkat.', {
      how: ['Buka Settings, lalu *Pengaturan Aplikasi*.', 'Pilih tema, ukuran font, kontras, dan skala UI.'],
      num: [['Skala UI', 'Otomatis, atau 75 sampai 100%'], ['Kontras', 'Normal, Tinggi, Maksimal']],
      logic: ['Di monitor ultrawide, sidebar menjadi bar menu di atas.', 'Di layar lain, sidebar dibuka lewat tombol di kiri atas.'],
      open: ['Buka Settings', '/settings'], kw: 'mode malam gelap dark siang font zoom kontras sidebar', rel: ['master'],
    }],
    ['master', 'Master Data', 'Ukuran struktur, simbol finishing, desain pintu dan keramik, serta spesifikasi material untuk semua proyek.', {
      logic: ['*Master Ukuran Struktur* mengisi ukuran kolom, balok, dan sloof di DWG Editor.', '*Master Spesifikasi Material* menentukan jumlah genteng, dus, dan batang.', 'Mengubah ukuran material membuat versi baru dengan tanggal berlaku, jadi RAB lama tetap.'],
      note: ['Ukuran bawaan adalah contoh pasaran. Periksa dengan barang yang dipakai.'],
      open: ['Buka Settings', '/settings'], kw: 'template ukuran keramik genteng pintu spesifikasi', rel: ['tampilan'],
    }],
    ['offline', 'Bekerja tanpa internet', 'Data disimpan di perangkat dulu, lalu dikirim saat internet kembali.', {
      logic: ['Tanda di bar atas menunjukkan status online dan apakah perubahan sudah tersimpan.', 'Perubahan saat offline digabung dengan perubahan orang lain, tidak saling menimpa.'],
      note: ['Jangan menghapus data browser sebelum perubahan offline terkirim.'],
      kw: 'online sinkron simpan sync koneksi', rel: ['bagikan'],
    }],
  ]),
];
