/**
 * Revisi 24 Des: Cari di Editor DWG. Satu daftar berisi fitur & pengaturan serta semua isi denah (ruangan, area, bukaan,
 * tangga, furnitur, lampu, alat listrik, titik pemipaan, vegetasi, catatan) di semua lantai. Klik hasil = dibawa ke tempatnya.
 */
import type { RabSiteModel } from '@/types/rab';
import { allElec, deviceLabel } from './rabElec';
import { FURNITURE_KINDS, FURNITURE_LABEL } from './rabFurniture';
import { allLamps, LAMP_META, LAMP_TYPES } from './rabLamp';
import { floorName } from './rabFloors';
import { furnitureBaseName } from './rabFurnitureName';
import { floorKey, layoutSite, placeOpenings, roomPolyOf } from './rabPlan';
import { POINT_LABEL } from './rabPlumbing';
import { OBJECT_LABEL } from './rabExterior';
import { LAND_LABEL, landMatLabel, landText } from './rabLand';
import { pointInPoly } from './rabGeom';
import { isRooftopRoom } from './rabRooftopIds';

export type SearchPick = 'room' | 'area' | 'stair' | 'furn' | 'op' | 'lamp' | 'elec' | 'pipe' | 'land';
export type SearchDo = 'pdf' | 'work' | 'exp3d' | 'view2d' | 'view3d' | 'elev' | 'note' | 'add-room' | 'dims' | 'lock' | 'calc' | 'shot' | 'help' | 'measure' | 'patch';

export interface SearchGo {
  floor?: number;
  /** Tab sidebar. */
  tab?: 'rooms' | 'tpl' | 'types' | 'units' | 'stairs' | 'struct' | 'finish' | 'pipe' | 'ground' | 'land' | 'group' | 'plot' | 'search' | 'check' | 'guide';
  /** Artikel Pustaka yang dibuka (tab 'guide'). */
  guide?: string;
  /** Sub-tab Finishing. */
  fin?: 'light' | 'elec' | 'pipe' | 'ceiling' | 'tile' | 'paint' | 'railing' | 'handle' | 'furn' | 'beton';
  area?: 'ruangan' | 'area' | 'vegetasi';
  /** Teks yang disorot di panel sesudah tab terbuka. */
  find?: string;
  /** Kartu di bar atas & tombol di dalamnya (data-testid). */
  bar?: string;
  el?: string;
  do?: SearchDo;
  pick?: { k: SearchPick; id: string };
  /** Pusatkan denah ke titik ini. */
  at?: [number, number];
}
export interface SearchHit {
  id: string;
  group: string;
  title: string;
  sub?: string;
  /** Kata lain yang juga cocok. */
  kw?: string;
  go: SearchGo;
}

const F = (title: string, sub: string, go: SearchGo, kw = ''): SearchHit => ({ id: `f:${title}:${sub}`, group: 'Fitur & pengaturan', title, sub, kw, go });

const FEATURES: SearchHit[] = [
  F('Tambah Ruangan', 'Sidebar', { do: 'add-room' }, 'buat kamar baru room'),
  F('Ruangan dan Area', 'Sidebar', { tab: 'rooms', area: 'ruangan' }, 'daftar kamar edit ruangan dinding ukuran panjang lebar elevasi peil'),
  F('Area (balkon, teras, carport, taman)', 'Ruangan dan Area', { tab: 'rooms', area: 'area' }, 'dinding area parapet luar'),
  F('Vegetasi & Objek', 'Ruangan dan Area', { tab: 'rooms', area: 'vegetasi' }, 'pohon tanaman semak mobil motor kendaraan'),
  F('Taman & Kolam: rumput, paving, pohon, pot, kolam ikan', 'Sidebar', { tab: 'land' }, 'lanskap landscape batu pijak kanstin pot bata hebel beton koi'),
  F('Rumput di Area & tinggi rumput', 'Edit Ruangan, Lantai & Plafon', { tab: 'rooms', area: 'area' }, 'rumput gajah mini jepang sintetis tinggi helai 3d carport taman lantai'),
  F('Tempelkan sisi & sudut taman, kolam', 'Taman & Kolam', { tab: 'land' }, 'attach snap nempel dinding ruangan sudut sisi kolam paving rumput pot'),
  F('Kolam renang & infinity pool', 'Taman & Kolam', { tab: 'land', find: 'Kolam renang' }, 'swimming pool berenang waterproofing keramik mosaik struktur beton besi'),
  F('Template ruangan & rumah', 'Sidebar', { tab: 'tpl' }, 'simpan pakai contoh'),
  F('Tangga', 'Sidebar', { tab: 'stairs' }, 'anak tangga bordes railing tangga'),
  F('Elevasi trap & trap bebas', 'Tangga', { tab: 'stairs', find: 'Trap' }, 'trap tangga elevasi tidak menempel ruangan lepas attach undakan teras'),
  F('Mezzanine & Split Level', 'Tangga', { tab: 'stairs', find: 'Mezzanine' }, 'lantai antara'),
  F('Tipe Pintu', 'Bukaan & Pagar', { tab: 'types', find: 'Pintu' }, 'ukuran daun kusen bolongan lebar tinggi'),
  F('Pintu, jendela, pagar dari proyek lain', 'Bukaan & Pagar', { tab: 'types', find: 'Pintu' }, 'pakai ulang salin tipe model proyek lain belum dipasang dropdown'),
  F('Tipe Jendela', 'Bukaan & Pagar', { tab: 'types', find: 'Jendela' }, 'ukuran daun kusen bolongan ambang'),
  F('Tabel Pintu & Jendela (Daftar Kusen)', 'Bukaan & Pagar', { tab: 'types', find: 'Tabel Pintu' }, 'excel tukang kusen jumlah ukuran daun letak'),
  F('Elevasi pintu garasi & pagar', 'Bukaan & Pagar', { tab: 'types', find: 'Garasi' }, 'pintu garasi turun lantai landai miring kemiringan ambang sejajar tinggi otomatis'),
  F('Pagar', 'Bukaan & Pagar', { tab: 'types', find: 'Pagar' }, 'gerbang'),
  F('Desainer Panel (pagar, pintu, garasi)', 'Bukaan & Pagar', { tab: 'types', find: 'Pagar' }, 'desain panel gerbang pintu garasi bilah kayu wpc plat perforasi kombinasi bahan hollow kustom'),
  F('Tali air & bevel', 'Bukaan & Pagar', { tab: 'types', find: 'Pintu' }, 'groove alur nat garis chevron diagonal v-groove trapesium motif pagar pintu garasi dots desain panel'),
  F('Cutting laser', 'Bukaan & Pagar', { tab: 'types', find: 'Pagar' }, 'laser cutting motif daun bintang segitiga sarang lebah heksagon gelombang gelembung plat berlubang pagar garasi pintu desain panel'),
  F('Bentuk rangka pagar', 'Bukaan & Pagar', { tab: 'types', find: 'Pagar' }, 'dots rangka frame miring lengkung hollow ukuran tebal besi 4x6 5x10 pagar garasi pintu desain panel'),
  F('Posisi pisah daun', 'Bukaan & Pagar', { tab: 'types', find: 'Pintu' }, 'lebar daun kiri kanan double swing bifold lipat geser dua daun tidak sama'),
  F('Keramik lantai & Input Design', 'Edit Ruangan, Lantai & Plafon', { tab: 'rooms' }, 'ukuran keramik granit marmer teraso tegel batu alam vinyl parket 30 40 60 80 100 custom gambar foto motif lantai area carport'),
  F('Warna daun & kusen', 'Bukaan & Pagar', { tab: 'types', find: 'Pintu' }, 'cat pintu jendela garasi warna daun beda kusen hex aluminium hitam putih'),
  F('Roster', 'Bukaan & Pagar', { tab: 'types', find: 'Roster' }, 'lubang angin ventilasi breeze block'),
  F('Kaca Sudut', 'Bukaan & Pagar', { tab: 'types', find: 'Kaca Sudut' }, 'corner glass'),
  F('Ornamen Arch', 'Bukaan & Pagar', { tab: 'types', find: 'Arch' }, 'lengkung profil fasad'),
  F('Kamar mandi: shower screen & niche', 'Bukaan & Pagar', { tab: 'types', find: 'Shower' }, 'waterproofing kemiringan floor drain'),
  F('Kantilever jendela', 'Bukaan & Pagar', { tab: 'types', find: 'Kantilever' }, 'cantilever box beton'),
  F('Lighting: temperatur & watt lampu', 'Finishing', { tab: 'finish', fin: 'light' }, 'lampu cahaya kelvin warm led downlight tl gantung pasang seret drag drop kartu'),
  F('LED strip', 'Finishing, Lighting', { tab: 'finish', fin: 'light', find: 'LED' }, 'rgb lampu'),
  F('Kelistrikan: saklar, stopkontak, MCB, meteran', 'Finishing', { tab: 'finish', fin: 'elec' }, 'listrik kabel pln kwh ac daya pasang seret drag drop rumah panel box'),
  F('Pemipaan: pengaturan tinggi & ukuran pipa', 'Finishing', { tab: 'finish', fin: 'pipe' }, 'kran ball valve elevasi'),
  F('Ceiling: plafon & plafon bertingkat', 'Finishing', { tab: 'finish', fin: 'ceiling' }, 'gypsum tinggi plafon drop ceiling'),
  F('Keramik: motif lantai & dinding universal', 'Finishing', { tab: 'finish', fin: 'tile' }, 'keramik dinding kamar mandi motif upload marmer teraso glossy matt timbul permukaan backsplash'),
  F('Pengecatan: warna & lapis cat', 'Finishing', { tab: 'finish', fin: 'paint' }, 'cat alkali amplas warna dinding luar dalam plester aci waterproofing'),
  F('Tipe Railing', 'Finishing', { tab: 'finish', fin: 'railing' }, 'pagar balkon parapet kaca guardrail'),
  F('Gagang/Handle Pintu', 'Finishing', { tab: 'finish', fin: 'handle' }, 'handle lever level tuas knob kenop pull tarik smart door lock kunci digital universal hardware'),
  F('Furniture', 'Finishing', { tab: 'finish', fin: 'furn' }, 'mebel perabot aset gambar barang putar rotate geser'),
  F('Beton non-Struktur (meja beton)', 'Finishing', { tab: 'finish', fin: 'beton' }, 'meja dapur'),
  F('Bahan dinding: hebel, bata merah, batako', 'Struktur, Dinding', { tab: 'struct', find: 'Bahan Dinding' }, 'ganti bahan bata ringan setengah bata 1/2 bata pasangan material'),
  F('Tebal dinding jadi', 'Struktur, Dinding', { tab: 'struct', find: 'Tebal Dinding Jadi' }, 'tebal dinding plester acian'),
  F('Ukuran kolom, sloof, balok, dak, pondasi', 'Struktur', { tab: 'struct' }, 'dimensi beton cakar ayam ring balok kolom praktis induk tebal dinding'),
  F('Besi Tulangan & jarak begel', 'Struktur', { tab: 'struct', find: 'Besi Tulangan' }, 'pembesian sengkang diameter hook hak kait sni anchorage'),
  F('Tanah: kelandaian & arah turun', 'Tanah & Jalan', { tab: 'ground', find: 'Tanah' }, 'ground miring kontur'),
  F('Jalan: sisi, lebar, jarak, elevasi', 'Tanah & Jalan', { tab: 'ground', find: 'Jalan' }, 'road aspal'),
  F('Alat Pemipaan', 'Pemipaan', { tab: 'pipe' }, 'pipa air septictank resapan bak kontrol sumur bor pompa meteran pdam floor drain roof drain got selokan ground tank'),
  F('Panjang pipa turun roof drain', 'Pemipaan', { tab: 'pipe', find: 'Roof drain' }, 'pipa hulu air hujan talang atas plafon elevasi knee'),
  F('Ringkasan pipa & aksesoris', 'Pemipaan', { tab: 'pipe', find: 'Ringkasan' }, 'panjang pipa knee tee valve batang'),
  F('Tipe Unit', 'Sidebar', { tab: 'units' }, 'duplikat kos kontrakan multi unit'),
  F('Unduh PDF denah', 'Top bar', { do: 'pdf' }, 'cetak print export download'),
  F('Lembar struktur & hitungan balok, kolom, pondasi', 'Gambar Kerja', { do: 'work' }, 'gambar kerja struktur denah pondasi sloof kolom balok pelat ring detail pembesian begel daya dukung tanah gempa sds sni kurang aman rangka atap'),
  F('Saran PK AC & daya listrik', 'Gambar Kerja', { do: 'work' }, 'gambar kerja pk ac btu daya pln va panel mcb rencana lampu saklar stop kontak terang lux tegangan turun jumlah orang'),
  F('Rencana & isometri pipa', 'Gambar Kerja', { do: 'work' }, 'gambar kerja isometri air bersih kotor hujan hitungan air tekanan septictank kemiringan'),
  F('Daftar belanja & denah letak bahan', 'Gambar Kerja', { do: 'work' }, 'gambar kerja belanja bahan material nomor letak keyplan excel cek harga tahap semen besi jumlah'),
  F('Jam sinar matahari, bayangan, KDB & air hujan', 'Gambar Kerja', { do: 'work' }, 'gambar kerja analisa tapak matahari jendela sore bayangan teduh kdb klb kdh hujan limpasan resapan tampungan lintang'),
  F('Gambar kerja berkop', 'Top bar', { do: 'work' }, 'tampak potongan lembar kop skala pdf daftar gambar denah atap penutup lantai rencana plafon detail tangga tipe dinding jadwal bahan status revisi'),
  F('Ekspor 3D (SketchUp / Blender)', 'Top bar', { do: 'exp3d' }, 'export obj glb dae'),
  F('Tampilan 2D', 'Kanvas', { do: 'view2d' }, 'denah plan'),
  F('Tampilan 3D', 'Kanvas', { do: 'view3d' }, 'realistis render foto dicat matahari'),
  F('Tampak & potongan interaktif', 'Kanvas', { do: 'elev' }, 'elevation fasad'),
  F('Tambah Catatan', 'Alat & Overlay', { do: 'note' }, 'teks tulisan note'),
  F('Grup Ruangan', 'Sidebar', { tab: 'group' }, 'group kelompok pilih banyak multiple select setelan bersama'),
  F('Luas Tanah', 'Sidebar', { tab: 'plot' }, 'kavling lahan plot batas dinding tanah gerbang mepet dempet tetangga bring to top'),
  F('Edit struktur tanah', 'Luas Tanah', { tab: 'plot', find: 'Struktur tanah' }, 'kolom tanah sloof tanah balok tanah pondasi pagar keliling geser hapus tambah ukuran'),
  F('Fasad menghadap & kompas', 'Luas Tanah', { tab: 'plot', find: 'Fasad menghadap' }, 'utara arah putar denah kompas orientasi'),
  F('Cek Denah', 'Sidebar', { tab: 'check' }, 'peringatan periksa salah tabrakan'),
  F('Pustaka', 'Sidebar', { tab: 'guide' }, 'belajar penjelasan logic rumus panduan bantuan help'),
  F('Tutorial singkat', 'Kanvas', { do: 'help' }, 'bantuan help cara tombol pintas shortcut'),
  F('Kalkulator', 'Kanvas', { do: 'calc' }, 'hitung rumus calculator'),
  F('Mode Screenshot', 'Menu Unduh', { do: 'shot' }, 'tangkapan layar bersih gambar'),
  F('Potong Garis', 'Edit Struktur', { bar: 'bar-edit-struktur' }, 'belah potong ruangan miring cut'),
  F('Pilih Dots', 'Edit Struktur', { bar: 'bar-edit-struktur' }, 'banyak titik sudut multiple select'),
  F('Pintu Garasi Indoor', 'Bukaan & Pagar', { tab: 'types' }, 'rolling door sectional tilt up'),
  F('Lock Edit', 'Top bar', { do: 'lock' }, 'kunci terkunci'),
  F('Mode Jalan (jelajah rumah) di 3D', '3D', { do: 'view3d' }, 'jelajah walk berjalan kaki naik turun tangga keliling rumah wasd'),
  F('Pendar lampu di 3D', '3D, panel Matahari', { do: 'view3d' }, 'silau glow bloom halo terang lampu malam redup slider realistis'),
  F('Mode Struktur di 3D', '3D', { do: 'view3d' }, 'rangka cakar ayam sloof kolom balok dak kuda-kuda atap struktur saja'),
  F('Ceiling Clearance kurang untuk pipa', 'Pemipaan', { tab: 'pipe', find: 'Ringkasan pipa' }, 'plafon pipa kotor hujan wc menembus peringatan'),
  F('Mode MEP di 3D', '3D', { do: 'view3d' }, 'instalasi listrik kabel lampu stopkontak pipa transparan tembus pandang x-ray'),
  F('Lihat aliran listrik dan air di 3D', '3D', { do: 'view3d' }, 'animasi gerak arus kabel pipa mep jeda beban pln hujan mcb matikan tuas warna kuning biru coklat hijau'),
  F('Hide Furniture & Aksesoris', 'Mode & Layer', { bar: 'bar-mode', el: 'show-NO_FURN' }, 'sembunyikan lampu kran saklar mcb'),
  F('Mode Bersih', 'Mode & Layer', { bar: 'bar-mode', el: 'show-BERSIH' }, 'clean sembunyikan garis as'),
  F('Hanya Tampilkan Ruangan', 'Mode & Layer', { bar: 'bar-mode', el: 'view-room' }, 'sembunyikan tangga'),
  F('Filter Kolom', 'Mode & Layer', { bar: 'bar-mode', el: 'show-KOLOM' }),
  F('Filter Balok Induk & Anak', 'Mode & Layer', { bar: 'bar-mode', el: 'show-INDUK' }, 'balok struktur lantai beam ukuran kode tipe tambah edit hapus ring balok'),
  F('Filter Balok Gantung', 'Mode & Layer', { bar: 'bar-mode', el: 'show-GANTUNG' }, 'lintel latei'),
  F('Filter Peil', 'Mode & Layer', { bar: 'bar-mode', el: 'show-PEIL' }, 'elevasi lantai'),
  F('Filter Plint', 'Mode & Layer', { bar: 'bar-mode', el: 'show-PLINT' }, 'skirting'),
  F('Filter Kelistrikan', 'Mode & Layer', { bar: 'bar-mode', el: 'show-LISTRIK' }, 'kabel'),
  F('Filter Pemipaan', 'Mode & Layer', { bar: 'bar-mode', el: 'show-PIPA' }, 'pipa'),
  F('Filter Besi Tulangan', 'Mode & Layer', { bar: 'bar-mode', el: 'show-BESI' }, 'pembesian'),
  F('Sembunyikan Indikator Tangga', 'Mode & Layer', { bar: 'bar-mode', el: 'hide-stair-ind' }),
  F('Dimensi', 'Top bar', { bar: 'bar-dimensi', el: 'dims-toggle' }, 'ukuran garis dimensi panjang dinding'),
  F('Ukur jarak dinding & kolom', 'Kanvas', { do: 'measure' }, 'measurement measure penggaris mengukur panjang antar dinding antar kolom as muka dalam bandingkan'),
  F('Edit Struktur: tambah / hapus kolom, sloof, balok, plint, lisplang', 'Top bar', { bar: 'bar-edit-struktur' }, 'ring balok cakar ayam alat'),
  F('Overlay lantai', 'Overlay', { bar: 'bar-alat' }, 'bayangan lantai lain sejajarkan geser'),
  F('Font ruangan & font dots', 'Teks & Dots', { bar: 'bar-settings', el: 'font-room' }, 'besar huruf nama ruangan skala ui'),
  F('Patch Note', 'Teks & Dots', { do: 'patch' }, 'versi riwayat pembaruan update terbaru changelog settings'),
  ...FURNITURE_KINDS.map((k) => F(`Tambah ${FURNITURE_LABEL[k]}`, k === 'MEJA_BETON' || k === 'DINDING_MEJA' ? 'Finishing, Beton non-Struktur' : 'Finishing, Furniture', { tab: 'finish', fin: k === 'MEJA_BETON' || k === 'DINDING_MEJA' ? 'beton' : 'furn', find: FURNITURE_LABEL[k] }, 'furnitur aset')),
  ...LAMP_TYPES.map((k) => F(/^lampu/i.test(LAMP_META[k].label) ? LAMP_META[k].label : `Lampu ${LAMP_META[k].label}`, 'Finishing, Lighting', { tab: 'finish', fin: 'light', find: LAMP_META[k].label })),
];

/** Semua yang bisa dicari di proyek ini. */
export function searchIndex(site: RabSiteModel): SearchHit[] {
  const pos = layoutSite(site);
  const out: SearchHit[] = [...FEATURES];
  const fl = (f: number) => floorName(site, f);
  const mid = (id: string): [number, number] | undefined => {
    const rc = pos.get(id);
    return rc ? [rc.x + rc.w / 2, rc.y + rc.h / 2] : undefined;
  };
  const rooms = site.rooms.map((r) => ({ r, f: floorKey(r), rc: pos.get(r.id) }));
  const at = (f: number, x: number, y: number) => {
    const h = rooms.find((q) => q.f === f && q.rc && pointInPoly(roomPolyOf(q.r, q.rc), x, y));
    return h ? `${h.r.name}, ${fl(f)}` : fl(f);
  };
  for (const { r, f } of rooms)
    out.push({ id: `r:${r.id}`, group: r.area ? 'Area' : 'Ruangan', title: r.name, sub: `${fl(f)} · ${r.length} × ${r.width} m`, kw: r.area ? 'area' : 'ruangan kamar', go: { floor: f, tab: 'rooms', area: r.area ? 'area' : 'ruangan', pick: { k: 'room', id: r.id }, at: mid(r.id) } });
  for (const { r, f } of rooms)
    if (isRooftopRoom(site, r)) out.push({ id: `roof:${r.id}`, group: 'Fitur & pengaturan', title: 'Material atap & genteng keramik', sub: `${r.name}, ${fl(f)}`, kw: 'genteng kanmuri katmuri espanica milenio full flat kia m-class premium warna atap glasir doff tanah liat beton metal spandek nok penutup', go: { floor: f, tab: 'rooms', area: r.area ? 'area' : 'ruangan', pick: { k: 'room', id: r.id }, find: 'Material atap', at: mid(r.id) } });
  for (const a of site.areas || []) out.push({ id: `a:${a.id}`, group: 'Area', title: a.name, sub: fl(a.floor ?? 1), go: { floor: a.floor ?? 1, tab: 'rooms', area: 'area', pick: { k: 'area', id: a.id } } });
  const nameOf = (id: string) => site.rooms.find((r) => r.id === id)?.name ?? '';
  const floorOf = new Map(rooms.map((q) => [q.r.id, q.f]));
  for (const o of placeOpenings(site, pos)) {
    if (o.opening_idx < 0) continue;
    const key = `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
    const f = floorOf.get(o.room_id) ?? 1;
    const t = o.type;
    out.push({ id: `o:${key}`, group: 'Pintu & jendela', title: `${t.code}${t.name && t.name !== t.code ? ` ${t.name}` : ''}`, sub: `${nameOf(o.room_id)}, ${fl(f)} · ${t.width} × ${t.height} m`, kw: t.kind === 'PINTU' ? 'pintu door' : t.kind === 'JENDELA' ? 'jendela window' : 'pagar roster', go: { floor: f, pick: { k: 'op', id: key }, at: mid(o.room_id) } });
  }
  (site.stairs || []).forEach((s, i) => out.push({ id: `s:${s.id}`, group: 'Tangga', title: s.name || `Tangga ${i + 1}`, sub: fl(s.floor ?? 1), kw: 'tangga', go: { floor: s.floor ?? 1, tab: 'stairs', pick: { k: 'stair', id: s.id } } }));
  for (const u of site.furniture || []) out.push({ id: `u:${u.id}`, group: 'Furniture & aset', title: furnitureBaseName(u), sub: at(u.floor ?? 1, u.x, u.y), kw: `furnitur mebel ${FURNITURE_LABEL[u.kind]}`, go: { floor: u.floor ?? 1, tab: 'finish', pick: { k: 'furn', id: u.id }, at: [u.x, u.y] } });
  for (const l of allLamps(site, undefined, pos)) out.push({ id: `l:${l.key}:${l.x}:${l.y}`, group: 'Lampu', title: LAMP_META[l.type].label, sub: `${nameOf(l.roomId)}, ${fl(l.floor)}`, kw: 'lampu light', go: { floor: l.floor, pick: { k: 'lamp', id: l.key }, at: [l.x, l.y] } });
  for (const p of allElec(site, undefined, pos)) out.push({ id: `e:${p.d.id}`, group: 'Kelistrikan', title: deviceLabel(p.d), sub: `${p.room.name}, ${fl(p.floor)}`, kw: 'listrik saklar stopkontak mcb', go: { floor: p.floor, pick: { k: 'elec', id: p.d.id }, at: [p.x, p.y] } });
  for (const q of site.plumbing?.points || []) out.push({ id: `p:${q.id}`, group: 'Pemipaan', title: POINT_LABEL[q.kind], sub: at(q.floor, q.x, q.y), kw: 'pipa air', go: { floor: q.floor, tab: 'pipe', pick: { k: 'pipe', id: `P|${q.id}` }, at: [q.x, q.y] } });
  for (const o of site.objects || []) out.push({ id: `v:${o.id}`, group: 'Vegetasi & objek', title: OBJECT_LABEL[o.kind], sub: fl(o.floor ?? 1), kw: 'vegetasi objek pohon kendaraan', go: { floor: o.floor ?? 1, tab: 'rooms', area: 'vegetasi', at: [o.x, o.y] } });
  for (const e of site.land || []) out.push({ id: `d:${e.id}`, group: 'Taman & kolam', title: landText(e), sub: at(e.floor, e.x, e.y), kw: `taman lanskap ${LAND_LABEL[e.kind]} ${landMatLabel(e)}`, go: { floor: e.floor, tab: 'land', pick: { k: 'land', id: e.id }, at: [e.x, e.y] } });
  for (const n of site.notes || []) out.push({ id: `n:${n.id}`, group: 'Catatan', title: n.text.slice(0, 80), sub: fl(n.floor ?? 1), kw: 'catatan note', go: { floor: n.floor ?? 1, at: [n.x, n.y] } });
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.,]+/g, ' ').trim();

/** Semua kata harus ada; judul yang diawali kata pencarian tampil lebih dulu. */
export function searchHits(list: SearchHit[], q: string, max = 80): SearchHit[] {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const full = words.join(' ');
  return list
    .map((h, i) => {
      const t = norm(h.title);
      const all = `${t} ${norm(`${h.group} ${h.sub || ''} ${h.kw || ''}`)}`;
      if (!words.every((w) => all.includes(w))) return null;
      const s = t === full ? 0 : t.startsWith(full) ? 1 : t.includes(full) ? 2 : words.every((w) => t.includes(w)) ? 3 : 4;
      return { h, s, i };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, max)
    .map((x) => x.h);
}
