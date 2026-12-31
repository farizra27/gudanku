/** Praktek: Struktur, Besi, Tangga & atap. */
import React from 'react';
import { BLUE, Box, btn, Btn, CON, Dim, FILL, Grab, GREEN, Hot, id2, INK, isi, iso, klik, L, lim, Man, N, num, nyala, pick, pilih, Poly3, R, RED, Room, seret, snap, SOFT, T, tekan, tog, tombol, W, YEL, type IsoO, type Prak, type S } from './kit';

const WALL = '#e7e2d6';
const SOIL = '#d6c3a5';
const K1 = '#a21caf';
const BESI = '#b45309';

/** Rangka rumah: k = kolom, c = cakar ayam, s = sloof, b = balok, d = dak. */
const Frame = ({ k = true, c, s, b, d, x = 170, o2 }: { k?: boolean; c?: boolean; s?: boolean; b?: boolean; d?: boolean; x?: number; o2?: IsoO }) => {
  const o: IsoO = o2 ?? { ox: x, oy: 74, k: 23 };
  const P: [number, number][] = [[0, 0], [2, 0], [4, 0], [0, 3], [2, 3], [4, 3]];
  const h = 2.4;
  const beam = (z: number, t: number, col: string) => <g><Box o={o} x={0} y={-0.1} z={z} w={4} d={0.2} h={t} c={col} />{[0, 2, 4].map((xx) => <Box key={xx} o={o} x={xx - 0.1} y={0} z={z} w={0.2} d={3} h={t} c={col} />)}<Box o={o} x={0} y={2.9} z={z} w={4} d={0.2} h={t} c={col} /></g>;
  return (
    <g>
      <Poly3 o={o} p={[[-0.1, -0.1, 0], [4.1, -0.1, 0], [4.1, 3.1, 0], [-0.1, 3.1, 0]]} c="#f4f4f5" />
      {c && P.map(([a, q], i) => <Box key={i} o={o} x={a - 0.4} y={q - 0.4} z={-1.2} w={0.8} d={0.8} h={0.2} c="#93c5fd" />)}
      {c && P.map(([a, q], i) => <Box key={i} o={o} x={a - 0.1} y={q - 0.1} z={-1} w={0.2} d={0.2} h={0.8} c="#d8b4fe" />)}
      {s && beam(-0.25, 0.25, '#86efac')}
      {k && P.map(([a, q], i) => <Box key={i} o={o} x={a - 0.1} y={q - 0.1} w={0.2} d={0.2} h={h} c="#d946ef" />)}
      {b && beam(h, 0.3, '#fca5a5')}
      {d && <Box o={o} x={-0.1} y={-0.1} z={h + 0.3} w={4.2} d={3.2} h={0.14} c={CON} a={0.85} />}
    </g>
  );
};

/** Penampang beton dengan tulangan dan begel. */
const Sect = ({ x, y, w, h, n, dia, beg = true, k = 1 }: { x: number; y: number; w: number; h: number; n: number; dia: number; beg?: boolean; k?: number }) => {
  const c = 9;
  const pts: [number, number][] = [];
  const top = Math.ceil(n / 2);
  const bot = n - top;
  const row = (q: number, yy: number) => { for (let i = 0; i < q; i++) pts.push([x + c + (q > 1 ? (i * (w - 2 * c)) / (q - 1) : (w - 2 * c) / 2), yy]); };
  if (n >= 8 && Math.abs(w - h) < 4) { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) pts.push([x + c + (i * (w - 2 * c)) / 2, y + c + (j * (h - 2 * c)) / 2]); } else { row(top, y + h - c); row(bot, y + c); }
  return <g><R x={x} y={y} w={w} h={h} f="#e4e4e7" sw={1.4} />{beg && <rect x={x + c - 4} y={y + c - 4} width={w - 2 * c + 8} height={h - 2 * c + 8} rx={4} fill="none" stroke={BLUE} strokeWidth={1.8} />}{pts.map(([a, b], i) => <circle key={i} cx={a} cy={b} r={dia * 0.3 * k} fill={BESI} stroke="#7c2d12" strokeWidth={0.5} />)}</g>;
};
const kgm = (d: number) => (d * d) / 162;

/** Tangga isometri: daftar anak tangga [x, y, w, d, z]. */
const Stair = ({ k }: { k: string }) => {
  const o: IsoO = { ox: 156, oy: 82, k: 30 };
  const st: [number, number, number, number, number][] = [];
  const r = 0.2;
  if (k === 'Lurus') for (let i = 0; i < 11; i++) st.push([4 - i * 0.36, 1, 0.36, 1, (i + 1) * r]);
  if (k === 'L + bordes' || k === 'L + winder') {
    for (let i = 0; i < 5; i++) st.push([3.2 - i * 0.36, 1.8, 0.36, 1, (i + 1) * r]);
    st.push([0.76, 1.8, 1, 1, 6 * r]);
    const z0 = k === 'L + bordes' ? 6 : 8;
    for (let i = 0; i < 5; i++) st.push([0.76, 1.44 - i * 0.36, 1, 0.36, (z0 + i + 1) * r]);
  }
  if (k === 'U + bordes') {
    for (let i = 0; i < 5; i++) st.push([3 - i * 0.36, 1.15, 0.36, 1, (i + 1) * r]);
    st.push([0.56, 0, 1, 2.15, 6 * r]);
    for (let i = 0; i < 5; i++) st.push([1.56 + i * 0.36, 0, 0.36, 1, (7 + i) * r]);
  }
  const wind = k === 'L + winder';
  const list = st.sort((a, b) => a[0] + a[1] + a[2] / 2 + a[3] / 2 - (b[0] + b[1] + b[2] / 2 + b[3] / 2));
  /** Tiga anak tangga kipas di sudut, berputar pada (1,76; 1,8). */
  const fan = () => {
    const P: [number, number] = [1.76, 1.8];
    const F = (a: [number, number], b: [number, number], z0: number, z1: number, c: string) => <Poly3 o={o} p={[[...a, z0], [...b, z0], [...b, z1], [...a, z1]]} c={c} />;
    const top = (q: [number, number][], z: number) => <Poly3 o={o} p={[P, ...q].map(([x, y]) => [x, y, z] as [number, number, number])} c="#f8f0e2" />;
    const [z1, z2, z3] = [6 * r, 7 * r, 8 * r];
    return <g>{top([[0.76, 2.38], [0.76, 1.8]], z3)}{F(P, [0.76, 2.38], z2, z3, '#cdbb99')}{top([[1.18, 2.8], [0.76, 2.8], [0.76, 2.38]], z2)}{F(P, [1.18, 2.8], z1, z2, '#cdbb99')}{F([0.76, 2.8], [1.18, 2.8], 0, z2, '#e7d7bd')}{top([[1.76, 2.8], [1.18, 2.8]], z1)}{F([1.18, 2.8], [1.76, 2.8], 0, z1, '#e7d7bd')}{F(P, [1.76, 2.8], 0, z1, '#cdbb99')}</g>;
  };
  return (
    <g>
      {list.map(([x, y, w, d, z], i) => wind && w >= 1 && d >= 1 ? <React.Fragment key={i}>{fan()}</React.Fragment> : <Box key={i} o={o} x={x} y={y} w={w} d={d} h={z} c={w >= 1 && d >= 1 ? '#d9c39c' : '#e7d7bd'} />)}
    </g>
  );
};

/** Tangga dilihat dari samping: n tanjakan. */
const Side = ({ n, r, g, under = 'plat', x0 = 40, y0 = 172, k = 0.42 }: { n: number; r: number; g: number; under?: string; x0?: number; y0?: number; k?: number }) => {
  let d = `M${x0} ${y0}`;
  for (let i = 0; i < n; i++) d += `v${-r * k}h${g * k}`;
  const [ex, ey] = [x0 + n * g * k, y0 - n * r * k];
  return <path d={`${d}V${ey + 9}L${x0 + 12} ${y0}Z`} fill="#e7d7bd" stroke={INK} data-u={under + ex} />;
};

const ROOF = ['Perisai (limasan)', 'Pelana', 'Pelana satu sisi', 'Datar / dak'];
const Roof = ({ k, a = 30, nok = 50 }: { k: string; a?: number; nok?: number }) => {
  const o: IsoO = { ox: 146, oy: 92, k: 24 };
  const [w, d, z, e] = [4.4, 3.2, 1.6, 0.35];
  const T1 = '#c2612a';
  const T2 = '#d9824e';
  const y1 = -e + ((d + 2 * e) * nok) / 100;
  const h = z + Math.tan((a * Math.PI) / 180) * (d / 2 + e);
  const [x0, x1, b0, b1] = [-e, w + e, -e, d + e];
  const run = d / 2 + e;
  return (
    <g>
      <Box o={o} x={0} y={0} w={w} d={d} h={z} c={WALL} />
      {k === 'Datar / dak' && <Box o={o} x={-0.2} y={-0.2} z={z} w={w + 0.4} d={d + 0.4} h={0.16} c={CON} />}
      {k === 'Pelana' && <g><Poly3 o={o} p={[[x0, b0, z], [x1, b0, z], [x1, y1, h], [x0, y1, h]]} c={T2} /><Poly3 o={o} p={[[w, 0, z], [w, d, z], [w, y1, h]]} c={WALL} /><Poly3 o={o} p={[[x0, b1, z], [x1, b1, z], [x1, y1, h], [x0, y1, h]]} c={T1} /></g>}
      {k === 'Pelana satu sisi' && (() => { const hh = z + Math.tan((a * Math.PI) / 180) * d * 0.7; return <g><Poly3 o={o} p={[[w, 0, z], [w, d, z], [w, 0, hh]]} c={WALL} /><Poly3 o={o} p={[[x0, b0, hh], [x1, b0, hh], [x1, b1, z], [x0, b1, z]]} c={T1} /></g>; })()}
      {k === 'Perisai (limasan)' && (() => { const [p, q] = [x0 + run, x1 - run]; return <g><Poly3 o={o} p={[[x0, b0, z], [x0, b1, z], [p, d / 2, h]]} c={T2} /><Poly3 o={o} p={[[x0, b0, z], [x1, b0, z], [q, d / 2, h], [p, d / 2, h]]} c={T2} /><Poly3 o={o} p={[[x1, b0, z], [x1, b1, z], [q, d / 2, h]]} c="#a84f1f" /><Poly3 o={o} p={[[x0, b1, z], [x1, b1, z], [q, d / 2, h], [p, d / 2, h]]} c={T1} /></g>; })()}
    </g>
  );
};
const slot = (x: number) => (x < 0 ? -1 : x > 0 ? 1 : 0);
const POS: [number, string][] = [[0, 'Kiri belakang'], [1, 'Belakang'], [2, 'Kanan belakang'], [3, 'Kiri'], [4, 'Tengah'], [5, 'Kanan'], [6, 'Kiri depan'], [7, 'Depan'], [8, 'Kanan depan']];

export const D4: Record<string, Prak> = {
  'struktur-otomatis': {
    s: { c: false, s: false, k: false, b: false, d: false },
    v: (s) => <Frame k={!!s.k} c={!!s.c} s={!!s.s} b={!!s.b} d={!!s.d} />,
    c: [tog('c', 'Cakar ayam & kolom tanam'), tog('s', 'Sloof'), tog('k', 'Kolom induk'), tog('b', 'Balok induk'), tog('d', 'Dak')],
    r: (s) => ['c', 's', 'k', 'b', 'd'].filter((q) => s[q]).length === 5 ? 'Lengkap, dari pondasi sampai dak.' : 'Nyalakan satu per satu, dari bawah ke atas.',
    fig: [['Cakar ayam dan sloof', { c: true, s: true }], ['Ditambah kolom induk', { c: true, s: true, k: true }], ['Ditambah balok dan dak', { c: true, s: true, k: true, b: true, d: true }]],
    t: [nyala('c', 'Nyalakan cakar ayam, bagian paling bawah'), nyala('s', 'Nyalakan sloof di bawah dinding'), nyala('k', 'Nyalakan kolom induk di pojok dan pertemuan dinding'), nyala('b', 'Nyalakan balok induk'), nyala('d', 'Nyalakan dak di atasnya')],
  },
  'ukuran-struktur': {
    s: { p: 20, sel: '', o: 0 },
    v: (s) => { const z = 1.5; return <g><L d="M20 170H300" w={1.6} />{[70, 160, 250].map((x, i) => { const v = i === 1 && s.o ? N(s.o) : N(s.p); return <Hot key={x} id={`k${i}`} do={() => ({ sel: i })}><R x={x - (v * z) / 2} y={40} w={v * z} h={130} f={s.sel === i ? YEL : CON} /><T x={x} y={32} s={`${v} × ${v}`} b c={i === 1 && s.o ? RED : INK} /></Hot>; })}</g>; },
    c: [num('p', 'Kolom utama K1, ukuran proyek', 15, 40, 5, 'cm'), btn('naik', 'Kolom terpilih: 30 × 30', (s) => (s.sel === 1 ? { o: 30 } : {})), btn('balik', 'Kembalikan ke ukuran proyek', () => ({ o: 0 }))],
    r: (s) => (s.o ? 'Kolom tengah punya ukuran sendiri. Yang lain ikut ukuran proyek.' : 'Semua kolom memakai ukuran proyek.'),
    fig: [['Semua ikut ukuran proyek', {}], ['Satu kolom punya ukuran sendiri', { o: 30 }]],
    t: [isi('p', 25, 'Isi ukuran proyek 25 cm. Semua kolom ikut'), klik('k1', 'Klik kolom tengah', (s) => s.sel === 1), tombol('naik', 'Beri ukuran sendiri 30 × 30', (s) => s.o === 30), tombol('balik', 'Kembalikan ke ukuran proyek', (s) => !s.o)],
  },
  kolom: {
    s: { sel: false, x: 160, r: 0, add: false, k2: false, del: false },
    v: (s) => <g><Room x={60} y={50} w={200} h={100} n="Ruang keluarga" />{[60, 260].map((x) => [50, 150].map((y) => <rect key={`${x}${y}`} x={x - 6} y={y - 6} width={12} height={12} fill={K1} />))}{!s.del && <Grab id="kolom" x={N(s.x)} y={50} at={(x) => (s.sel ? { x: snap(lim(x, 80, 240), 5) } : {})} do={() => ({ sel: true })}><rect x={N(s.x) - 10} y={40} width={20} height={20} fill="transparent" /><rect x={N(s.x) - 6} y={44} width={12} height={12} fill={s.sel ? YEL : K1} stroke={INK} transform={`rotate(${N(s.r)} ${N(s.x)} 50)`} /></Grab>}{!!s.add && !s.k2 && <Hot id="titik" do={() => ({ k2: true, add: false })}><circle cx={160} cy={150} r={13} fill={YEL} fillOpacity={0.5} stroke="#b8860b" /></Hot>}{!!s.k2 && <rect x={154} y={144} width={12} height={12} fill={K1} />}{!s.del && <Dim x1={60} y1={30} x2={N(s.x)} y2={30} s={id2((N(s.x) - 60) / 40)} />}</g>,
    c: [btn('putar', 'Putar 45°', (s) => (s.sel ? { r: (N(s.r) + 45) % 90 } : {})), btn('tambah', 'Edit Struktur: Kolom', () => ({ add: true })), btn('hapus', 'Hapus kolom terpilih', (s) => (s.sel ? { del: true } : {}))],
    keys: { ArrowLeft: (s) => (s.sel ? { x: N(s.x) - 5, kb: true } : {}), ArrowRight: (s) => (s.sel ? { x: N(s.x) + 5, kb: true } : {}) },
    t: [klik('kolom', 'Klik kolom di tengah dinding atas', (s) => !!s.sel), seret('kolom', [40, 0], 'Seret kolomnya ke kanan', (s) => N(s.x) >= 190), tombol('putar', 'Putar 45°', (s) => N(s.r) === 45), tombol('tambah', 'Pilih Edit Struktur, Kolom', (s) => !!s.add), klik('titik', 'Klik letak kolom baru di dinding bawah', (s) => !!s.k2), tombol('hapus', 'Hapus kolom yang dipilih tadi', (s) => !!s.del)],
  },
  'kolom-area': {
    s: { on: false, h: '' },
    v: (s) => { const o: IsoO = { ox: 150, oy: 70, k: 25 }; const C: [string, number, number][] = [['a', 0, 0], ['b', 3.8, 0], ['c', 0, 2.8], ['d', 3.8, 2.8]]; return <g><Poly3 o={o} p={[[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]]} c="#e4e4e7" />{!!s.on && C.map(([k, x, y]) => (String(s.h).includes(k) ? null : <Hot key={k} id={k} do={(q) => ({ h: String(q.h) + k })}><Box o={o} x={x} y={y} w={0.2} d={0.2} h={1.9} c="#d946ef" /></Hot>))}<Box o={o} x={-0.2} y={-0.2} z={1.9} w={4.4} d={3.4} h={0.12} c="#e5e7eb" a={s.on ? 0.55 : 0.8} /></g>; },
    c: [tog('on', 'Kolom di struktur Area ini')],
    r: (s) => (s.on ? `${4 - String(s.h).length} kolom penyangga carport` : 'Carport tanpa kolom.'),
    fig: [['Tanpa kolom', {}], ['Kolom di tiap sudut', { on: true }], ['Satu kolom dihapus', { on: true, h: 'd' }]],
    t: [nyala('on', 'Centang Kolom. Tiap sudut mendapat kolom'), klik('d', 'Klik kolom paling depan untuk menghapusnya', (s) => String(s.h).includes('d'))],
  },
  'cakar-ayam': {
    s: { p: 4, s: 80, t: 20 },
    v: (s) => { const z = 0.62; const w = N(s.s) * z; const px = (N(s.p) % 3) - 1; const py = Math.floor(N(s.p) / 3) - 1; const c = 20 * z; const m = (w - c) / 2; const [cx, cy] = [84, 96]; const t = N(s.t) * z; return <g><T x={84} y={14} s="Dari atas" c="#52525b" /><R x={cx - w / 2 + px * m} y={cy - w / 2 + py * m} w={w} h={w} f="#bfdbfe" c={BLUE} /><rect x={cx - c / 2} y={cy - c / 2} width={c} height={c} fill={K1} /><T x={236} y={14} s="Dari samping" c="#52525b" /><rect x={166} y={56} width={148} height={140} fill={SOIL} /><R x={236 - w / 2 + px * m} y={166 - t} w={w} h={t} f="#bfdbfe" c={BLUE} /><R x={236 - c / 2} y={30} w={c} h={136 - t} f="#e9d5ff" c={K1} /><R x={190} y={52} w={92} h={12} f="#86efac" c={GREEN} /><T x={300} y={50} s="sloof" size={7} a="end" /><Dim x1={308} y1={56} x2={308} y2={166} s="" /></g>; },
    c: [pick('p', 'Posisi terhadap kolom', POS), num('s', 'Sisi', 60, 150, 10, 'cm'), num('t', 'Tebal', 15, 40, 5, 'cm')],
    r: (s) => `1 titik: ${id2(N(s.s) / 100)}² × ${id2(N(s.t) / 100)} = ${id2(((N(s.s) / 100) ** 2 * N(s.t)) / 100, 3)} m³ beton`,
    fig: [['Tengah: bawaan', {}], ['Kanan: kolom tepat di batas kiri', { p: 5 }], ['Kanan depan: kolom di sudut tanah', { p: 8 }]],
    t: [pilih('p', 5, 'Pilih Kanan, untuk kolom di batas tanah sebelah kiri'), isi('s', 100, 'Isi sisi 100 cm'), isi('t', 25, 'Isi tebal 25 cm')],
  },
  sloof: {
    s: { ext: false, del: false, mode: '' },
    v: (s) => <g><g stroke={GREEN} strokeWidth={7} fill="none"><path d="M60 40H260V160H60Z" /><path d="M160 40V160" /></g>{[60, 160, 260].map((x) => [40, 160].map((y) => <rect key={`${x}${y}`} x={x - 7} y={y - 7} width={14} height={14} fill={K1} />))}{s.del ? <g><path d="M168 160H252" stroke="#fff" strokeWidth={9} /><L d="M168 160H252" c={RED} dash="4 3" /></g> : <Hot id="ruas" do={(q) => (q.mode === 'hapus' ? { del: true } : {})}><path d="M168 160H252" stroke="transparent" strokeWidth={20} /></Hot>}{s.ext ? <path d="M160 100H260" stroke={GREEN} strokeWidth={7} /> : s.mode === 'tambah' ? <Hot id="baru" do={() => ({ ext: true })}><path d="M168 100H252" stroke={YEL} strokeWidth={14} strokeOpacity={0.6} /></Hot> : null}</g>,
    c: [pick('mode', 'Edit Struktur: Sloof', [['tambah', 'Tambah ruas'], ['hapus', 'Hapus ruas']])],
    r: (s) => `Panjang sloof ${id2(19 + (s.ext ? 2.5 : 0) - (s.del ? 2.5 : 0), 1)} m`,
    t: [pilih('mode', 'tambah', 'Pilih Tambah ruas'), klik('baru', 'Klik ruas kuning', (s) => !!s.ext), pilih('mode', 'hapus', 'Pilih Hapus ruas'), klik('ruas', 'Klik ruas kanan bawah', (s) => !!s.del)],
  },
  balok: {
    s: { l: 4, k: 'Balok Induk', sel: false },
    v: (s) => { const w = N(s.l) * 40; const h = Math.ceil((N(s.l) * 100) / 16); const t = h * 0.9; const x = 160 - w / 2; const c = { 'Balok Induk': '#fca5a5', 'Balok Anak': '#fdba74', 'Ring Balok': '#93c5fd' }[String(s.k)] ?? CON; return <g><L d="M10 172H310" w={1.6} /><R x={x - 10} y={50} w={w + 20} h={9} f={CON} /><Hot id="balok" do={() => ({ sel: true })}><R x={x - 10} y={59} w={w + 20} h={t} f={c} c={s.sel ? '#b8860b' : INK} sw={s.sel ? 2.6 : 1} /></Hot><R x={x - 10} y={59 + t} w={10} h={113 - t} f="#e9d5ff" c={K1} /><R x={x + w} y={59 + t} w={10} h={113 - t} f="#e9d5ff" c={K1} /><Dim x1={x} y1={134} x2={x + w} y2={134} s={`bentang ${id2(N(s.l), 1)} m`} /><T x={160} y={59 + t / 2 + 3} s={`tinggi ${h} cm`} b /></g>; },
    c: [num('l', 'Bentang', 2, 6, 0.5, 'm'), pick('k', 'Jenis balok', ['Balok Induk', 'Balok Anak', 'Ring Balok'])],
    r: (s) => `${N(s.l) * 100} ÷ 16 = ${id2((N(s.l) * 100) / 16, 1)}, jadi minimal ${Math.ceil((N(s.l) * 100) / 16)} cm`,
    fig: [['Bentang 3 m', { l: 3 }], ['Bentang 4 m', {}], ['Bentang 6 m', { l: 6 }]],
    t: [klik('balok', 'Klik baloknya', (s) => !!s.sel), isi('l', 6, 'Isi bentang 6 m. Balok yang disarankan makin tinggi'), pilih('k', 'Balok Anak', 'Ganti jenisnya menjadi Balok Anak. Letaknya tetap')],
  },
  ring: {
    s: { f: 1 },
    v: (s) => { const n = N(s.f); return <g><L d="M20 178H300" w={1.6} />{Array.from({ length: n }, (_, i) => { const y = 178 - (i + 1) * 50; const top = i === n - 1; return <g key={i}><R x={80} y={y} w={160} h={50} f={FILL} />{[80, 154, 228].map((x) => <R key={x} x={x} y={y} w={12} h={50} f="#e9d5ff" c={K1} />)}<R x={76} y={y - 1} w={168} h={top ? 8 : 13} f={top ? '#93c5fd' : '#fca5a5'} /><T x={123} y={y + 32} s={`Lantai ${i + 1}`} b /><T x={252} y={y + 8} s={top ? 'Ring balok' : 'Balok induk'} a="start" size={7.5} /></g>; })}<path d={`M66 ${178 - n * 50 - 1}L160 ${178 - n * 50 - 24}L254 ${178 - n * 50 - 1}Z`} fill="#c2612a" stroke={INK} /></g>; },
    c: [num('f', 'Jumlah lantai', 1, 3, 1)],
    r: (s) => (N(s.f) === 1 ? 'Satu lantai: hanya ring balok di puncak dinding.' : 'Ring balok hanya di lantai teratas. Di bawahnya balok induk.'),
    fig: [['1 lantai', {}], ['2 lantai', { f: 2 }], ['3 lantai', { f: 3 }]],
    t: [isi('f', 2, 'Isi 2 lantai. Ring baloknya pindah ke atas'), isi('f', 3, 'Isi 3 lantai')],
  },
  'balok-gantung': {
    s: { w: 90, sel: false },
    v: (s) => { const z = 0.7; const w = N(s.w) * z; const x = 160 - w / 2; return <g><R x={40} y={24} w={240} h={148} f={WALL} /><L d="M10 172H310" w={1.6} /><Hot id="pintu" do={() => ({ sel: true })}><R x={x} y={62} w={w} h={110} f={s.sel ? '#fff1b0' : '#a9744f'} sw={2} /></Hot><R x={x - 15 * z} y={52} w={w + 30 * z} h={10} f={CON} c={RED} sw={1.4} /><Dim x1={x - 15 * z} y1={44} x2={x} y2={44} s="15" /><Dim x1={x + w} y1={44} x2={x + w + 15 * z} y2={44} s="15" /></g>; },
    c: [num('w', 'Lebar pintu', 70, 260, 10, 'cm')],
    r: (s) => `Panjang balok gantung ${N(s.w)} + 15 + 15 = ${N(s.w) + 30} cm`,
    t: [klik('pintu', 'Klik pintunya. Balok gantung diatur dari sini', (s) => !!s.sel), isi('w', 180, 'Isi lebar pintu 180 cm. Balok gantungnya ikut memanjang')],
  },
  dak: {
    s: { v: false, x: 200, y: 100 },
    v: (s) => { const [x, y] = [N(s.x), N(s.y)]; return <g><path d={`M50 30H270V170H50Z${s.v ? `M140 60V${y}H${x}V60Z` : ''}`} fill={CON} fillRule="evenodd" stroke={INK} strokeWidth={1.6} /><T x={90} y={150} s="Dak lantai 2" b />{!!s.v && <g><L d={`M140 60L${x} ${y}M${x} 60L140 ${y}`} c={SOFT} /><T x={(140 + x) / 2} y={54} s="Void" b /><Grab id="sudut" x={x} y={y} at={(a, b) => ({ x: snap(lim(a, 160, 256), 5), y: snap(lim(b, 80, 156), 5) })} /></g>}</g>; },
    c: [tog('v', 'Void di dak ini')],
    r: (s) => { const v = s.v ? ((N(s.x) - 140) * (N(s.y) - 60)) / 1600 : 0; return `Luas dak = 19,25 − ${id2(v)} = ${id2(19.25 - v)} m²`; },
    fig: [['Dak penuh', {}], ['Dak dengan void', { v: true }]],
    t: [nyala('v', 'Nyalakan void'), seret('sudut', [40, 30], 'Seret dots di sudutnya untuk memperbesar', (s) => N(s.x) > 225)],
  },
  plint: {
    s: { p: 90, d: false },
    v: (s) => { const w = N(s.p) * 0.4; return <g><Room x={70} y={36} w={180} h={124} n="Kamar" /><path d={`M${160 - w / 2} 156H74V40H246V156H${160 + w / 2}`} fill="none" stroke={BLUE} strokeWidth={3} />{!!s.d && <path d="M246 44V152" stroke="#fff" strokeWidth={5} />}<rect x={160 - w / 2} y={155} width={w} height={10} fill="#fff" /><L d={`M${160 - w / 2} 160V${160 + w}`} c={GREEN} w={1.4} /><Hot id="ruas" do={(q) => ({ d: !q.d })}><rect x={238} y={44} width={16} height={108} fill="transparent" /></Hot></g>; },
    c: [num('p', 'Lebar pintu', 60, 160, 10, 'cm')],
    r: (s) => `Plint = ${id2(14.4, 1)} − ${id2(N(s.p) / 100)}${s.d ? ' − 2,90' : ''} = ${id2(14.4 - N(s.p) / 100 - (s.d ? 2.9 : 0))} m`,
    t: [isi('p', 120, 'Isi lebar pintu 120 cm. Plintnya berkurang'), klik('ruas', 'Klik ruas di dinding kanan untuk menghapusnya', (s) => !!s.d), klik('ruas', 'Klik lagi untuk memulihkannya', (s) => !s.d)],
  },
  besi: {
    s: { k: 'Kolom utama K1', n: 8, d: 12, j: 15 },
    v: (s) => { const col = s.k === 'Kolom utama K1'; const kp = s.k === 'Kolom praktis KP'; const [w, h] = col ? [92, 92] : kp ? [60, 60] : [66, 124]; const st = N(s.j) * 1.3; return <g><Sect x={80 - w / 2} y={98 - h / 2} w={w} h={h} n={N(s.n)} dia={N(s.d)} /><T x={80} y={184} s="Penampang" c="#52525b" /><R x={176} y={18} w={48} h={154} f="#e4e4e7" />{[184, 200, 216].map((x) => <L key={x} d={`M${x} 18V172`} c={BESI} w={N(s.d) * 0.2} />)}{Array.from({ length: Math.floor(140 / st) + 1 }, (_, i) => <L key={i} d={`M180 ${26 + i * st}H220`} c={BLUE} w={2} />)}<Dim x1={234} y1={26} x2={234} y2={26 + st} s={`${N(s.j)} cm`} /><T x={200} y={184} s="Dari samping" c="#52525b" /></g>; },
    c: [pick('k', 'Bagian', ['Kolom utama K1', 'Kolom praktis KP', 'Balok induk']), num('n', 'Jumlah batang', 4, 12, 2), num('d', 'Diameter', 8, 19, 1, 'mm'), num('j', 'Jarak begel', 10, 25, 5, 'cm')],
    r: (s) => `${N(s.n)} Ø${N(s.d)}, begel Ø8 jarak ${N(s.j)} cm · ${id2(N(s.n) * kgm(N(s.d)))} kg tulangan utama per meter`,
    fig: [['Kolom utama: 8 Ø12', {}], ['Kolom praktis: 4 Ø8', { k: 'Kolom praktis KP', n: 4, d: 8 }], ['Balok induk: 6 Ø12', { k: 'Balok induk', n: 6 }]],
    t: [isi('d', 16, 'Isi diameter 16 mm'), isi('j', 10, 'Isi jarak begel 10 cm. Begelnya makin rapat'), pilih('k', 'Balok induk', 'Lihat penampang Balok induk')],
  },
  'hitung-besi': {
    s: { d: 12, l: 4, h: 5 },
    v: (s) => { const w = N(s.l) * 38; const x = 160 - w / 2; const h = N(s.h) * 1.3; return <g><R x={x - 18} y={60} w={18} h={62} f="#fca5a5" /><R x={x + w} y={60} w={18} h={62} f="#fca5a5" /><R x={x} y={68} w={w} h={36} f="#e4e4e7" /><L d={`M${x - 14} ${96 - h}V96H${x + w + 14}V${96 - h}`} c={BESI} w={N(s.d) * 0.28} /><Dim x1={x} y1={140} x2={x + w} y2={140} s={`bersih ${id2(N(s.l))} m`} /><Dim x1={x - 14} y1={156} x2={x} y2={156} s="12,5" off={16} /><Dim x1={x + w} y1={156} x2={x + w + 14} y2={156} s="12,5" off={16} /><T x={160} y={48} s={`${id2(N(s.l) + 0.25 + (2 * N(s.h)) / 100)} m per batang`} b c={RED} size={10} /><T x={x - 26} y={56} s={`hak ${N(s.h)}`} size={7} /></g>; },
    c: [num('d', 'Diameter', 6, 19, 1, 'mm'), num('l', 'Jarak bersih', 2, 6, 0.5, 'm'), num('h', 'Hak tiap ujung', 0, 25, 1, 'cm')],
    r: (s) => { const p = N(s.l) + 0.25 + (2 * N(s.h)) / 100; return `${N(s.d)}² ÷ 162 = ${id2(kgm(N(s.d)), 3)} kg/m × ${id2(p)} m = ${id2(kgm(N(s.d)) * p)} kg`; },
    t: [isi('d', 16, 'Isi diameter 16 mm. Lihat berat per meternya'), isi('l', 5, 'Isi jarak bersih 5 m'), isi('h', 14, 'Isi hak 14 cm')],
  },
  begel: {
    s: { u: 8, p: false },
    v: (s) => <g>{[['Kolom', 60], ['Sloof', 160], ['Balok', 260]].map(([n, x], i) => { const d = i === 2 && s.p ? 10 : N(s.u); return <Hot key={n} id={`b${i}`} do={() => (i === 2 ? { p: !s.p } : {})}><Sect x={N(x) - 34} y={50} w={68} h={84} n={4} dia={12} beg={false} /><rect x={N(x) - 29} y={55} width={58} height={74} rx={5} fill="none" stroke={i === 2 && s.p ? RED : BLUE} strokeWidth={d * 0.34} /><T x={N(x)} y={152} s={String(n)} b /><T x={N(x)} y={164} s={`begel Ø${d}`} c={i === 2 && s.p ? RED : INK} /></Hot>; })}</g>,
    c: [pick('u', 'Diameter begel universal', [[6, 'Ø6'], [8, 'Ø8'], [10, 'Ø10']])],
    r: (s) => (s.p ? 'Balok diputus, jadi tetap Ø10.' : 'Semua ikut universal.'),
    t: [pilih('u', 6, 'Pilih Ø6. Ketiganya ikut'), klik('b2', 'Klik Balok untuk memutusnya', (s) => !!s.p), pilih('u', 8, 'Pilih Ø8. Balok tidak ikut lagi'), klik('b2', 'Klik Balok untuk menyambungnya lagi', (s) => !s.p)],
  },
  'stek-kolom': {
    s: { m: 'Dipasang di atas dak', s: 50 },
    v: (s) => { const a = s.m === 'Dipasang di atas dak'; const st = N(s.s) * 0.8; return <g><R x={60} y={86} w={200} h={12} f={CON} /><R x={60} y={98} w={200} h={26} f="#fca5a5" /><R x={140} y={124} w={40} h={62} f="#e9d5ff" c={K1} />{a ? <g><R x={140} y={12} w={40} h={74} f="#f5f3ff" c={K1} dash="4 3" /><R x={140} y={86} w={40} h={38} f="#e9d5ff" c={K1} />{[148, 172].map((x) => <L key={x} d={`M${x} 186V${86 - Math.min(st, 72)}`} c={BESI} w={3} />)}<Dim x1={196} y1={86 - Math.min(st, 72)} x2={196} y2={86} s={`stek ${N(s.s)} cm`} /></g> : <g><R x={140} y={12} w={40} h={112} f="#e9d5ff" c={K1} />{[148, 172].map((x) => <L key={x} d={`M${x} 12V116H${x < 160 ? x + 8 : x - 8}`} c={BESI} w={3} />)}{[153, 167].map((x) => <L key={x} d={`M${x} 186V108`} c="#78716c" w={2.4} />)}</g>}<T x={222} y={114} s="balok" /><T x={226} y={95} s="dak" size={7} /></g>; },
    c: [pick('m', 'Sambungan kolom', ['Dipasang di atas dak', 'Ditanam di balok induk']), num('s', 'Panjang stek', 50, 90, 5, 'cm')],
    fig: 'm',
    t: [isi('s', 80, 'Isi panjang stek 80 cm'), pilih('m', 'Ditanam di balok induk', 'Bandingkan dengan cara Ditanam di balok induk')],
  },
  semen: {
    s: { v: 10, m: 371, k: 50 },
    v: (s) => { const n = Math.ceil((N(s.v) * N(s.m)) / N(s.k)); const c = Math.min(n, 150); return <g>{Array.from({ length: c }, (_, i) => <g key={i}><rect x={12 + (i % 25) * 12} y={168 - Math.floor(i / 25) * 22} width={10.5} height={18} rx={2} fill="#d6d3d1" stroke="#57534e" strokeWidth={0.6} /><rect x={14 + (i % 25) * 12} y={173 - Math.floor(i / 25) * 22} width={6.5} height={5} fill={RED} /></g>)}<T x={160} y={24} s={`${n} sak`} size={15} b />{n > 150 && <T x={300} y={24} s={`+${n - 150} lagi`} a="end" />}</g>; },
    c: [num('v', 'Volume beton', 1, 30, 1, 'm³'), pick('m', 'Mutu', [[326, 'K-175'], [352, 'K-200'], [371, 'K-225'], [413, 'K-300']]), pick('k', 'Isi sak', [[50, '50 kg'], [40, '40 kg']])],
    r: (s) => `${N(s.v)} × ${N(s.m)} ÷ ${N(s.k)} = ${id2((N(s.v) * N(s.m)) / N(s.k), 1)}, dibulatkan ke atas`,
    t: [isi('v', 12, 'Isi volume beton 12 m³'), pilih('m', 326, 'Pilih mutu K-175. Semennya berkurang'), pilih('k', 40, 'Ganti isi sak menjadi 40 kg')],
  },
  tangga: {
    s: { k: 'Lurus', b: false },
    v: (s) => <g transform={s.b ? 'translate(320 0) scale(-1 1)' : undefined}><Stair k={s.k} /></g>,
    c: [pick('k', 'Bentuk', ['Lurus', 'L + bordes', 'L + winder', 'U + bordes']), btn('balik', 'Balik arah naik', (s) => ({ b: !s.b }))],
    fig: 'k',
    t: [pilih('k', 'L + bordes', 'Pilih L + bordes'), pilih('k', 'U + bordes', 'Pilih U + bordes'), tombol('balik', 'Tekan Balik arah naik', (s) => !!s.b)],
  },
  'kenyamanan-tangga': {
    s: { h: 342, r: 0 },
    v: (s) => { const n = Math.max(2, Math.round(N(s.h) / 17.5) + N(s.r)); const R1 = N(s.h) / n; const G = 63 - 2 * R1; const k = 1.3; return <g><L d="M10 176H310" w={1.6} />{(() => { let d = 'M60 176'; for (let i = 0; i < 4; i++) d += `v${-R1 * k}h${G * k}`; return <path d={`${d}V176Z`} fill="#e7d7bd" stroke={INK} />; })()}<Dim x1={50} y1={176 - R1 * k} x2={50} y2={176} s="" /><T x={46} y={180 - (R1 * k) / 2} s={`R ${id2(R1, 1)}`} a="end" b /><Dim x1={60} y1={176 - R1 * k - 8} x2={60 + G * k} y2={176 - R1 * k - 8} s={`G ${id2(G, 1)}`} /><T x={160} y={26} s={`${n} tanjakan`} b size={11} /><T x={160} y={42} s={`2R + G = ${id2(2 * R1 + G, 0)} cm · tanjakan ${R1 < 15 ? 'terlalu landai' : R1 > 19 ? 'terlalu curam' : 'nyaman'}`} c={R1 < 15 || R1 > 19 ? RED : GREEN} b /></g>; },
    c: [num('h', 'Tinggi yang dinaiki', 250, 450, 1, 'cm'), num('r', 'Tambah/kurangi tanjakan', -4, 4, 1)],
    r: (s) => `${N(s.h)} ÷ 17,5 = ${id2(N(s.h) / 17.5, 1)}, dibulatkan menjadi ${Math.round(N(s.h) / 17.5)}`,
    fig: [['Nyaman: R 17,1 dan G 28,8 cm', {}], ['Terlalu curam', { r: -4 }]],
    t: [isi('h', 320, 'Isi tinggi 320 cm'), isi('r', -3, 'Kurangi 3 tanjakan. Tangganya menjadi curam'), isi('r', 0, 'Kembalikan ke 0')],
  },
  trap: {
    s: { n: 2, h: 36, t: true, p: 0 },
    v: (s) => { const o: IsoO = { ox: 130, oy: 78, k: 30 }; const n = N(s.n); const r = N(s.h) / 100 / n; const x0 = 2.2; const top = N(s.h) / 100; const p = s.t ? N(s.p) / 20 : 0; return <g><Poly3 o={o} p={[[2, -0.4, 0], [4.6, -0.4, 0], [4.6, 3, 0], [2, 3, 0]]} c="#cfe3c4" /><Box o={o} x={0} y={0} w={x0} d={2.6} h={top} c={CON} />{Array.from({ length: n - 1 }, (_, i) => n - 1 - i).reverse().map((_, i) => { const z = top - (i + 1) * r; return <Box key={i} o={o} x={x0 + i * 0.35 + p * 0} y={0.7} w={0.35} d={1.2} h={z} c="#d9c39c" />; })}{s.t ? null : <Dim x1={250} y1={40} x2={300} y2={40} s="dari ±0,00" />}</g>; },
    c: [num('n', 'Jumlah tanjakan', 2, 4, 1), num('h', 'Tinggi teras', 20, 50, 2, 'cm'), tog('t', 'Menempel ke Ruangan')],
    r: (s) => { const r = N(s.h) / N(s.n); return `${N(s.n) - 1} anak tangga, tiap tanjakan ${id2(r, 1)} cm${r > 20 ? '. Terlalu tinggi, batasnya 20 cm' : ''}`; },
    fig: [['1 anak tangga', {}], ['2 anak tangga', { n: 3, h: 48 }], ['3 anak tangga', { n: 4, h: 50 }]],
    t: [isi('h', 48, 'Isi tinggi teras 48 cm. Tanjakannya terlalu tinggi'), isi('n', 3, 'Tambah menjadi 3 tanjakan'), nyala('t', 'Matikan Menempel ke Ruangan supaya trap berdiri bebas', false)],
  },
  'railing-tangga': {
    s: { a: false, b: false, h: 90 },
    v: (s) => { const [n, r, g, k] = [9, 17.5, 28, 0.6]; const at = (i: number): [number, number] => [50 + (i + 0.5) * g * k, 176 - (i + 1) * r * k]; const h = N(s.h) * 0.6; const [p, q] = [at(0), at(8)]; return <g><L d="M10 176H310" w={1.6} /><Side n={n} r={r} g={g} x0={50} y0={176} k={k} />{([['a', p], ['b', q]] as [string, [number, number]][]).map(([kk, [x, y]]) => (s[kk] ? <L key={kk} d={`M${x} ${y}V${y - h}`} w={3} /> : <Hot key={kk} id={kk} do={() => ({ [kk]: true })}><circle cx={x} cy={y - 4} r={12} fill={YEL} fillOpacity={0.5} stroke="#b8860b" /></Hot>))}{!!s.a && !!s.b && <g>{Array.from({ length: 7 }, (_, i) => { const [x, y] = at(i + 1); return <L key={i} d={`M${x} ${y}V${y - h}`} c={SOFT} w={1.4} />; })}<L d={`M${p[0]} ${p[1] - h}L${q[0]} ${q[1] - h}`} w={4} /></g>}</g>; },
    c: [num('h', 'Tinggi pegangan', 70, 110, 5, 'cm')],
    fig: [['Tiang di ujung bawah dan atas, pegangan tersambung', { a: true, b: true }]],
    t: [klik('a', 'Klik anak tangga pertama untuk menaruh tiang', (s) => !!s.a), klik('b', 'Klik anak tangga terakhir. Pegangannya tersambung', (s) => !!s.b), isi('h', 100, 'Isi tinggi pegangan 100 cm')],
  },
  'bawah-tangga': {
    s: { on: false, x: 200 },
    v: (s) => { const [n, r, g, k] = [15, 17.5, 28, 0.6]; const x0 = 24; const y0 = 178; const m = r / g; const x = N(s.x); const top = (q: number) => y0 - (q - x0 - 12) * m + 6; return <g><L d="M10 178H310" w={1.6} /><Side n={n} r={r} g={g} x0={x0} y0={y0} k={k} />{!!s.on && <g><path d={`M${x} 178V${top(x)}L276 ${top(276)}V178Z`} fill="#fff1b0" stroke={INK} strokeWidth={2.4} /><T x={(x + 276) / 2} y={160} s="Gudang" b /><circle cx={256} cy={top(256) + 5} r={3.5} fill={YEL} stroke="#b8860b" /><Grab id="dinding" x={x} y={150} at={(nx) => ({ x: snap(lim(nx, 130, 230), 4) })} /></g>}</g>; },
    c: [tog('on', 'Ruangan di bawah tangga')],
    r: (s) => (s.on ? `Tinggi dinding depannya ${id2(((N(s.x) - 36) * 0.625 - 6) / 60)} m, mengikuti kemiringan tangga` : 'Ruang di bawah tangga masih kosong.'),
    fig: [['Kosong', {}], ['Gudang di bawah tangga', { on: true, x: 170 }]],
    t: [nyala('on', 'Nyalakan ruangan di bawah tangga'), seret('dinding', [-40, 0], 'Seret dindingnya ke kiri. Tingginya ikut berubah', (s) => N(s.x) < 175)],
  },
  mezzanine: {
    s: { k: 'Mezzanine', e: 2.5 },
    v: (s) => { const o: IsoO = { ox: 140, oy: 84, k: 25 }; const e = s.k === 'Mezzanine' ? N(s.e) * 0.72 : 0.62; return <g><Poly3 o={o} p={[[0, 0, 0], [5, 0, 0], [5, 3, 0], [0, 3, 0]]} c={FILL} />{s.k === 'Mezzanine' ? <g>{[[0, 0], [2.3, 0], [0, 2.8], [2.3, 2.8]].map(([x, y]) => <Box key={`${x}${y}`} o={o} x={x} y={y} w={0.2} d={0.2} h={e} c="#d946ef" />)}<Box o={o} x={0} y={0} z={e} w={2.5} d={3} h={0.16} c={CON} a={0.9} /></g> : <Box o={o} x={0} y={0} w={2.5} d={3} h={e} c="#d6c3a5" />}{Array.from({ length: s.k === 'Mezzanine' ? 7 : 3 }, (_, i, ) => { const n = s.k === 'Mezzanine' ? 7 : 3; return <Box key={i} o={o} x={2.5 + i * 0.28} y={1} w={0.28} d={0.9} h={(e * (n - i)) / (n + 1)} c="#e7d7bd" />; })}</g>; },
    c: [pick('k', 'Jenis', ['Mezzanine', 'Split level']), num('e', 'Elevasi mezzanine', 1.2, 4.5, 0.1, 'm')],
    r: (s) => (s.k === 'Split level' ? 'Split level: lantai diurug, tidak ada ruang di bawahnya.' : `Tinggi di bawahnya ${id2(N(s.e) - 0.27)} m${N(s.e) - 0.27 < 2.1 ? '. Kurang dari 2,1 m, muncul peringatan' : ''}`),
    fig: 'k',
    t: [isi('e', 2.2, 'Isi elevasi 2,2 m. Muncul peringatan tinggi'), isi('e', 2.8, 'Isi elevasi 2,8 m'), pilih('k', 'Split level', 'Bandingkan dengan Split level')],
  },
  atap: {
    s: { k: 'Perisai (limasan)', a: 30, n: 50 },
    v: (s) => <Roof k={s.k} a={N(s.a)} nok={N(s.n)} />,
    c: [pick('k', 'Bentuk atap', ROOF), num('a', 'Kemiringan', 5, 50, 5, '°'), num('n', 'Letak nok (Pelana)', 10, 90, 10, '%')],
    fig: 'k',
    t: [isi('a', 40, 'Isi kemiringan 40°'), pilih('k', 'Pelana', 'Pilih Pelana'), isi('n', 30, 'Isi letak nok 30%. Puncaknya bergeser'), pilih('k', 'Pelana satu sisi', 'Pilih Pelana satu sisi')],
  },
  genteng: {
    s: { b: 'Genteng keramik', a: 30 },
    v: (s) => { const b = String(s.b); const c = { 'Genteng keramik': '#a33b2a', 'Genteng beton': '#6b7280', Spandek: '#5b7f95' }[b] ?? '#999'; const flat = b === 'Spandek'; const an = N(s.a); return <g><g>{flat ? <g><rect x={30} y={20} width={180} height={150} fill={c} stroke={INK} />{Array.from({ length: 14 }, (_, i) => <L key={i} d={`M${42 + i * 12.5} 20V170`} c="#dbeafe" w={2} />)}</g> : Array.from({ length: 6 }, (_, r) => Array.from({ length: 7 }, (_, i) => <path key={`${r}${i}`} d={`M${30 + i * 26 - (r % 2 && b === 'Genteng beton' ? 0 : 0)} ${20 + r * 25}h26v${b === 'Genteng keramik' ? 22 : 25}q-13 ${b === 'Genteng keramik' ? 10 : 3} -26 0z`} fill={c} stroke="#00000066" strokeWidth={0.9} />))}</g><g transform={`translate(226 168) rotate(${-an})`}><rect width={86} height={6} fill={c} stroke={INK} /></g><L d="M226 168H306" /><T x={266} y={184} s={`${an}°`} b c={b === 'Genteng keramik' && an < 30 ? RED : INK} /></g>; },
    c: [pick('b', 'Material atap', ['Genteng keramik', 'Genteng beton', 'Spandek']), num('a', 'Kemiringan atap', 5, 45, 5, '°')],
    r: (s) => (s.b === 'Genteng keramik' && N(s.a) < 30 ? 'Terlalu landai. Genteng keramik minimal 30°.' : s.b === 'Spandek' ? 'Lembaran, boleh dipakai di atap yang landai.' : 'Kemiringannya cukup.'),
    fig: 'b',
    t: [isi('a', 20, 'Isi kemiringan 20°. Lihat peringatannya'), pilih('b', 'Spandek', 'Ganti ke Spandek'), pilih('b', 'Genteng keramik', 'Kembali ke Genteng keramik'), isi('a', 35, 'Isi kemiringan 35°')],
  },
  'rangka-atap': {
    s: { a: 30, j: 1 },
    v: (s) => { const o: IsoO = { ox: 146, oy: 82, k: 26 }; const [w, d] = [4.6, 3.4]; const h = Math.tan((N(s.a) * Math.PI) / 180) * (d / 2); const n = Math.floor(w / N(s.j)) + 1; const p = (x: number, y: number, z: number) => iso(o, x, y, z).join(' '); return <g><Poly3 o={o} p={[[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]]} c={FILL} />{Array.from({ length: n }, (_, i) => { const x = Math.min(w, i * N(s.j)); return <g key={i}><L d={`M${p(x, 0, 0)}L${p(x, d / 2, h)}L${p(x, d, 0)}Z`} c="#475569" w={2.2} /><L d={`M${p(x, d / 2, 0)}L${p(x, d / 2, h)}M${p(x, d / 4, h / 2)}L${p(x, d / 2, 0)}L${p(x, (3 * d) / 4, h / 2)}`} c="#64748b" w={1.2} /></g>; })}{Array.from({ length: 6 }, (_, i) => { const t = (i + 0.4) / 6; return <L key={i} d={`M${p(0, d - (t * d) / 2, h * t)}L${p(w, d - (t * d) / 2, h * t)}`} c="#c2612a" w={1} />; })}</g>; },
    c: [num('a', 'Kemiringan', 10, 45, 5, '°'), num('j', 'Jarak kuda-kuda', 0.8, 1.5, 0.1, 'm')],
    r: (s) => `100 m² datar ÷ cos ${N(s.a)}° = ${id2(100 / Math.cos((N(s.a) * Math.PI) / 180), 1)} m² atap miring`,
    fig: [['Kemiringan 20°', { a: 20 }], ['Kemiringan 40°', { a: 40 }], ['Kuda-kuda lebih rapat', { j: 0.8 }]],
    t: [isi('a', 40, 'Isi kemiringan 40°. Luas miringnya bertambah'), isi('j', 0.8, 'Isi jarak kuda-kuda 0,8 m. Jumlahnya bertambah')],
  },
  'kuda-kuda': {
    s: { v: false, m: 'Pintu swing tunggal', o: false },
    v: (s) => { const op = !!s.o; const m = String(s.m); return <g><L d="M10 180H310" w={1.6} /><path d="M40 84L160 22L280 84Z" fill="#fff" stroke={INK} strokeWidth={3} /><R x={52} y={84} w={216} h={8} f={CON} /><R x={52} y={92} w={8} h={88} f={WALL} /><R x={260} y={92} w={8} h={88} f={WALL} />{[100, 220].map((x) => <R key={x} x={x - 3} y={x === 100 ? 54 : 54} w={6} h={30} f="#e9d5ff" c={K1} />)}<T x={106} y={140} s="Lantai atas" b />{!!s.v && <g><rect x={150} y={82} width={36} height={12} fill="#fff" /><g stroke={INK} strokeWidth={1.6}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M156 ${98 + i * 12}h16`} />)}<path d="M156 92V180M172 92V180" /></g><Hot id="tutup" do={(q) => ({ o: !q.o })}><rect x={144} y={68} width={48} height={26} fill="transparent" />{m === 'Pintu geser' ? <R x={op ? 188 : 150} y={80} w={36} h={4} f={YEL} /> : m === 'Pintu swing double' ? <g><path d={op ? 'M150 82V64M186 82V64' : 'M150 82H186'} stroke="#b8860b" strokeWidth={4} /></g> : m === 'Pintu angkat lepas' ? <R x={op ? 200 : 150} y={op ? 76 : 80} w={36} h={4} f={YEL} /> : <path d={op ? 'M150 82V48' : 'M150 82H186'} stroke="#b8860b" strokeWidth={4} />}</Hot></g>}</g>; },
    c: [tog('v', 'Manhole ke ruang kuda-kuda'), pick('m', 'Tutup', ['Pintu swing tunggal', 'Pintu swing double', 'Pintu geser', 'Pintu angkat lepas'])],
    fig: [['Tanpa akses', {}], ['Swing tunggal', { v: true, o: true }], ['Swing double', { v: true, o: true, m: 'Pintu swing double' }], ['Geser', { v: true, o: true, m: 'Pintu geser' }]],
    t: [nyala('v', 'Nyalakan manhole. Tangga monyetnya ikut'), klik('tutup', 'Klik tutupnya untuk membuka', (s) => !!s.o), pilih('m', 'Pintu geser', 'Ganti tutupnya menjadi Pintu geser')],
  },
};
void [Btn, Man, W, tekan, slot];
export type { S };
