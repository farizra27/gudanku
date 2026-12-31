'use client';
/** Tutorial singkat Editor DWG: daftar vertikal per kelompok, tiap baris = satu cara pakai dengan tombol pintasnya. */
import React from 'react';
import { BookOpen, BoxSelect, Calculator, ClipboardPaste, Copy, Crosshair, DoorOpen, Eye, Footprints, GraduationCap, Grid3x3, Group as GroupIcon, Hand, LandPlot, Magnet, MousePointerClick, Move3d, PanelsTopLeft, Plus, RefreshCw, Ruler, RotateCw, Scissors, Search, SquareDashedMousePointer, SquareSplitHorizontal, Trash2, Undo2, X, ZoomIn } from 'lucide-react';

/** Teks di antara | menjadi tombol keyboard; sisanya gerakan mouse atau jari. */
interface Tip {
  icon: React.ReactNode;
  title: string;
  text: string;
  /** Kombinasi di komputer & di HP; kosong = lewat menu saja. */
  pc?: string[];
  hp?: string[];
}
interface Group {
  name: string;
  tips: Tip[];
}

const KEY = new Set(['Ctrl', 'Shift', 'X', 'N', 'C', 'V', 'Z', 'Y', 'W', 'A', 'S', 'D', 'Q', 'E', 'G', 'K', 'U', 'Esc', '↑', '↓', '←', '→']);

const plan = (stepCm: number): Group[] => [
  {
    name: 'Melihat denah',
    tips: [
      { icon: <Hand />, title: 'Geser denah', text: 'Pindahkan pandangan tanpa mengubah denah.', pc: ['Scroll'], hp: ['Seret 1 jari'] },
      { icon: <ZoomIn />, title: 'Perbesar dan perkecil', text: 'Denah membesar ke arah yang ditunjuk.', pc: ['Ctrl', 'Scroll'], hp: ['Cubit 2 jari'] },
      { icon: <RotateCw />, title: 'Putar denah', text: 'Bebas 360°. Klik kompas untuk kembali ke 0°.', pc: ['Ctrl', 'Seret'], hp: ['Isi derajat di kompas'] },
      { icon: <Eye />, title: 'Tampilan Normal', text: 'Matikan semua filter dan layer sekaligus.', pc: ['N'], hp: ['Ikon mata'] },
    ],
  },
  {
    name: 'Ruangan',
    tips: [
      { icon: <SquareDashedMousePointer />, title: 'Tambah ruangan', text: 'Pilih Tambah Ruangan, lalu tarik kotak seukuran ruangan.', pc: ['Klik', 'Seret'], hp: ['Sentuh', 'Seret'] },
      { icon: <BoxSelect />, title: 'Ruangan persegi', text: 'Panjang dan lebarnya dibuat sama selama kotak ditarik.', pc: ['Shift', 'Seret'] },
      { icon: <MousePointerClick />, title: 'Ubah atau pindahkan ruangan', text: 'Klik untuk memunculkan titik sudut dan tombol Edit, seret untuk memindahkan.', pc: ['Klik'], hp: ['Ketuk'] },
      { icon: <BoxSelect />, title: 'Pilih beberapa ruangan', text: 'Atur elevasi banyak ruangan sekaligus.', pc: ['Shift', 'Klik ruangan'] },
      { icon: <Plus />, title: 'Tambah titik sudut', text: 'Pilih ruangannya dulu, lalu klik di dindingnya. Di HP lewat Edit Ruangan, Tambah Dots.', pc: ['X', 'Klik dinding'], hp: ['Tambah Dots'] },
      { icon: <Trash2 />, title: 'Hapus titik sudut', text: 'Klik titiknya. Ruangan tetap punya paling sedikit 3 titik.', pc: ['X', 'Klik titik'], hp: ['Hapus Dots'] },
      { icon: <Move3d />, title: 'Geser banyak dots bersama', text: 'Pilih dots ruangan, tanah, atau dinding, lalu tarik salah satunya. Di HP: Edit Struktur, Ruangan, Pilih Dots.', pc: ['Shift', 'Klik dots'], hp: ['Pilih Dots'] },
      { icon: <MousePointerClick />, title: 'Grup jendela', text: 'Pilih beberapa jendela di dinding yang sama, tekan Jadikan grup, lalu isi jarak antar jendela (cm, boleh minus).', pc: ['Shift', 'Klik jendela'], hp: ['Pilih banyak jendela'] },
      { icon: <SquareSplitHorizontal />, title: 'Jendela kustom', text: 'Bukaan & Pagar, Jendela, Edit, Model: Kustom. Klik satu kaca untuk mengatur ukuran dan jenis bukaannya.' },
      { icon: <PanelsTopLeft />, title: 'Desainer Panel', text: 'Untuk pagar, pintu, dan pintu garasi: Bukaan & Pagar, Edit, Desain panel. Klik satu bagian untuk mengatur isian dan bahannya, seret bulatan putih untuk menggeser pembaginya.' },
      { icon: <PanelsTopLeft />, title: 'Tali air dan bevel', text: 'Di Desain panel, pilih bagian berisi Plat / panel solid, lalu atur Tali air & bevel: Pola untuk garis berulang, atau Garis bebas untuk menyeret dots sendiri. Tersedia juga contoh pintu bertali air.' },
      { icon: <PanelsTopLeft />, title: 'Bentuk rangka dan cutting laser', text: 'Di Desain panel, tekan Atur bentuk rangka (dots) untuk membuat sisi atas miring, lengkung, atau bebas. Untuk plat bermotif, pilih isian Cutting laser lalu tentukan motif, ukuran, dan tebal platnya.' },
      { icon: <DoorOpen />, title: 'Posisi pisah daun', text: 'Pintu geser, double swing, dan lipat: Bukaan & Pagar, Edit, lalu isi lebar daun kiri atau kanan. Daun lainnya menyesuaikan.' },
      { icon: <Grid3x3 />, title: 'Keramik dari gambar', text: 'Edit Ruangan, Lantai & Plafon, lalu Input Design. Pilih gambar JPG atau PNG satu keping, isi ukuran dan tipenya (keramik, granit, marmer, dan lainnya). Desainnya tampil di lantai 3D dan bisa dipakai lagi di ruangan atau Area lain. Daftarnya ada di Settings, Master Data, Desain Keramik.' },
      { icon: <Grid3x3 />, title: 'Keramik universal', text: 'Finishing, Keramik: satu motif untuk semua lantai dan satu untuk dinding kamar mandi. Ikon rantai memutus satu ruangan supaya bisa memakai motif sendiri. Permukaan Glossy, Satin, Matt, atau Timbul menentukan pantulan cahayanya di Realistis.' },
      { icon: <DoorOpen />, title: 'Pintu dan pagar dari proyek lain', text: 'Bukaan & Pagar hanya menampilkan yang terpasang di proyek ini. Yang belum dipasang dan yang dipakai proyek lain ada di dropdown di bawah setiap tab. Tekan Pakai untuk menyalinnya ke proyek ini.' },
      { icon: <DoorOpen />, title: 'Warna daun dan kusen', text: 'Pintu, pintu garasi, dan jendela: Bukaan & Pagar, Edit, lalu isi Warna kusen dan Warna daun. Warna daun yang kosong ikut warna kusen.' },
      { icon: <DoorOpen />, title: 'Gagang pintu', text: 'Finishing, Gagang/Handle Pintu: nyalakan universal untuk semua pintu, lalu putus pintu yang ingin berbeda. Bisa juga dari kartu pintunya.' },
      { icon: <SquareSplitHorizontal />, title: 'Ganti jenis dinding', text: 'Berurutan: Luar, Dempet Ruang, Dempet Tetangga, Sisi Terbuka, Tanpa Dinding.', pc: ['Shift', 'Klik dinding'] },
      { icon: <Hand />, title: 'Pasang pintu, jendela, atau pagar', text: 'Bukaan & Pagar: seret kartunya ke dinding, di denah atau 3D. Kotak hijau menunjukkan letaknya.', pc: ['Seret kartu'], hp: ['Seret titik-titik di kartu'] },
      { icon: <DoorOpen />, title: 'Geser pintu dan jendela', text: `Seret di sepanjang dinding, per ${stepCm} cm. Klik untuk membalik arah bukanya.`, pc: ['Seret'], hp: ['Seret'] },
      { icon: <DoorOpen />, title: 'Pintu garasi di lantai landai', text: 'Kaki pintu garasi turun sendiri mengikuti lantai dan tingginya bertambah, jadi ambang atasnya tetap sejajar. Klik pintunya untuk mengisi elevasi sendiri.' },
      { icon: <Move3d />, title: 'Elevasi trap', text: 'Tab Tangga, buka trapnya: isi elevasi kaki trap. Matikan Menempel ke Ruangan supaya trap berdiri bebas dari ±0,00.' },
      { icon: <Move3d />, title: 'Tukar urutan tangga', text: 'Tab Tangga: seret pegangan di kiri baris untuk memindahkan anak tangga atau bordes. Bordes bisa datar atau naik.', pc: ['Seret'], hp: ['Seret'] },
      { icon: <RefreshCw />, title: 'Balik arah naik tangga', text: 'Tab Tangga, Balik arah naik. Ujung bawah dan atas bertukar tanpa mengubah bentuk dan letaknya.', pc: ['Tab Tangga'], hp: ['Tab Tangga'] },
      { icon: <BoxSelect />, title: 'Edit Dak Lantai', text: 'Mode & Layer, Tampilan Elemen, Dak Lantai. Klik ruangannya, lalu geser dots ungu; dots menempel ke sudut ruangan.', pc: ['Seret'], hp: ['Seret'] },
      { icon: <Footprints />, title: 'Pasang tangga', text: 'Buka tab Tangga, pilih bentuknya, lalu klik letaknya di denah.' },
    ],
  },
  {
    name: 'Pilihan dan grup ruangan',
    tips: [
      { icon: <MousePointerClick />, title: 'Pilih beberapa ruangan', text: 'Geser, putar, dan atur bersama tanpa membuat grup: tarik salah satunya, tarik lingkaran putar, atau buka Setelan.', pc: ['Shift', 'Klik ruangan'], hp: ['Tab Grup', 'Pilih di denah'] },
      { icon: <Move3d />, title: 'Geser dengan tombol panah', text: 'Untuk satu ruangan, beberapa ruangan, grup, dots terpilih, tangga, dan tanah. Sekali tekan 5 cm; dengan Shift 50 cm, dengan Ctrl 1 cm.', pc: ['↑', '↓', '←', '→'] },
      { icon: <GroupIcon />, title: 'Jadikan grup', text: 'Supaya ruangan yang dipilih tetap menjadi satu kesatuan saat diklik lagi.', pc: ['Ctrl', 'G'], hp: ['Tab Grup'] },
      { icon: <Move3d />, title: 'Geser seluruh grup', text: 'Tarik salah satu ruangannya. Isi ruangan dan strukturnya ikut.', pc: ['Seret'], hp: ['Tahan', 'Seret'] },
      { icon: <RotateCw />, title: 'Putar seluruh grup', text: 'Tarik lingkaran putar di atas grup, atau ketik sudutnya. Shift untuk kelipatan 15°.', pc: ['Seret'], hp: ['Seret'] },
      { icon: <Crosshair />, title: 'Pindahkan anchor', text: 'Anchor adalah titik putar grup. Klik dua kali untuk kembali ke tengah.', pc: ['Seret anchor'], hp: ['Seret anchor'] },
      { icon: <MousePointerClick />, title: 'Ubah satu ruangan di dalam grup', text: 'Grupnya tetap ada; setelan yang diubah sendiri diputus dari grup.', pc: ['Klik dua kali'], hp: ['Ketuk dua kali'] },
    ],
  },
  {
    name: 'Potong garis dan tanah',
    tips: [
      { icon: <Scissors />, title: 'Potong ruangan dengan garis', text: 'Edit Struktur, Ruangan, Potong Garis. Tarik garis miring melewati ruangan, pilih bagian yang disimpan, lalu Potong.', pc: ['Seret'], hp: ['Seret'] },
      { icon: <LandPlot />, title: 'Ikuti batas tanah', text: 'Selama Potong Garis aktif, klik satu sisi tanah untuk memotong bangunan sejajar sisi itu.', pc: ['Klik sisi tanah'], hp: ['Ketuk sisi tanah'] },
      { icon: <RefreshCw />, title: 'Garis miring yang tepat', text: 'Sudut garis terkunci di kelipatan 15°.', pc: ['Shift', 'Seret'] },
      { icon: <RotateCw />, title: 'Sesuaikan arah fasad', text: 'Tab Luas Tanah, Fasad menghadap. Putar kompas: denah tetap, hanya arah utaranya yang berubah. Putar denah: semua lantai dan tanahnya ikut berputar.' },
      { icon: <LandPlot />, title: 'Tanah di atas atau di bawah denah', text: 'Klik ruangan atau tanah, lalu tekan tombol melayang Bring to Top atau Bring Backward di sampingnya. Ada juga di tab Luas Tanah, Tampilan.' },
      { icon: <Magnet />, title: 'Tempelkan ruangan ke tanah', text: 'Seret ruangan atau titik sudutnya mendekati sisi tanah. Bisa dimatikan per bidang tanah.', pc: ['Seret'], hp: ['Seret'] },
      { icon: <Magnet />, title: 'Tempelkan taman dan kolam', text: 'Seret rumput, paving, pot, atau kolam ke dekat dinding, Area, atau elemen taman lain. Sisi dan sudutnya menempel, ditandai garis kuning. Tahan Shift untuk menggeser bebas.', pc: ['Seret', 'Shift = bebas'], hp: ['Seret'] },
      { icon: <LandPlot />, title: 'Dinding dan struktur tanah', text: 'Tab Luas Tanah: Penempatan dan tinggi dinding tanah, Struktur tanah, Hubungkan ke ruangan, dan Cat dinding tanah. Tombol Edit struktur di denah untuk menggeser, menambah, mengubah ukuran, atau menghapus satu kolom, sloof, balok, atau pondasi.', pc: ['Tab Luas Tanah'], hp: ['Tab Luas Tanah'] },
    ],
  },
  {
    name: 'Salin dan batalkan',
    tips: [
      { icon: <Copy />, title: 'Salin ruangan', text: 'Pilih ruangannya dulu. Bisa ditempel di lantai lain.', pc: ['Ctrl', 'C'] },
      { icon: <ClipboardPaste />, title: 'Tempel', text: 'Hasilnya muncul di posisi kursor.', pc: ['Ctrl', 'V'], hp: ['Tahan di kanvas'] },
      { icon: <Copy />, title: 'Salin ukuran ruangan', text: 'Klik ruangan, ikon penggaris, Salin Ukuran. Klik ruangan lain, lalu Tempel Ukuran. Bentuk yang bukan 4 sisi ikut tersalin.', pc: ['Ikon penggaris'], hp: ['Ikon penggaris'] },
      { icon: <Undo2 />, title: 'Batalkan', text: 'Kembali satu langkah. Ctrl + Y untuk mengulanginya.', pc: ['Ctrl', 'Z'] },
      { icon: <X />, title: 'Keluar dari alat', text: 'Menutup alat yang sedang aktif.', pc: ['Esc'] },
    ],
  },
  {
    name: 'Ukur jarak',
    tips: [
      { icon: <Ruler />, title: 'Ukur dinding dan kolom', text: 'Klik objek pertama, lalu objek kedua. Berlaku untuk dinding, kolom, dinding tambahan, dan sisi tanah.', pc: ['U'], hp: ['Ikon penggaris'] },
      { icon: <MousePointerClick />, title: 'As atau muka dalam', text: 'Pilih di panel Ukur jarak, untuk ukuran berikutnya atau untuk tiap ujung ukuran yang sudah ada.' },
      { icon: <Copy />, title: 'Bandingkan beberapa ukuran', text: 'Ukur beberapa sisi. Tekan nomor satu ukuran untuk menjadikannya patokan; selisih ukuran lain langsung tertulis.', pc: ['Klik nomor'], hp: ['Ketuk nomor'] },
      { icon: <Move3d />, title: 'Geser garis ukur', text: 'Tarik label angkanya ke samping bila menutupi gambar.', pc: ['Seret label'], hp: ['Seret label'] },
    ],
  },
  {
    name: 'Kalkulator',
    tips: [
      { icon: <Calculator />, title: 'Buka kalkulator', text: 'Ketik rumus dengan satuan, misalnya 3,5 m × 4 + 120 cm atau 12% dari 293 m².', pc: ['K'], hp: ['Ikon kalkulator'] },
      { icon: <MousePointerClick />, title: 'Ambil angka dari denah', text: 'Pilih Luas, Keliling, atau Panjang sisi di kalkulator, lalu klik objeknya. Beberapa objek langsung dijumlah.', pc: ['Klik objek'], hp: ['Ketuk objek'] },
      { icon: <ClipboardPaste />, title: 'Isi hasil ke isian', text: 'Klik isian angkanya dulu, lalu tombol Isi di kalkulator. Satuannya disesuaikan sendiri.', pc: ['Tombol Isi'], hp: ['Tombol Isi'] },
    ],
  },
  {
    name: 'Alat lain',
    tips: [
      { icon: <Search />, title: 'Cari di denah', text: 'Tab Cari menemukan ruangan, bukaan, atau alat, lalu membawa Anda ke letaknya.' },
      { icon: <PanelsTopLeft />, title: 'Tampilkan layer tertentu', text: 'Mode & Layer: sloof, kolom, balok, plint, listrik, pipa, dan besi.' },
    ],
  },
];

const space: Group[] = [
  {
    name: 'Bergerak di 3D',
    tips: [
      { icon: <Move3d />, title: 'Maju, mundur, kiri, kanan', text: 'Tahan Shift untuk bergerak lebih cepat.', pc: ['W', 'A', 'S', 'D'], hp: ['Analog kanan'] },
      { icon: <Move3d />, title: 'Turun dan naik', text: 'Ubah tinggi pandangan.', pc: ['Q', 'E'] },
      { icon: <RotateCw />, title: 'Putar pandangan', text: 'Tahan roda mouse atau klik kanan, lalu gerakkan.', pc: ['Klik kanan', 'Seret'], hp: ['Analog kiri'] },
      { icon: <ZoomIn />, title: 'Mendekat dan menjauh', text: 'Searah pandangan.', pc: ['Scroll'] },
      { icon: <MousePointerClick />, title: 'Pilih ruangan', text: 'Klik lantainya untuk membuka Edit Ruangan.', pc: ['Klik lantai'], hp: ['Ketuk lantai'] },
    ],
  },
];

export function Keys({ list }: { list: string[] }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1">
      {list.map((k, i) => (
        <React.Fragment key={k}>
          {i > 0 && !(KEY.has(k) && KEY.has(list[i - 1]) && k.length === 1 && list[i - 1].length === 1) && <span className="text-[0.6875rem] text-slate-500" aria-hidden>+</span>}
          {KEY.has(k) ? (
            <kbd className="grid h-6 min-w-6 place-items-center rounded-[5px] border border-slate-300 border-b-[3px] bg-white px-1.5 font-sans text-[0.6875rem] font-bold leading-none text-slate-900">{k}</kbd>
          ) : (
            <span className="inline-flex h-6 items-center rounded-[5px] bg-slate-100 px-2 text-[0.6875rem] font-semibold text-slate-800">{k}</span>
          )}
        </React.Fragment>
      ))}
    </span>
  );
}

export function HelpPanel({ stepCm, joined, mobile, view3d, onGuide, onClose }: { stepCm: number; /** Jumlah sisi ruangan yang menyatu di lantai ini. */ joined: number; mobile: boolean; view3d: boolean; /** Buka Pustaka (penjelasan lengkap). */ onGuide: () => void; onClose: () => void }) {
  const groups = (view3d ? space : plan(stepCm)).map((g) => ({ ...g, tips: mobile ? g.tips.filter((t) => t.hp || !t.pc) : g.tips })).filter((g) => g.tips.length);
  return (
    <section className={`flex flex-col overflow-hidden rounded-card border border-slate-200 bg-white text-slate-900 shadow-xl ${mobile ? 'max-h-[65vh] w-[min(22rem,calc(100vw-1.5rem))]' : 'max-h-[min(44rem,68vh)] w-[23rem]'}`} aria-label="Tutorial Editor DWG" data-testid="notif-help-panel">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-[#141414] px-3 py-2.5 text-[#fff]">
        <GraduationCap className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <h3 className="min-w-0 flex-1 text-sm font-bold">{view3d ? 'Cara memakai tampilan 3D' : 'Cara memakai Editor DWG'}</h3>
        <button type="button" aria-label="Tutup tutorial" className="grid h-8 w-8 shrink-0 place-items-center rounded-control hover:bg-white/15" onClick={onClose} data-testid="help-close"><X className="h-4 w-4" /></button>
      </header>
      <button type="button" className="flex min-h-[44px] items-center gap-2 border-b border-slate-200 px-3 text-left text-[0.8125rem] font-semibold hover:bg-slate-50" onClick={onGuide} data-testid="help-guide"><BookOpen className="h-4 w-4 shrink-0" aria-hidden /> Penjelasan lengkap ada di Pustaka</button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {groups.map((g) => (
          <section key={g.name} aria-label={g.name}>
            <h4 className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700">{g.name}</h4>
            <ul className="divide-y divide-slate-100">
              {g.tips.map((t) => {
                const keys = mobile ? t.hp : t.pc;
                return (
                  <li key={t.title} className="flex gap-3 px-3 py-2.5" data-testid="help-tip">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-primary/20 text-slate-900 [&_svg]:h-4 [&_svg]:w-4" aria-hidden>{t.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.8125rem] font-bold leading-snug">{t.title}</span>
                      <span className="block text-xs leading-relaxed text-slate-600">{t.text}</span>
                      {keys && <Keys list={keys} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {!view3d && <footer className="border-t border-slate-200 px-3 py-2 text-xs text-slate-600" data-testid="help-joined"><b className="text-slate-900">{joined}</b> sisi ruangan menyatu di lantai ini</footer>}
    </section>
  );
}
