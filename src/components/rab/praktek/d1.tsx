/** Praktek: Mulai & tampilan, Ruangan. */
import React from 'react';
import { area, BLUE, Btn, btn, Dim, DoorP, FILL, flip, Grab, GREEN, gulir, has, Hot, id2, INK, isi, jsonPts, klik, klik2, L, lim, N, num, nyala, pick, pilih, R, RED, Room, seret, snap, SOFT, T, tekan, text, tog, tombol, W, WinP, YEL, type Prak, type S } from './kit';

/** Denah kecil yang dipakai beberapa praktek. */
const House = ({ on = '' }: { on?: string }) => (
  <g>
    <Room x={70} y={40} w={80} h={60} n="Kamar" on={on === 'a'} />
    <Room x={150} y={40} w={100} h={110} n="R. Keluarga" on={on === 'b'} />
    <Room x={70} y={100} w={80} h={50} n="Dapur" on={on === 'c'} />
    <DoorP x={120} y={100} w={20} dir={-1} />
    <WinP x={180} y={40} w={34} />
  </g>
);
const move = (k: string, d: number) => (s: S): S => ({ [k]: N(s[k]) + d });
const inside = 'Klik gambarnya dulu supaya keyboard terbaca.';
void inside;

/** Hitung rumus pendek bersatuan m dan cm. */
export function hitung(raw: string): number | null {
  const t = raw.toLowerCase().replace(/,/g, '.').replace(/[x×*]/g, '*').replace(/[÷/:]/g, '/').replace(/m²/g, 'm').replace(/(\d)\s*cm/g, '$1c').replace(/(\d)\s*m/g, '$1').replace(/\s/g, '');
  if (!/^\d[\d.c*/+-]*$/.test(t)) return null;
  let sum = 0;
  for (const part of t.match(/[+-]?[^+-]+/g) || []) {
    const neg = part[0] === '-';
    const f = part.replace(/^[+-]/, '').split(/([*/])/);
    const n = (q: string) => (q.endsWith('c') ? Number(q.slice(0, -1)) / 100 : Number(q));
    let v = n(f[0]);
    for (let i = 1; i < f.length; i += 2) v = f[i] === '*' ? v * n(f[i + 1]) : v / n(f[i + 1]);
    if (!Number.isFinite(v)) return null;
    sum += neg ? -v : v;
  }
  return Math.round(sum * 1000) / 1000;
}

const TWO: S = { sel: '', ax: 60, bx: 150, y: 60, r: 0, g: false };
const Two = ({ s, dragSel }: { s: S; dragSel?: boolean }) => {
  const click = (k: string) => (q: S, m: { Shift: boolean }): S => (q.g ? { sel: 'ab' } : { sel: m.Shift ? flip(q.sel, k) : k });
  const at = (x: number, _y: number, q: S): S => (dragSel && String(q.sel).length > 1 ? { ax: snap(x, 5), bx: snap(x, 5) + 90 } : {});
  return (
    <g transform={`rotate(${N(s.r)} ${N(s.ax) + 90} 100)`}>
      <Grab id="a" x={N(s.ax)} y={60} at={at} do={click('a')}><Room x={N(s.ax)} y={60} w={80} h={80} n="Kamar 1" on={has(s.sel, 'a')} /></Grab>
      <Hot id="b" do={click('b')} dbl={() => ({ sel: 'b', solo: true })}><Room x={N(s.bx)} y={60} w={80} h={80} n="Kamar 2" on={has(s.sel, 'b')} /></Hot>
      {!!s.g && <R x={N(s.ax) - 9} y={51} w={188} h={98} f="none" c={BLUE} dash="4 3" />}
    </g>
  );
};

export const D1: Record<string, Prak> = {
  susunan: {
    s: { p: '' },
    v: (s) => {
      const Z = ({ id, x, y, w, h, t }: { id: string; x: number; y: number; w: number; h: number; t: string }) => <Hot id={id} do={() => ({ p: id })}><R x={x} y={y} w={w} h={h} f={s.p === id ? YEL : '#f4f4f5'} c={SOFT} rx={3} /><T x={x + w / 2} y={y + h / 2 + 3} s={t} b /></Hot>;
      return <g><Z id="atas" x={10} y={8} w={300} h={20} t="Lantai · 2D 3D Tampak · Undo · Unduh · Simpan" /><Z id="dua" x={10} y={32} w={300} h={24} t="Edit Struktur · Mode & Layer · Dimensi" /><Z id="ikon" x={10} y={60} w={30} h={128} t="Ikon" /><Z id="panel" x={44} y={60} w={76} h={128} t="Panel" /><Z id="kanvas" x={124} y={60} w={186} h={128} t="Denah" /></g>;
    },
    r: (s) => ({ '': 'Klik salah satu bagian layar.', atas: 'Pilih lantai, ganti 2D / 3D / Tampak, Undo, Unduh, dan Simpan.', dua: 'Menambah struktur, menyaring tampilan, dan menyalakan ukuran.', ikon: 'Membuka panel: Ruangan, Bukaan, Struktur, Finishing, dan lainnya.', panel: 'Isian dari ikon yang Anda pilih.', kanvas: 'Tempat menggambar dan mengeklik benda.' } as Record<string, string>)[String(s.p)],
    t: [klik('ikon', 'Klik deretan ikon di kiri', (s) => s.p === 'ikon'), klik('dua', 'Klik baris atas kedua', (s) => s.p === 'dua'), klik('kanvas', 'Klik kanvas denah', (s) => s.p === 'kanvas')],
  },
  'geser-zoom': {
    s: { x: 0, y: 0, z: 1, r: 0 },
    v: (s) => <g><Grab id="kanvas" x={160} y={98} at={(x, _y, _s, m) => (m.Ctrl ? { r: Math.round(lim(x - 160, -90, 90)) } : {})}><rect width={320} height={196} fill="transparent" /><g transform={`translate(${160 + N(s.x)} ${98 + N(s.y)}) rotate(${N(s.r)}) scale(${N(s.z)}) translate(-160 -98)`}><House /></g></Grab></g>,
    wheel: (s, up, ctrl) => (ctrl ? { z: lim(Math.round(N(s.z) * (up ? 1.15 : 0.87) * 100) / 100, 0.25, 8) } : { y: lim(N(s.y) + (up ? 14 : -14), -90, 90) }),
    keys: { n: () => ({ x: 0, y: 0, z: 1, r: 0 }) },
    r: (s) => `Zoom ${Math.round(N(s.z) * 100)}% · putar ${N(s.r)}°`,
    t: [gulir(false, 'Putar roda mouse untuk menggeser denah', (s) => N(s.y) !== 0), gulir(true, 'Tahan Ctrl sambil memutar roda untuk memperbesar', (s) => N(s.z) > 1.2, 'Ctrl'), seret('kanvas', [50, 0], 'Tahan Ctrl lalu seret untuk memutar kanvas', (s) => Math.abs(N(s.r)) > 15, 'Ctrl'), tekan('n', 'Tekan N untuk kembali ke tampilan Normal', (s) => s.r === 0 && s.z === 1)],
  },
  layer: {
    s: { kolom: false, pipa: false, listrik: false, k: '' },
    v: (s) => {
      const any = s.kolom || s.pipa || s.listrik;
      return <g><g opacity={any ? 0.4 : 1}><House /></g>
        {!!s.kolom && [[70, 40], [150, 40], [250, 40], [70, 150], [150, 150], [250, 150]].map(([x, y], i) => <Hot key={i} id={`k${i}`} do={() => ({ k: `Kolom K1 no. ${i + 1}` })}><R x={x - 6} y={y - 6} w={12} h={12} f={s.k === `Kolom K1 no. ${i + 1}` ? YEL : '#a21caf'} c="#701a75" /></Hot>)}
        {!!s.pipa && <L d="M80 140H200V160H280" c="#0284c7" w={2.4} />}
        {!!s.listrik && <g><L d="M110 70H200V95" c="#d97706" w={1.4} dash="4 3" />{[[110, 70], [200, 95]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={5} fill="#fde68a" stroke="#d97706" />)}</g>}</g>;
    },
    c: [tog('kolom', 'Kolom Induk / Praktis'), tog('pipa', 'Pemipaan'), tog('listrik', 'Kelistrikan')],
    keys: { n: () => ({ kolom: false, pipa: false, listrik: false, k: '' }) },
    r: (s) => (s.k ? `Dipilih: ${s.k}` : 'Selama filter aktif, hanya benda filter itu yang bisa diklik.'),
    fig: [['Tanpa filter', {}], ['Filter Kolom', { kolom: true }], ['Filter Pemipaan', { pipa: true }], ['Filter Kelistrikan', { listrik: true }]],
    t: [nyala('kolom', 'Nyalakan filter Kolom'), klik('k1', 'Klik kolom kedua di baris atas', (s) => s.k === 'Kolom K1 no. 2'), nyala('pipa', 'Nyalakan juga Pemipaan'), tekan('n', 'Tekan N untuk mematikan semua filter', (s) => !s.kolom && !s.pipa)],
  },
  dimensi: {
    s: { sudut: false, inter: false, luar: false },
    v: (s) => <g><House />{!!s.sudut && <g><Dim x1={75} y1={92} x2={145} y2={92} s="2,76" /><Dim x1={156} y1={140} x2={244} y2={140} s="3,76" /></g>}{!!s.inter && <g><Dim x1={70} y1={164} x2={150} y2={164} s="3,00" /><Dim x1={150} y1={164} x2={250} y2={164} s="4,00" /></g>}{!!s.luar && <g><Dim x1={67} y1={184} x2={253} y2={184} s="7,12" /><Dim x1={272} y1={37} x2={272} y2={153} s="4,52" /></g>}</g>,
    c: [tog('sudut', 'Sudut ke sudut ruangan'), tog('inter', 'Intersection ke intersection'), tog('luar', 'Keliling bangunan')],
    fig: [['Sudut ke sudut: ukuran dalam', { sudut: true }], ['Intersection: antar pertemuan dinding', { inter: true }], ['Keliling: sampai muka luar', { luar: true }]],
    t: [nyala('sudut', 'Nyalakan ukuran sudut ke sudut'), nyala('inter', 'Nyalakan ukuran antar pertemuan dinding'), nyala('luar', 'Nyalakan ukuran keliling')],
  },
  teks: {
    s: { f: 100, d: 100 },
    v: (s) => <g><Room x={90} y={40} w={140} h={110} /><T x={160} y={98} s="Kamar Tidur" size={(9 * N(s.f)) / 100} b />{[[90, 40], [230, 40], [230, 150], [90, 150]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={(5 * N(s.d)) / 100} fill="#fff" stroke={INK} strokeWidth={1.8} />)}</g>,
    c: [num('f', 'Font ruangan', 50, 200, 5, '%'), num('d', 'Font dots', 50, 200, 5, '%')],
    t: [isi('f', 150, 'Isi Font ruangan 150%'), isi('d', 160, 'Isi Font dots 160%')],
  },
  'patch-note': {
    s: { o: false, d: '' },
    v: (s) => <g>{!s.o ? <g><R x={70} y={50} w={180} h={80} rx={6} /><T x={160} y={74} s="Settings & Ukuran Teks" b /><Btn id="buka" x={105} y={92} w={110} t="Patch Note  ·  Baru" do={() => ({ o: true })} /></g> : <g><R x={30} y={14} w={260} h={168} rx={6} /><T x={46} y={34} s="Patch Note RaB.Ku" a="start" b size={10} />{['1 Januari 2027', '31 Desember 2026', '30 Desember 2026'].map((t, i) => <Hot key={t} id={`h${i}`} do={(q) => ({ d: q.d === t ? '' : t })}><R x={46} y={46 + i * 24 + (i && s.d === '1 Januari 2027' ? 34 : 0)} w={228} h={20} f={s.d === t ? '#141414' : '#f4f4f5'} c="none" rx={4} /><T x={56} y={59 + i * 24 + (i && s.d === '1 Januari 2027' ? 34 : 0)} s={t} a="start" b c={s.d === t ? '#fff' : INK} /></Hot>)}{s.d === '1 Januari 2027' && <g><T x={60} y={80} s="• Isometri diambil dari model 3D" a="start" /><T x={60} y={93} s="• Bahan Dinding ada di Struktur" a="start" /></g>}</g>}</g>,
    t: [klik('buka', 'Klik Patch Note', (s) => !!s.o), klik('h0', 'Klik tanggal untuk membuka rinciannya', (s) => s.d === '1 Januari 2027')],
  },
  overlay: {
    s: { o: 'Tidak ada', x: 24 },
    v: (s) => <g><House />{s.o !== 'Tidak ada' && <Grab id="bayang" x={N(s.x)} y={0} at={(x) => ({ x: snap(x, 4) })}><g transform={`translate(${N(s.x)} 0)`} opacity={0.75}><path d="M70 40H250V150H70ZM170 40V150" fill="#2563eb" fillOpacity={0.12} stroke={BLUE} strokeWidth={2} strokeDasharray="5 4" /></g></Grab>}</g>,
    c: [pick('o', 'Overlay', ['Tidak ada', 'Lantai 2'])],
    r: (s) => (s.o === 'Tidak ada' ? 'Tidak ada bayangan lantai lain.' : s.x === 0 ? 'Bayangan sudah pas dengan dinding di bawahnya.' : 'Garis biru = Lantai 2, belum pas.'),
    t: [pilih('o', 'Lantai 2', 'Pilih Overlay Lantai 2'), seret('bayang', [-24, 0], 'Seret bayangan ke kiri sampai pas', (s) => s.x === 0), pilih('o', 'Tidak ada', 'Matikan overlaynya')],
  },
  cari: {
    s: { q: '', on: '' },
    v: (s) => { const all = [['Kamar', 'a', 'Ruangan'], ['R. Keluarga', 'b', 'Ruangan'], ['Dapur', 'c', 'Ruangan']]; const q = String(s.q).toLowerCase(); const hit = q ? all.filter((x) => x[0].toLowerCase().includes(q)) : []; return <g><g transform="translate(62 10)"><House on={String(s.on)} /></g><R x={8} y={12} w={112} h={172} rx={5} /><T x={18} y={28} s={q ? `${hit.length} hasil` : 'Ketik di bawah'} a="start" b />{hit.map((h, i) => <Hot key={h[1]} id={`hasil${i}`} do={() => ({ on: h[1] })}><R x={14} y={36 + i * 28} w={100} h={24} f={s.on === h[1] ? '#fff1b0' : '#f4f4f5'} c="none" rx={4} /><T x={22} y={47 + i * 28} s={h[0]} a="start" b /><T x={22} y={56 + i * 28} s={h[2]} a="start" size={6.5} c="#52525b" /></Hot>)}</g>; },
    c: [text('q', 'Cari', 'misalnya dapur')],
    t: [isi('q', 'dapur', 'Ketik dapur'), klik('hasil0', 'Klik hasilnya. Ruangannya langsung terpilih', (s) => s.on === 'c')],
  },
  'ukur-jarak': {
    s: { u: false, a: false, b: false, m: 'As' },
    v: (s) => <g><Room x={80} y={40} w={160} h={110} n="Kamar" />{[['a', 80], ['b', 240]].map(([k, x]) => <Hot key={k} id={String(k)} do={(q) => (q.u ? (k === 'a' ? { a: true } : q.a ? { b: true } : {}) : {})}><rect x={N(x) - 9} y={37} width={18} height={116} fill={s[String(k)] ? YEL : 'transparent'} fillOpacity={0.6} /></Hot>)}{!!s.b && <Dim x1={s.m === 'As' ? 80 : 84} y1={70} x2={s.m === 'As' ? 240 : 236} y2={70} s={s.m === 'As' ? '4,00 m' : '3,76 m'} />}{!!s.u && <g><R x={262} y={12} w={48} h={20} f="#141414" rx={5} /><T x={286} y={25} s="Ukur" c="#fff" b /></g>}</g>,
    c: [pick('m', 'Ukuran berikutnya', ['As', 'Muka dalam'])],
    keys: { u: (s) => (s.u ? { u: false, a: false, b: false } : { u: true }) },
    r: (s) => (!s.b ? 'Belum ada ukuran.' : s.m === 'As' ? 'As ke as: 4,00 m' : 'Muka dalam: 4,00 − 0,12 − 0,12 = 3,76 m'),
    fig: [['As: dari garis tengah dinding', { a: true, b: true }], ['Muka dalam: ukuran bersih ruangan', { a: true, b: true, m: 'Muka dalam' }]],
    t: [tekan('u', 'Tekan U untuk membuka Ukur jarak', (s) => !!s.u), klik('a', 'Klik dinding kiri', (s) => !!s.a), klik('b', 'Klik dinding kanan', (s) => !!s.b), pilih('m', 'Muka dalam', 'Ganti ke Muka dalam')],
  },
  kalkulator: {
    s: { k: false, q: '', l: false },
    v: (s) => <g><g transform="translate(-50 0)"><Hot id="kamar" do={(q) => (q.k ? { q: '3 m x 3 m', l: true } : {})}><Room x={70} y={40} w={100} h={100} n="Kamar 3 × 3" on={!!s.l} /></Hot></g>{!!s.k && <g><R x={160} y={30} w={146} h={120} rx={8} /><T x={172} y={48} s="Kalkulator" a="start" b /><R x={170} y={58} w={126} h={26} f="#f4f4f5" c="none" rx={4} /><T x={290} y={75} s={String(s.q) || '0'} a="end" size={10} /><T x={290} y={118} s={hitung(String(s.q)) == null ? '…' : id2(hitung(String(s.q))!)} a="end" size={22} b /></g>}</g>,
    c: [text('q', 'Rumus', 'misalnya 3,5 m x 4')],
    keys: { k: (s) => ({ k: !s.k }) },
    t: [tekan('k', 'Tekan K untuk membuka kalkulator', (s) => !!s.k), isi('q', '3,5 m x 4 + 120 cm', 'Ketik 3,5 m x 4 + 120 cm'), klik('kamar', 'Klik ruangan untuk mengambil ukurannya', (s) => !!s.l)],
  },
  catatan: {
    s: { m: false, x: 0, y: 0, t: '' },
    v: (s) => <g><House /><Btn id="tambah" x={10} y={8} w={86} t="Tambah Catatan" on={!!s.m} do={() => ({ m: true })} />{!!s.m && !s.x && <Hot id="kanvas" do={() => ({ x: 200, y: 124 })}><rect x={156} y={106} width={88} height={38} fill={YEL} fillOpacity={0.3} stroke="#b8860b" strokeDasharray="3 3" /></Hot>}{!!s.x && <Grab id="nota" x={N(s.x)} y={N(s.y)} at={(x, y) => ({ x: snap(x, 5), y: snap(y, 5) })}><R x={N(s.x) - 44} y={N(s.y) - 13} w={88} h={24} f="#fef3c7" c="#b45309" rx={3} /><T x={N(s.x)} y={N(s.y) + 2} s={String(s.t) || 'Catatan'} /></Grab>}</g>,
    c: [text('t', 'Isi catatan', 'misalnya Stop kontak TV')],
    t: [klik('tambah', 'Klik Tambah Catatan', (s) => !!s.m), klik('kanvas', 'Klik tempatnya di denah', (s) => !!s.x), isi('t', 'Pasang TV', 'Ketik Pasang TV'), seret('nota', [0, 45], 'Seret catatannya ke bawah', (s) => N(s.y) > 150)],
  },
  'cek-denah': {
    s: { g: '', no: false },
    v: (s) => <g><g transform="translate(62 10)"><House on={String(s.g)} /></g><R x={8} y={12} w={114} h={172} rx={5} /><T x={18} y={28} s={`Cek Denah  (${s.no ? 1 : 2})`} a="start" b />{[['c', 'Dapur tanpa jendela'], ...(s.no ? [] : [['a', 'Kamar tanpa lampu']])].map((h, i) => <Hot key={h[0]} id={`w${h[0]}`} do={() => ({ g: h[0] })}><R x={14} y={36 + i * 28} w={102} h={24} f={s.g === h[0] ? '#fff1b0' : '#fef2f2'} c="none" rx={4} /><T x={20} y={51 + i * 28} s={h[1]} a="start" size={7.5} b /></Hot>)}{s.g === 'a' && !s.no && <Btn id="abai" x={24} y={100} w={82} t="Abaikan" do={() => ({ no: true, g: '' })} />}</g>,
    t: [klik('wc', 'Klik peringatan Dapur. Denah menuju ke sana', (s) => s.g === 'c'), klik('wa', 'Klik peringatan Kamar', (s) => s.g === 'a'), klik('abai', 'Abaikan bila memang disengaja', (s) => !!s.no)],
  },
  'simpan-undo': {
    s: { x: 60, was: 60, st: 0 },
    v: (s) => <g><Grab id="kamar" x={N(s.x)} y={50} at={(x) => ({ x: snap(x, 5), st: 1 })}><Room x={N(s.x)} y={50} w={100} h={90} n="Kamar" /></Grab><T x={310} y={18} s={s.st === 1 ? 'Tersimpan otomatis' : s.st === 2 ? 'Dibatalkan' : s.st === 3 ? 'Diulangi' : 'Belum ada perubahan'} a="end" c="#52525b" /></g>,
    keys: { 'Ctrl+z': (s) => (N(s.x) !== 60 ? { was: s.x, x: 60, st: 2 } : {}), 'Ctrl+y': (s) => (s.st === 2 ? { x: s.was, st: 3 } : {}) },
    t: [seret('kamar', [90, 0], 'Seret ruangannya ke kanan', (s) => N(s.x) > 100), tekan('Ctrl+z', 'Tekan Ctrl + Z untuk membatalkan', (s) => s.st === 2), tekan('Ctrl+y', 'Tekan Ctrl + Y untuk mengulanginya', (s) => s.st === 3)],
  },
  'versi-denah': {
    s: { l: true, b: false },
    v: (s) => <g><R x={30} y={90} w={110} h={34} f={FILL} /><T x={85} y={110} s="Lantai 1" b />{!!s.l && <g><R x={30} y={52} w={110} h={34} f={FILL} /><T x={85} y={72} s="Lantai 2" b /></g>}{!!s.l && !s.b && <Btn id="hapus" x={40} y={134} w={90} t="Hapus Lantai 2" do={() => ({ l: false, b: true })} />}{!!s.b && <g><R x={170} y={44} w={130} h={74} rx={6} /><T x={182} y={62} s="Versi denah 7 hari" a="start" b /><T x={182} y={76} s="Lantai 2, baru saja" a="start" />{!s.l && <Btn id="pulih" x={182} y={88} w={70} t="Pulihkan" do={() => ({ l: true })} />}</g>}</g>,
    t: [klik('hapus', 'Hapus Lantai 2', (s) => !s.l), klik('pulih', 'Klik Pulihkan di versi yang tersimpan', (s) => !!s.l && !!s.b)],
  },
  hp: {
    s: { m: false, sel: '', x: 200 },
    v: (s) => <g><R x={90} y={4} w={140} h={188} rx={12} sw={2} /><g><W pts={[[115, 40], [N(s.x), 40], [N(s.x), 110], [115, 110]]} w={5} />{[['1', 40], ['2', 110]].map(([k, y]) => <Grab key={k} id={`d${k}`} x={N(s.x)} y={N(y)} at={(x, _y, q) => (String(q.sel).length === 2 ? { x: snap(lim(x, 150, 216), 4) } : {})} do={(q) => (q.m ? { sel: flip(q.sel, String(k)) } : {})}><circle cx={N(s.x)} cy={N(y)} r={12} fill="transparent" /><circle cx={N(s.x)} cy={N(y)} r={5.5} fill={has(s.sel, String(k)) ? BLUE : '#fff'} stroke={INK} strokeWidth={1.8} /></Grab>)}</g><Btn id="pd" x={112} y={150} w={96} t="Pilih Dots" on={!!s.m} do={() => ({ m: true })} /></g>,
    r: () => 'Di HP tidak ada Shift, jadi pilih banyak memakai tombol.',
    t: [klik('pd', 'Ketuk Pilih Dots', (s) => !!s.m), klik('d1', 'Ketuk titik kanan atas', (s) => has(s.sel, '1')), klik('d2', 'Ketuk titik kanan bawah', (s) => String(s.sel).length === 2), seret('d1', [-32, 0], 'Seret salah satunya. Keduanya ikut', (s) => N(s.x) < 180)],
  },
  pintasan: {
    s: { x: 40, c: false, v: false },
    v: (s) => <g><Room x={N(s.x)} y={40} w={76} h={64} n="Kamar" on />{!!s.v && <Room x={N(s.x) + 20} y={116} w={76} h={64} n="Kamar (2)" />}</g>,
    keys: { ArrowRight: move('x', 2), 'Shift+ArrowRight': move('x', 20), 'Ctrl+ArrowRight': move('x', 0.4), 'Ctrl+c': () => ({ c: true }), 'Ctrl+v': (s) => (s.c ? { v: true } : {}) },
    r: (s) => `Bergeser ${Math.round((N(s.x) - 40) * 2.5)} cm${s.c ? ' · tersalin' : ''}`,
    t: [tekan('ArrowRight', 'Tekan panah kanan: geser 5 cm', (s) => N(s.x) > 41), tekan('Shift+ArrowRight', 'Tahan Shift dan tekan panah kanan: geser 50 cm', (s) => N(s.x) >= 60), tekan('Ctrl+c', 'Tekan Ctrl + C untuk menyalin', (s) => !!s.c), tekan('Ctrl+v', 'Tekan Ctrl + V untuk menempel', (s) => !!s.v)],
  },
  // ── Ruangan ──
  'tambah-ruangan': {
    s: { m: false, w: 0, h: 0, sq: false },
    v: (s) => <g><Btn id="tb" x={10} y={8} w={92} t="Tambah Ruangan" on={!!s.m} do={() => ({ m: true })} /><Room x={20} y={50} w={70} h={90} n="Ada" />{N(s.w) > 0 && <g><R x={93} y={50} w={N(s.w)} h={N(s.h)} f="#fff1b0" c={BLUE} sw={2} /><T x={93 + N(s.w) / 2} y={54 + N(s.h) / 2} s={`${id2(N(s.w) / 25)} × ${id2(N(s.h) / 25)} m`} b /></g>}{!!s.m && <Grab id="mulai" x={93} y={50} at={(x, y, _q, m) => { const [w, h] = [snap(x - 93, 5), snap(y - 50, 5)]; const k = Math.max(w, h); return m.Shift ? { w: k, h: Math.min(k, 135), sq: true } : { w, h, sq: false }; }}><path d="M83 50H103M93 40V60" stroke={RED} strokeWidth={2} /><circle cx={93} cy={50} r={13} fill="transparent" /></Grab>}</g>,
    r: (s) => (s.w ? `Luas ${id2((N(s.w) * N(s.h)) / 625)} m²` : 'Belum ada ruangan baru.'),
    t: [klik('tb', 'Klik Tambah Ruangan', (s) => !!s.m), seret('mulai', [150, 90], 'Tarik dari tanda merah sebesar ruangannya', (s) => N(s.w) > 60 && N(s.h) > 40), seret('mulai', [110, 100], 'Tarik lagi sambil menahan Shift: bentuknya persegi', (s) => !!s.sq && N(s.w) > 60, 'Shift')],
  },
  'edit-ruangan': {
    s: { sel: '', e: false, tab: 'Pintu dan Jendela' },
    v: (s) => <g><g transform={s.e ? 'translate(-52 0)' : ''}><Hot id="kamar" do={() => ({ sel: 'a' })}><Room x={70} y={40} w={110} h={100} n="Kamar" on={!!s.sel} /></Hot></g>{!!s.sel && !s.e && <Btn id="edit" x={100} y={152} w={50} t="Edit" do={() => ({ e: true })} />}{!!s.e && <g><R x={150} y={14} w={160} h={168} rx={6} /><T x={162} y={32} s="Edit Ruangan: Kamar" a="start" b size={9} /><R x={160} y={42} w={140} h={18} f="#141414" c="none" rx={4} /><T x={230} y={54} s={String(s.tab)} c="#fff" b /><T x={230} y={110} s={({ 'Pintu dan Jendela': 'P2 dan J1 di ruangan ini', 'Lantai & Plafon': 'Keramik, peil, dan plafon', 'Warna Cat': 'Warna tiap sisi dinding' } as Record<string, string>)[String(s.tab)]} /></g>}</g>,
    c: [pick('tab', 'Tab', ['Pintu dan Jendela', 'Lantai & Plafon', 'Warna Cat'])],
    t: [klik('kamar', 'Klik ruangannya', (s) => !!s.sel), klik('edit', 'Klik Edit', (s) => !!s.e), pilih('tab', 'Warna Cat', 'Pindah ke tab Warna Cat')],
  },
  dots: {
    s: { p: '[[80,50],[220,50],[220,140],[80,140]]', n: 4 },
    v: (s) => { const p = jsonPts(s.p); return <g><path d={`M${p.map((q) => q.join(' ')).join('L')}Z`} fill={FILL} /><W pts={p} />{p.map((q, i) => { const r = p[(i + 1) % p.length]; return <Hot key={`w${i}`} id={`sisi${i}`} do={(z, m) => { if (!m.X) return {}; const a = jsonPts(z.p); a.splice(i + 1, 0, [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2]); return { p: JSON.stringify(a), n: a.length }; }}><path d={`M${q.join(' ')}L${r.join(' ')}`} stroke="transparent" strokeWidth={14} /></Hot>; })}{p.map((q, i) => <Grab key={i} id={`d${i}`} x={q[0]} y={q[1]} at={(x, y, z) => { const a = jsonPts(z.p); a[i] = [snap(x, 5), snap(y, 5)]; return { p: JSON.stringify(a) }; }} do={(z, m) => { const a = jsonPts(z.p); if (!m.X || a.length < 4) return {}; a.splice(i, 1); return { p: JSON.stringify(a), n: a.length }; }} />)}</g>; },
    r: (s) => `${s.n} titik · ${id2(area(jsonPts(s.p)) / 900)} m²`,
    fig: [['Persegi, 4 titik', {}], ['Satu titik ditambah lalu ditarik', { p: '[[80,50],[150,30],[220,50],[220,140],[80,140]]' }], ['Bentuk L, 6 titik', { p: '[[80,40],[220,40],[220,90],[150,90],[150,150],[80,150]]' }]],
    t: [seret('d1', [30, -15], 'Tarik titik kanan atas', (s) => jsonPts(s.p)[1][0] > 235), klik('sisi0', 'Tahan X lalu klik dinding atas untuk menambah titik', (s) => s.n === 5, 'X'), seret('d1', [0, 30], 'Tarik titik barunya ke bawah', (s) => jsonPts(s.p).length === 5 && jsonPts(s.p)[1][1] > 60), klik('d1', 'Tahan X lalu klik titik itu untuk menghapusnya', (s) => s.n === 4, 'X')],
  },
  'banyak-dots': {
    s: { sel: '', x: 190, y: 0 },
    v: (s) => { const x = N(s.x); const y = N(s.y); return <g><path d={`M80 50H${x}V${140 + y}H80Z`} fill={FILL} /><W pts={[[80, 50], [x, 50 + y], [x, 140 + y], [80, 140]]} />{[['1', 50 + y], ['2', 140 + y]].map(([k, v]) => <Grab key={k} id={`d${k}`} x={x} y={N(v)} at={(nx, _y, q) => (String(q.sel).length === 2 ? { x: snap(nx, 5) } : {})} do={(q, m) => ({ sel: m.Shift ? flip(q.sel, String(k)) : String(k) })}><circle cx={x} cy={N(v)} r={13} fill="transparent" /><circle cx={x} cy={N(v)} r={5.5} fill={has(s.sel, String(k)) ? BLUE : '#fff'} stroke={INK} strokeWidth={1.8} /></Grab>)}</g>; },
    keys: { ArrowRight: (s) => (String(s.sel).length === 2 ? { x: N(s.x) + 5, k: true } : {}) },
    r: (s) => `${String(s.sel).length} titik dipilih · lebar ${id2((N(s.x) - 80) / 30)} m`,
    t: [klik('d1', 'Tahan Shift lalu klik titik kanan atas', (s) => has(s.sel, '1'), 'Shift'), klik('d2', 'Tahan Shift lalu klik titik kanan bawah', (s) => String(s.sel).length === 2, 'Shift'), seret('d1', [40, 0], 'Seret salah satunya. Dindingnya bergeser utuh', (s) => N(s.x) >= 220), tekan('ArrowRight', 'Tekan panah kanan untuk geser sedikit', (s) => !!s.k)],
  },
  radius: {
    s: { r: 0 },
    v: (s) => { const r = (N(s.r) / 100) * 40; return <g><path d={`M90 45H${230 - r}Q230 45 230 ${45 + r}V150H90Z`} fill={FILL} stroke={INK} strokeWidth={6} /><path d={`M90 45H${230 - r}Q230 45 230 ${45 + r}V150H90Z`} fill="none" stroke="#fff" strokeWidth={4} />{r > 0 && <L d={`M${230 - r} ${45 + r}L${230 - r * 0.3} ${45 + r * 0.3}`} c={RED} dash="3 2" />}<T x={160} y={105} s={r ? `R ${id2(N(s.r) / 100)} m` : 'Sudut siku'} b /></g>; },
    c: [num('r', 'Radius kanan atas', 0, 200, 10, 'cm')],
    fig: [['Tanpa radius', { r: 0 }], ['Radius 1 m', { r: 100 }], ['Radius 2 m', { r: 200 }]],
    r: (s) => `Luas ${id2((140 * 105) / 1600 - 0.2146 * (N(s.r) / 100) ** 2)} m²`,
    t: [isi('r', 100, 'Isi radius 100 cm'), isi('r', 0, 'Isi 0 untuk kembali ke sudut siku')],
  },
  gross: {
    s: { p: 3, l: 4, g: true },
    v: (s) => { const [w, h] = [N(s.p) * 30, N(s.l) * 30]; const [x, y] = [160 - w / 2, 98 - h / 2]; const o = s.g ? 0 : 3.6; return <g><rect x={x - o} y={y - o} width={w + 2 * o} height={h + 2 * o} fill={INK} /><rect x={x + 3.6 - o} y={y + 3.6 - o} width={w - 7.2 + 2 * o} height={h - 7.2 + 2 * o} fill={FILL} /><Dim x1={x} y1={y - 12} x2={x + w} y2={y - 12} s={`${id2(N(s.p))} yang diketik`} /><T x={160} y={101} s={s.g ? `dalam ${id2(N(s.p) - 0.24)}` : `dalam ${id2(N(s.p))}`} b /></g>; },
    c: [num('p', 'P', 2, 5, 0.5, 'm'), num('l', 'L', 2, 5, 0.5, 'm'), tog('g', 'Ukuran gross')],
    r: (s) => { const d = s.g ? 0.24 : 0; return `Luas dalam ${id2(N(s.p) - d)} × ${id2(N(s.l) - d)} = ${id2((N(s.p) - d) * (N(s.l) - d))} m²`; },
    fig: [['Gross: dinding masuk hitungan P × L', { g: true }], ['Bersih: P × L di dalam dinding', { g: false }]],
    t: [isi('p', 4, 'Isi P 4 m'), nyala('g', 'Matikan ukuran gross. Dindingnya pindah ke luar', false)],
  },
  'potong-garis': {
    s: { x: 90, y: 30, a: false, k: '', c: false },
    v: (s) => { const [x, y] = [N(s.x), N(s.y)]; const cut = y > 150; const xb = 90 + ((x - 90) * 126) / Math.max(1, y - 30); const x1 = 90 + ((xb - 90) * 14) / 126; return <g>{!s.c || s.k !== 'kiri' ? <Hot id="kanan" do={(q) => (N(q.y) > 150 ? { k: 'kanan' } : {})}><path d={cut ? `M${x1} 44H240V150H${xb}Z` : 'M160 44H240V150H160Z'} fill={s.k === 'kanan' ? '#fff1b0' : FILL} /></Hot> : null}{!s.c || s.k !== 'kanan' ? <Hot id="kiri" do={(q) => (N(q.y) > 150 ? { k: 'kiri' } : {})}><path d={cut ? `M80 44H${x1}L${xb} 150H80Z` : 'M80 44H160V150H80Z'} fill={s.k === 'kiri' ? '#fff1b0' : FILL} /></Hot> : null}<W pts={s.c ? [[x1, 44], [240, 44], [240, 150], [xb, 150]] : [[80, 44], [240, 44], [240, 150], [80, 150]]} />{!s.c && <g><L d={`M90 30L${x} ${y}`} c={RED} w={2} dash="6 4" /><Grab id="ujung" x={x} y={y} at={(nx, ny, _q, m) => { if (!m.Shift) return { x: snap(nx, 2), y: snap(ny, 2), a: false }; const an = (Math.round((Math.atan2(ny - 30, nx - 90) * 180) / Math.PI / 15) * 15 * Math.PI) / 180; const d = Math.hypot(nx - 90, ny - 30); return { x: 90 + Math.cos(an) * d, y: 30 + Math.sin(an) * d, a: true }; }} /></g>}</g>; },
    c: [btn('potong', 'Potong', (s) => (s.k === 'kanan' ? { c: true } : {}))],
    t: [seret('ujung', [60, 140], 'Tarik garisnya melewati ruangan', (s) => N(s.y) > 150), seret('ujung', [4, 2], 'Geser ujungnya sambil menahan Shift: sudutnya terkunci per 15°', (s) => !!s.a && N(s.y) > 150, 'Shift'), klik('kanan', 'Klik bagian kanan yang disimpan', (s) => s.k === 'kanan'), tombol('potong', 'Tekan Potong', (s) => !!s.c)],
  },
  'salin-ruangan': {
    s: { sel: false, c: false, f: 1, v: false },
    v: (s) => <g><T x={16} y={20} s={`Lantai ${s.f}`} a="start" b size={10} />{s.f === 1 ? <Hot id="kamar" do={() => ({ sel: true })}><Room x={100} y={45} w={110} h={100} n="Kamar" on={!!s.sel} /></Hot> : <g><R x={100} y={45} w={110} h={100} f="none" c={SOFT} dash="4 3" />{!!s.v && <Room x={100} y={45} w={110} h={100} n="Kamar (2)" on />}</g>}</g>,
    c: [pick('f', 'Lantai', [[1, 'Lantai 1'], [2, 'Lantai 2']])],
    keys: { 'Ctrl+c': (s) => (s.sel ? { c: true } : {}), 'Ctrl+v': (s) => (s.c && s.f === 2 ? { v: true } : {}) },
    t: [klik('kamar', 'Klik ruangannya', (s) => !!s.sel), tekan('Ctrl+c', 'Tekan Ctrl + C', (s) => !!s.c), pilih('f', 2, 'Pindah ke Lantai 2'), tekan('Ctrl+v', 'Tekan Ctrl + V', (s) => !!s.v)],
  },
  'salin-ukuran': {
    s: { sel: '', c: false, v: false },
    v: (s) => <g><Hot id="a" do={() => ({ sel: 'a' })}><Room x={30} y={40} w={110} h={90} n="Kamar 1" on={s.sel === 'a'} /></Hot><Hot id="b" do={() => ({ sel: 'b' })}><Room x={180} y={40} w={s.v ? 110 : 70} h={s.v ? 90 : 60} n="Kamar 2" on={s.sel === 'b'} /></Hot>{s.sel === 'a' && <Btn id="salin" x={45} y={146} w={80} t="Salin ukuran" on={!!s.c} do={() => ({ c: true })} />}{s.sel === 'b' && !!s.c && <Btn id="tempel" x={180} y={146} w={90} t="Tempel ukuran" do={() => ({ v: true })} />}</g>,
    r: (s) => (s.v ? 'Bentuknya sama. Nama, pintu, dan catnya tetap milik Kamar 2.' : 'Kamar 2 lebih kecil.'),
    t: [klik('a', 'Klik Kamar 1', (s) => s.sel === 'a'), klik('salin', 'Klik Salin ukuran', (s) => !!s.c), klik('b', 'Klik Kamar 2', (s) => s.sel === 'b'), klik('tempel', 'Klik Tempel ukuran', (s) => !!s.v)],
  },
  'pilih-ruangan': {
    s: { ...TWO }, v: (s) => <Two s={s} dragSel />, c: [num('r', 'Putar', -45, 45, 5, '°')],
    r: (s) => `${String(s.sel).length} ruangan dipilih`,
    t: [klik('a', 'Tahan Shift lalu klik Kamar 1', (s) => has(s.sel, 'a'), 'Shift'), klik('b', 'Tahan Shift lalu klik Kamar 2', (s) => String(s.sel).length === 2, 'Shift'), seret('a', [40, 0], 'Seret salah satunya. Keduanya ikut', (s) => N(s.ax) > 80), isi('r', 15, 'Putar keduanya 15°')],
  },
  grup: {
    s: { ...TWO, solo: false }, v: (s) => <Two s={s} dragSel />,
    keys: { 'Ctrl+g': (s) => (String(s.sel).length === 2 ? { g: true } : {}), 'Ctrl+Shift+g': () => ({ g: false, sel: '' }) },
    r: (s) => (s.g ? 'Satu grup: garis biru putus-putus.' : 'Belum menjadi grup.'),
    fig: [['Dua ruangan terpisah', {}], ['Satu grup, bergerak bersama', { g: true, sel: 'ab' }]],
    t: [klik('a', 'Klik Kamar 1', (s) => has(s.sel, 'a')), klik('b', 'Tahan Shift lalu klik Kamar 2', (s) => String(s.sel).length === 2, 'Shift'), tekan('Ctrl+g', 'Tekan Ctrl + G untuk menjadikan grup', (s) => !!s.g), klik2('b', 'Klik dua kali Kamar 2 untuk membuka satu ruangan saja', (s) => !!s.solo), tekan('Ctrl+Shift+g', 'Tekan Ctrl + Shift + G untuk melepas grup', (s) => !s.g)],
  },
  template: {
    s: { x: 45, y: 90, r: 0, d: false },
    v: (s) => { const on = N(s.x) > 120; return <g><R x={8} y={12} w={88} h={172} rx={5} /><T x={52} y={28} s="Template" b /><R x={18} y={62} w={56} h={52} f="#f4f4f5" c={SOFT} dash="3 3" /><R x={120} y={20} w={186} h={160} f="none" c={SOFT} dash="4 3" /><Grab id="kartu" x={N(s.x)} y={N(s.y)} at={(x, y) => (x > 90 ? { x: snap(x, 5), y: snap(y, 5) } : { x, y })}><g transform={`translate(${N(s.x)} ${N(s.y)}) rotate(${N(s.r)}) scale(${on ? 1.4 : 0.8})`}><Room x={-30} y={-22} w={60} h={44} n="KM" on={on && !s.d} /><rect x={-24} y={-17} width={12} height={9} fill="#e0f2fe" stroke={BLUE} /></g></Grab></g>; },
    c: [btn('putar', 'Putar 90°', (s) => (N(s.x) > 120 ? { r: (N(s.r) + 90) % 360 } : {})), btn('selesai', 'Selesai', (s) => (N(s.x) > 120 ? { d: true } : {}))],
    t: [seret('kartu', [160, 5], 'Seret template ke denah', (s) => N(s.x) > 150), tombol('putar', 'Putar 90°', (s) => N(s.r) === 90), tombol('selesai', 'Tekan Selesai', (s) => !!s.d)],
  },
  unit: {
    s: { n: 1, m: 'Sama' },
    v: (s) => { const n = N(s.n); const w = Math.min(70, 280 / n); return <g>{Array.from({ length: n }, (_, i) => <g key={i} transform={`translate(${160 - (n * w) / 2 + i * w} 50) ${s.m === 'Dicerminkan' && i % 2 ? `translate(${w} 0) scale(-1 1)` : ''}`}><rect width={w} height={96} fill={FILL} /><W pts={[[0, 0], [w, 0], [w, 96], [0, 96]]} w={4} /><L d={`M${w * 0.6} 0V50H0`} w={2} /><path d={`M${w * 0.15} 96v-${w * 0.28}a${w * 0.28} ${w * 0.28} 0 0 1 ${w * 0.28} ${w * 0.28}`} fill="none" stroke={GREEN} /></g>)}</g>; },
    c: [num('n', 'Jumlah unit', 1, 12, 1), pick('m', 'Bentuk', ['Sama', 'Dicerminkan'])],
    fig: [['4 unit sama', { n: 4 }], ['4 unit dicerminkan', { n: 4, m: 'Dicerminkan' }]],
    t: [isi('n', 4, 'Isi 4 unit'), pilih('m', 'Dicerminkan', 'Pilih Dicerminkan. Tiap unit kedua dibalik')],
  },
  'info-ruangan': {
    s: { sel: false, i: false },
    v: (s) => <g><g transform={s.i ? 'translate(-50 0)' : ''}><Hot id="kamar" do={() => ({ sel: true })}><Room x={70} y={40} w={110} h={100} n="Kamar" on={!!s.sel} /></Hot></g>{!!s.sel && !s.i && <Btn id="info" x={112} y={152} w={26} t="i" do={() => ({ i: true })} />}{!!s.i && <g><R x={150} y={22} w={156} h={150} rx={6} />{[['Ukuran', '3,00 × 3,00 m'], ['Luas', '7,62 m²'], ['Bata*', '315 buah'], ['Bukaan', 'P2, J1'], ['Lampu', '2 titik'], ['Stopkontak', '2 titik']].map(([a, b], n) => <g key={a}><T x={162} y={44 + n * 21} s={a} a="start" c="#52525b" /><T x={296} y={44 + n * 21} s={b} a="end" b /></g>)}</g>}</g>,
    r: () => 'Angka bertanda bintang adalah perkiraan.',
    t: [klik('kamar', 'Klik ruangannya', (s) => !!s.sel), klik('info', 'Klik ikon i', (s) => !!s.i)],
  },
};
