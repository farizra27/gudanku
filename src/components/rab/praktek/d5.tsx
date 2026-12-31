/** Praktek: Finishing, Kelistrikan, Pemipaan, Taman & kolam. */
import React from 'react';
import { BLUE, Box, btn, Btn, CON, Dim, DoorP, FILL, flip, Grab, GREEN, has, Hot, id2, INK, isi, iso, klik, L, lim, N, num, nyala, pick, pilih, Poly3, R, RED, Room, seret, snap, SOFT, T, tekan, tog, tombol, Tree, YEL, type IsoO, type Prak, type S } from './kit';

const WALL = '#e7e2d6';
const SOIL = '#d6c3a5';
const WATER = '#0284c7';
const DIRTY = '#92400e';
const P3 = (o: IsoO, x: number, y: number, z: number) => iso(o, x, y, z).join(' ');

/** Kamar isometri yang terbuka di depan: lantai, dinding belakang kiri (x = 0) dan belakang kanan (y = 0). */
const RO: IsoO = { ox: 160, oy: 76, k: 25 };
const [RW, RD, RH] = [4, 3.4, 2.7];
const Kamar = ({ a = '#efe9db', b = '#e4dccb', f = '#e8dcc5', children }: { a?: string; b?: string; f?: string; children?: React.ReactNode }) => (
  <g>
    <Poly3 o={RO} p={[[0, 0, 0], [RW, 0, 0], [RW, RD, 0], [0, RD, 0]]} c={f} />
    <Poly3 o={RO} p={[[0, 0, 0], [0, RD, 0], [0, RD, RH], [0, 0, RH]]} c={a} />
    <Poly3 o={RO} p={[[0, 0, 0], [RW, 0, 0], [RW, 0, RH], [0, 0, RH]]} c={b} />
    {children}
  </g>
);
const Tiles = ({ nx, ny, c = '#a8a29e' }: { nx: number; ny: number; c?: string }) => <g>{Array.from({ length: nx - 1 }, (_, i) => <L key={`x${i}`} d={`M${P3(RO, ((i + 1) * RW) / nx, 0, 0)}L${P3(RO, ((i + 1) * RW) / nx, RD, 0)}`} c={c} w={0.7} />)}{Array.from({ length: ny - 1 }, (_, i) => <L key={`y${i}`} d={`M${P3(RO, 0, ((i + 1) * RD) / ny, 0)}L${P3(RO, RW, ((i + 1) * RD) / ny, 0)}`} c={c} w={0.7} />)}</g>;
/** Lampu di denah. */
const Lamp = ({ x, y, on = true, r = 5 }: { x: number; y: number; on?: boolean; r?: number }) => <g>{on && <circle cx={x} cy={y} r={r * 2.6} fill="#fde047" fillOpacity={0.28} />}<circle cx={x} cy={y} r={r} fill={on ? '#fde047' : '#fff'} stroke="#b45309" strokeWidth={1.3} /><path d={`M${x - r * 0.7} ${y - r * 0.7}l${r * 1.4} ${r * 1.4}M${x + r * 0.7} ${y - r * 0.7}l-${r * 1.4} ${r * 1.4}`} stroke="#b45309" strokeWidth={0.8} /></g>;
const Bed = ({ x, y, w = 50, h = 64 }: { x: number; y: number; w?: number; h?: number }) => <g><R x={x - w / 2} y={y - h / 2} w={w} h={h} f="#fff" rx={3} /><R x={x - w / 2 + 5} y={y - h / 2 + 4} w={w / 2 - 7} h={12} f="#e4e4e7" rx={3} /><R x={x + 2} y={y - h / 2 + 4} w={w / 2 - 7} h={12} f="#e4e4e7" rx={3} /><L d={`M${x - w / 2} ${y - h / 2 + 22}h${w}`} /></g>;
/** Potongan ruangan: dak, balok, plafon. */
const Sec = ({ clear = 0, lv = 0, drop = 0, wide = 0, kind = '', led, children }: { clear?: number; lv?: number; drop?: number; wide?: number; kind?: string; led?: boolean; children?: React.ReactNode }) => {
  const y = 62 + clear;
  const z = y + (lv ? drop : 0);
  const w = wide;
  const d = kind === 'Bingkai keliling' ? `M46 ${z}H${46 + w}V${y}H${274 - w}V${z}H274` : kind === 'Pulau tengah' ? `M46 ${y}H${46 + w}V${z}H${274 - w}V${y}H274` : kind === 'Satu sisi' ? `M46 ${z}H${46 + w}V${y}H274` : `M46 ${y}H274`;
  const e: [number, number][] = kind === 'Bingkai keliling' ? [[46 + w, 1], [274 - w, -1]] : kind === 'Pulau tengah' ? [[46 + w, -1], [274 - w, 1]] : [[46 + w, 1]];
  return <g><R x={30} y={26} w={260} h={12} f={CON} /><R x={34} y={38} w={12} h={24} f="#fca5a5" /><R x={274} y={38} w={12} h={24} f="#fca5a5" /><R x={36} y={62} w={9} h={112} f={WALL} /><R x={275} y={62} w={9} h={112} f={WALL} /><L d="M20 174H300" w={1.6} />{children}<L d={d} c="#475569" w={3} />{led && lv > 0 && e.map(([x, q], i) => <g key={i}><circle cx={x + q * 5} cy={y + drop / 2} r={11} fill="#fde047" fillOpacity={0.4} /><circle cx={x + q * 3} cy={y + drop / 2} r={3} fill="#f59e0b" /></g>)}</g>;
};
const KITCH: IsoO = { ox: 130, oy: 96, k: 38 };
const ANG = ['0', '90', '180', '270'];
void ANG;

/** Lampu dan saklar di denah: nyala menurut tombolnya. */
const flow = (d: string, c = '#f59e0b') => <path d={d} fill="none" stroke={c} strokeWidth={1.6} strokeDasharray="5 3" />;

const TANK = (s: S) => ((N(s.p) - 0.3) * (N(s.l) - 0.3) * (N(s.d) - 0.2)) * 1000;

export const D5: Record<string, Prak> = {
  cat: {
    s: { a: '#efe9db', b: '', sel: '' },
    v: (s) => { const own = s.b || s.a; return <Kamar a={s.a} b={s.a}><Hot id="sisi" do={() => ({ sel: 'b' })}><Poly3 o={RO} p={[[0, 0, 0], [RW, 0, 0], [RW, 0, RH], [0, 0, RH]]} c={own} line={s.sel ? '#b8860b' : undefined} />{s.sel ? <path d={`M${P3(RO, 0, 0, 0)}L${P3(RO, RW, 0, 0)}L${P3(RO, RW, 0, RH)}L${P3(RO, 0, 0, RH)}Z`} fill="none" stroke="#b8860b" strokeWidth={2.4} /> : null}</Hot></Kamar>; },
    c: [pick('a', 'Warna dalam universal', [['#efe9db', 'Krem'], ['#dfe9e4', 'Hijau muda'], ['#e2e8f0', 'Abu kebiruan']]), pick('b', 'Warna sisi yang dipilih', [['', 'Ikut universal'], ['#b45f43', 'Terakota'], ['#3f5e6b', 'Biru tua']])],
    r: (s) => (s.b ? 'Sisi kanan diputus dari universal.' : 'Semua sisi ikut warna universal.'),
    fig: [['Semua ikut universal', {}], ['Satu sisi berwarna sendiri', { b: '#b45f43' }]],
    t: [pilih('a', '#dfe9e4', 'Pilih warna universal Hijau muda'), klik('sisi', 'Klik dinding kanan', (s) => !!s.sel), pilih('b', '#b45f43', 'Beri warna Terakota hanya di sisi itu'), pilih('a', '#e2e8f0', 'Ganti universal. Sisi terakota tidak ikut')],
  },
  keramik: {
    s: { u: 60, p: 3 },
    v: (s) => { const n = (4 * 100) / N(s.u); const m = (3 * 100) / N(s.u); const z = 46; const w = 4 * z; const h = 3 * z; const c = (N(s.u) / 100) * z; return <g><R x={68} y={30} w={w} h={h} f="#f3ede0" sw={2} />{Array.from({ length: Math.ceil(n) }, (_, i) => Array.from({ length: Math.ceil(m) }, (_, j) => { const cw = Math.min(c, w - i * c); const ch = Math.min(c, h - j * c); const cut = cw < c - 0.1 || ch < c - 0.1; return <rect key={`${i}-${j}`} x={68 + i * c} y={30 + j * c} width={cw} height={ch} fill={cut ? '#fde68a' : '#f3ede0'} stroke="#a8a29e" strokeWidth={0.8} />; }))}<T x={160} y={184} s="Kuning = keping yang dipotong" c="#52525b" /></g>; },
    c: [pick('u', 'Ukuran keramik', [[30, '30 × 30'], [40, '40 × 40'], [60, '60 × 60'], [80, '80 × 80'], [100, '100 × 100']])],
    r: (s) => { const n = Math.ceil(400 / N(s.u) - 0.001) * Math.ceil(300 / N(s.u) - 0.001); return `Ruangan 4 × 3 m: ${n} keping, dengan cadangan 3% menjadi ${Math.ceil(n * 1.03)}`; },
    fig: [['60 × 60: ada potongan di tepi', {}], ['100 × 100: pas, tanpa potongan', { u: 100 }], ['30 × 30: nat lebih rapat', { u: 30 }]],
    t: [pilih('u', 80, 'Pilih 80 × 80. Lihat keping yang harus dipotong'), pilih('u', 100, 'Pilih 100 × 100. Tidak ada potongan'), pilih('u', 30, 'Pilih 30 × 30')],
  },
  'desain-lantai': {
    s: { g: '', on: false },
    v: (s) => { const M = ({ x, y, w }: { x: number; y: number; w: number }) => <g transform={`translate(${x} ${y}) scale(${w / 40})`}><rect width={40} height={40} fill={s.g === 'Marmer' ? '#f4f4f5' : '#f6efe0'} stroke="#a8a29e" strokeWidth={0.8} />{s.g === 'Marmer' ? <path d="M0 12q12 8 20 2t20 6M6 40q4 -14 16 -16t18 -12M0 28q8 -2 12 6" fill="none" stroke="#a1a1aa" strokeWidth={1.4} /> : <g fill="none" stroke="#1d4e89" strokeWidth={2}><path d="M20 4L36 20L20 36L4 20Z" /><circle cx={20} cy={20} r={6} fill="#e0a458" /><path d="M0 0l8 8M40 0l-8 8M0 40l8 -8M40 40l-8 -8" /></g>}</g>; return <g><T x={52} y={34} s="Satu gambar" b />{s.g ? <M x={22} y={44} w={60} /> : <R x={22} y={44} w={60} h={60} f="#f4f4f5" c={SOFT} dash="4 3" />}<T x={208} y={20} s="Lantai ruangan" b />{s.on && s.g ? Array.from({ length: 20 }, (_, i) => <M key={i} x={118 + (i % 5) * 36} y={30 + Math.floor(i / 5) * 36} w={36} />) : <R x={118} y={30} w={180} h={144} f="#f3ede0" />}</g>; },
    c: [pick('g', 'Input Design: gambar satu keping', [['Marmer', 'marmer.jpg'], ['Kunci', 'motif-kunci.png']]), btn('simpan', 'Simpan desain', (s) => (s.g ? { on: true } : {}))],
    fig: [['Marmer', { g: 'Marmer', on: true }], ['Motif kunci', { g: 'Kunci', on: true }]],
    t: [pilih('g', 'Kunci', 'Pilih motif-kunci.png'), tombol('simpan', 'Tekan Simpan desain. Lantainya langsung memakainya', (s) => !!s.on), pilih('g', 'Marmer', 'Ganti dengan marmer.jpg')],
  },
  'keramik-universal': {
    s: { on: false, m: 'Kotak', p: false },
    v: (s) => { const Mot = ({ x, y, w, h, m }: { x: number; y: number; w: number; h: number; m: string }) => <g><rect x={x} y={y} width={w} height={h} fill={FILL} />{m && Array.from({ length: Math.floor(w / 14) * Math.floor(h / 14) }, (_, i) => { const n = Math.floor(w / 14); const [a, b] = [x + (i % n) * 14 + 2, y + Math.floor(i / n) * 14 + 2]; return m === 'Kotak' ? <rect key={i} x={a} y={b} width={14} height={14} fill="#eef2f7" stroke="#94a3b8" strokeWidth={0.7} /> : m === 'Kayu' ? <rect key={i} x={a} y={b} width={14} height={14} fill={i % 3 ? '#c79a6b' : '#b88657'} stroke="#8a5a33" strokeWidth={0.5} /> : <rect key={i} x={a} y={b} width={14} height={14} fill={(i + Math.floor(i / n)) % 2 ? '#27272a' : '#fafafa'} stroke="#71717a" strokeWidth={0.4} />; })}</g>; return <g>{([['Kamar 1', 24, 34, 88, 88], ['Ruang keluarga', 118, 34, 178, 60], ['Dapur', 118, 100, 88, 60]] as [string, number, number, number, number][]).map(([n, x, y, w, h], i) => { const m = !s.on ? '' : i === 2 && s.p ? 'Catur' : String(s.m); return <Hot key={n} id={`r${i}`} do={() => (i === 2 ? { p: !s.p } : {})}><Mot x={x} y={y} w={w} h={h} m={m} /><rect x={x} y={y} width={w} height={h} fill="none" stroke={INK} strokeWidth={3} /><rect x={x + 4} y={y + 4} width={n.length * 5 + 6} height={12} fill="#fff" rx={2} /><T x={x + 7} y={y + 13} s={n} a="start" b /></Hot>; })}{!!s.p && <T x={250} y={132} s="rantai terputus" c={RED} b />}</g>; },
    c: [tog('on', 'Keramik lantai universal'), pick('m', 'Motif', ['Kotak', 'Kayu', 'Catur'])],
    fig: [['Semua ruangan ikut', { on: true, m: 'Kayu' }], ['Dapur diputus', { on: true, m: 'Kayu', p: true }]],
    t: [nyala('on', 'Nyalakan Keramik lantai universal'), pilih('m', 'Kayu', 'Pilih motif Kayu. Semua ruangan ikut'), klik('r2', 'Klik Dapur untuk memutus rantainya', (s) => !!s.p), pilih('m', 'Kotak', 'Ganti motif universal. Dapur tidak ikut')],
  },
  plafon: {
    s: { c: 30 },
    v: (s) => { const y = 62 + N(s.c) * 0.7; const bad = N(s.c) < 20; return <Sec clear={N(s.c) * 0.7}><L d={`M50 ${68}L270 ${76}`} c={DIRTY} w={5} /><T x={160} y={56} s="pipa air kotor" c={DIRTY} size={7} />{bad && <T x={160} y={y + 26} s="Pipa keluar dari plafon" c={RED} b />}<Dim x1={56} y1={62} x2={56} y2={y} s="" /><Dim x1={262} y1={y} x2={262} y2={174} s="" /><T x={160} y={130} s="Ruangan" b /></Sec>; },
    c: [num('c', 'Ceiling Clearance', 0, 80, 5, 'cm')],
    r: (s) => (N(s.c) === 0 ? 'Clearance 0: plafon tepat di bawah balok induk.' : `Plafon ${N(s.c)} cm di bawah balok induk.`),
    fig: [['Clearance 0: tepat di bawah balok', { c: 0 }], ['Clearance 30 cm: pipa tersembunyi', {}], ['Clearance 60 cm', { c: 60 }]],
    t: [isi('c', 10, 'Isi 10 cm. Pipanya keluar dari plafon'), isi('c', 40, 'Isi 40 cm. Pipanya tersembunyi lagi')],
  },
  'plafon-tingkat': {
    s: { k: 'Bingkai keliling', d: 10, w: 50, l: false },
    v: (s) => <Sec clear={6} lv={1} drop={N(s.d) * 1.2} wide={N(s.w) * 0.8} kind={s.k} led={!!s.l}><T x={160} y={140} s="Ruangan, dilihat dari samping" c="#52525b" /></Sec>,
    c: [pick('k', 'Bentuk', ['Bingkai keliling', 'Pulau tengah', 'Satu sisi']), num('d', 'Turun', 5, 30, 5, 'cm'), num('w', 'Lebar bingkai', 20, 100, 10, 'cm'), tog('l', 'LED di tepinya')],
    fig: 'k',
    t: [nyala('l', 'Nyalakan LED di tepinya'), pilih('k', 'Pulau tengah', 'Pilih Pulau tengah'), isi('d', 20, 'Isi turun 20 cm')],
  },
  'kisi-rak': {
    s: { x: 100, w: 5, g: 4, r: false },
    v: (s) => { const x = N(s.x); const n = Math.floor(120 / ((N(s.w) + N(s.g)) * 1.1)); return <g><R x={24} y={22} w={272} h={150} f={WALL} /><L d="M10 172H310" w={1.6} /><R x={228} y={62} w={46} h={110} f="#a9744f" sw={2} /><Grab id="kisi" x={x} y={90} at={(nx) => ({ x: snap(lim(nx, 32, 104), 2) })}><rect x={x} y={26} width={120} height={146} fill="#3f3f46" fillOpacity={0.12} />{Array.from({ length: n }, (_, i) => <R key={i} x={x + i * (N(s.w) + N(s.g)) * 1.1} y={26} w={N(s.w) * 1.1} h={146} f="#b07d4f" sw={0.6} />)}</Grab>{!!s.r && [66, 98, 130].map((y) => <g key={y}><R x={x + 14} y={y} w={92} h={6} f="#7a4b2a" /><rect x={x + 14} y={y + 6} width={92} height={5} fill="#fde047" fillOpacity={0.7} /></g>)}</g>; },
    c: [num('w', 'Lebar kisi', 1, 12, 1, 'cm'), num('g', 'Sela kisi', 0, 12, 1, 'cm'), tog('r', 'Rak 3 papan dengan LED')],
    fig: [['Kisi 5 cm, sela 4 cm', {}], ['Kisi rapat', { w: 3, g: 1 }], ['Kisi dengan rak', { r: true }]],
    t: [seret('kisi', [-50, 0], 'Seret kisinya di sepanjang dinding', (s) => N(s.x) < 70), isi('g', 8, 'Isi sela 8 cm supaya lebih renggang'), nyala('r', 'Nyalakan rak di depannya')],
  },
  'ornamen-dinding': {
    s: { n: 0, w: 5 },
    v: (s) => { const n = N(s.n); const c = n ? 248 / n : 248; return <g><R x={24} y={22} w={272} h={150} f="#dfe5e1" /><L d="M10 172H310" w={1.6} />{Array.from({ length: n }, (_, i) => <g key={i}><rect x={38 + i * c + 5} y={38} width={c - 14} height={78} fill="none" stroke="#fff" strokeWidth={N(s.w)} /><rect x={38 + i * c + 5} y={126} width={c - 14} height={34} fill="none" stroke="#fff" strokeWidth={N(s.w)} /></g>)}</g>; },
    c: [num('n', 'Jumlah bingkai list', 0, 5, 1), num('w', 'Lebar list', 2, 8, 1, 'cm')],
    fig: [['Dinding polos', {}], ['Tiga bingkai list', { n: 3 }], ['List lebih tebal', { n: 2, w: 8 }]],
    t: [isi('n', 3, 'Isi 3 bingkai list'), isi('w', 8, 'Isi lebar list 8 cm')],
  },
  waterproofing: {
    s: { h: 50 },
    v: (s) => { const h = N(s.h) / 100; const o = RO; return <Kamar><Poly3 o={o} p={[[0, 0, 0], [RW, 0, 0], [RW, RD, 0], [0, RD, 0]]} c="#38bdf8" a={0.6} /><Poly3 o={o} p={[[0, 0, 0], [0, RD, 0], [0, RD, h], [0, 0, h]]} c="#0ea5e9" a={0.65} /><Poly3 o={o} p={[[0, 0, 0], [RW, 0, 0], [RW, 0, h], [0, 0, h]]} c="#0ea5e9" a={0.65} /></Kamar>; },
    c: [pick('h', 'Naik ke dinding', [[50, '50 cm'], [120, '120 cm'], [180, '180 cm'], [270, 'Sampai atas']])],
    r: (s) => `Kamar mandi 1,5 × 2 m: 3 + 7 × ${id2(N(s.h) / 100, 1)} = ${id2(3 + (7 * N(s.h)) / 100, 1)} m²`,
    fig: 'h',
    t: [pilih('h', 120, 'Pilih naik 120 cm'), pilih('h', 270, 'Pilih sampai atas. Lihat luasnya')],
  },
  'kamar-mandi': {
    s: { x: 170, on: false, n: false },
    v: (s) => <g><Room x={60} y={30} w={200} h={130} /><DoorP x={210} y={160} w={34} dir={-1} /><R x={74} y={44} w={26} h={34} f="#fff" rx={8} /><R x={76} y={42} w={22} h={10} f="#fff" rx={2} /><T x={87} y={92} s="WC" /><circle cx={236} cy={52} r={6} fill="#e0f2fe" stroke={BLUE} /><T x={236} y={70} s="Shower" size={7} />{!!s.on && <Grab id="kaca" x={N(s.x)} y={74} at={(x) => ({ x: snap(lim(x, 120, 200), 4) })}><rect x={N(s.x) - 8} y={33} width={16} height={84} fill="transparent" /><L d={`M${N(s.x)} 34V114`} c={BLUE} w={4} /></Grab>}{!!s.n && <R x={206} y={26} w={22} h={8} f={YEL} />}<path d="M190 130l24 -40m-6 2l6 -2l1 6" fill="none" stroke={RED} strokeWidth={1.2} /><rect x={218} y={80} width={8} height={8} fill="#fff" stroke={INK} /><T x={182} y={142} s="miring 1% ke floor drain" size={7} c={RED} /></g>,
    c: [tog('on', 'Shower screen kaca'), tog('n', 'Niche (ceruk dinding)')],
    r: (s) => (s.on ? `Area shower ${id2((257 - N(s.x)) / 60)} m lebar` : 'Belum ada shower screen.'),
    fig: [['Shower screen dan niche', { on: true, n: true }]],
    t: [nyala('on', 'Nyalakan shower screen'), seret('kaca', [-30, 0], 'Geser kacanya ke kiri', (s) => N(s.x) < 150), nyala('n', 'Nyalakan niche. Terlihat kuning di dinding atas')],
  },
  furniture: {
    s: { x: 45, y: 90, r: 0, sel: false },
    v: (s) => { const on = N(s.x) > 110; return <g><R x={8} y={14} w={76} h={168} rx={5} /><T x={46} y={32} s="Furniture" b /><R x={18} y={62} w={56} h={56} f="#f4f4f5" c={SOFT} dash="3 3" /><T x={46} y={134} s="Kasur 120" size={7} /><Room x={110} y={30} w={196} h={140} /><Grab id="kasur" x={N(s.x)} y={N(s.y)} at={(x, y, _s, m) => ({ x: snap(x, m.Shift ? 1 : 5), y: snap(y, m.Shift ? 1 : 5) })} do={(q) => (N(q.x) > 110 ? { sel: true } : {})}><g transform={`translate(${N(s.x)} ${N(s.y)}) rotate(${N(s.r)}) scale(${on ? 1 : 0.7})`}><Bed x={0} y={0} />{!!s.sel && <rect x={-29} y={-36} width={58} height={72} fill="none" stroke={BLUE} strokeWidth={1.8} />}</g></Grab></g>; },
    c: [btn('putar', 'Putar 90°', (s) => (s.sel ? { r: (N(s.r) + 90) % 360 } : {})), num('r', 'Putaran', 0, 359, 1, '°')],
    t: [seret('kasur', [110, -10], 'Seret Kasur 120 ke kamar', (s) => N(s.x) > 140), klik('kasur', 'Klik kasurnya', (s) => !!s.sel), tombol('putar', 'Tekan 90°', (s) => N(s.r) === 90), isi('r', 105, 'Isi putaran 105°')],
  },
  'meja-beton': {
    s: { p: 1.8, l: 60, w: true },
    v: (s) => { const o = KITCH; const [p, l] = [N(s.p), N(s.l) / 100]; return <g><Poly3 o={o} p={[[-0.2, -0.1, 0], [3, -0.1, 0], [3, 1.4, 0], [-0.2, 1.4, 0]]} c="#f3ede0" />{!!s.w && [0, p / 2 - 0.05, p - 0.1].map((x) => <Box key={x} o={o} x={x} y={0} w={0.1} d={l - 0.05} h={0.75} c="#d9a088" />)}<Box o={o} x={0} y={0} z={0.75} w={p} d={l} h={0.1} c={CON} a={0.95} /></g>; },
    c: [num('p', 'Panjang', 1, 2.6, 0.1, 'm'), num('l', 'Lebar meja', 40, 100, 5, 'cm'), tog('w', 'Dinding penyangga')],
    r: (s) => `Pelat ${id2(N(s.p), 1)} × ${id2(N(s.l) / 100)} m = ${id2((N(s.p) * N(s.l)) / 100)} m²`,
    fig: [['Dengan dinding penyangga', {}], ['Tanpa dinding penyangga', { w: false }]],
    t: [isi('p', 2.4, 'Isi panjang 2,4 m'), nyala('w', 'Matikan dinding penyangga untuk melihat pelatnya saja', false)],
  },
  lampu: {
    s: { n: 4, m: 50, dx: 0 },
    v: (s) => { const n = N(s.n); const m = N(s.m) * 0.36; const cols = n <= 3 ? n : Math.ceil(n / 2); const rows = n <= 3 ? 1 : 2; const [x, y, w, h] = [66, 28, 188, 134]; const at = (i: number): [number, number] => { const c = i % cols; const r = Math.floor(i / cols); return [x + m + (cols > 1 ? (c * (w - 2 * m)) / (cols - 1) : (w - 2 * m) / 2) + N(s.dx), y + m + (rows > 1 ? (r * (h - 2 * m)) / (rows - 1) : (h - 2 * m) / 2)]; }; const [ax, ay] = at(0); return <g><Room x={x} y={y} w={w} h={h} /><Grab id="grup" x={ax} y={ay} at={(nx, _y, _s, k) => (k.Shift ? { dx: snap(lim(nx - (ax - N(s.dx)), -20, 20), 2) } : {})}><g>{Array.from({ length: n }, (_, i) => <Lamp key={i} x={at(i)[0]} y={at(i)[1]} />)}</g></Grab><Dim x1={x + 3} y1={ay + 22} x2={ax} y2={ay + 22} s={`${Math.round(N(s.m) + N(s.dx) / 0.36)}`} off={16} /></g>; },
    c: [num('n', 'Jumlah lampu', 1, 10, 1), num('m', 'Margin dari dinding', 20, 120, 10, 'cm')],
    fig: [['4 lampu', {}], ['6 lampu', { n: 6 }], ['Margin 100 cm', { m: 100 }]],
    t: [isi('n', 6, 'Isi 6 lampu'), isi('m', 90, 'Isi margin 90 cm'), seret('grup', [16, 0], 'Tahan Shift lalu seret satu lampu. Satu kelompok ikut bergerak', (s) => N(s.dx) > 6, 'Shift')],
  },
  led: {
    s: { p: 'Pertemuan dinding & plafon', c: '#fde68a', m: 15 },
    v: (s) => { const G = ({ d }: { d: string }) => <g><path d={d} stroke={s.c} strokeWidth={11} strokeOpacity={0.45} fill="none" strokeLinecap="round" /><path d={d} stroke={s.c} strokeWidth={3} fill="none" /></g>; const o = RO; const q = (x: number, y: number, z: number) => P3(o, x, y, z); return <Kamar a="#6b7280" b="#5b6472" f="#4b5563">{s.p === 'Pertemuan dinding & plafon' && <G d={`M${q(0, RD, RH - 0.1)}L${q(0, 0, RH - 0.1)}L${q(RW, 0, RH - 0.1)}`} />}{s.p === 'Mendatar di dinding' && <G d={`M${q(0.4, 0, 1.3)}L${q(RW - 0.4, 0, 1.3)}`} />}{s.p === 'Tegak di dinding' && [0.8, 2, 3.2].map((x) => <G key={x} d={`M${q(x, 0, 0.3)}L${q(x, 0, RH - 0.3)}`} />)}{s.p === 'Tepi level plafon' && <g><path d={`M${q(0.7, 0.7, RH)}L${q(RW - 0.7, 0.7, RH)}L${q(RW - 0.7, RD - 0.7, RH)}L${q(0.7, RD - 0.7, RH)}Z`} fill="#f8fafc" fillOpacity={0.25} /><G d={`M${q(0.7, 0.7, RH)}L${q(RW - 0.7, 0.7, RH)}L${q(RW - 0.7, RD - 0.7, RH)}L${q(0.7, RD - 0.7, RH)}Z`} /></g>}</Kamar>; },
    c: [pick('p', 'Letak', ['Tepi level plafon', 'Pertemuan dinding & plafon', 'Mendatar di dinding', 'Tegak di dinding']), pick('c', 'Warna', [['#fde68a', '3000 K'], ['#c084fc', 'RGB ungu'], ['#22d3ee', 'RGB biru']]), num('m', 'Panjang', 1, 40, 1, 'm')],
    r: (s) => { const w = N(s.m) * 12; return `${N(s.m)} × 10 × 1,2 = ${w} W, jadi ${Math.ceil(w / 120)} adaptor 120 W`; },
    fig: 'p',
    t: [pilih('p', 'Tegak di dinding', 'Pilih Tegak di dinding'), pilih('c', '#c084fc', 'Pilih warna RGB ungu'), isi('m', 25, 'Isi panjang 25 m. Lihat jumlah adaptornya')],
  },
  saklar: {
    s: { sel: false, a: false, b: false, two: false },
    v: (s) => { const on = !!s.a !== (!!s.two && !!s.b); return <g><Room x={60} y={26} w={200} h={140} f={s.a || s.b ? '#fffbe6' : '#eef0f3'} /><Hot id="lampu" do={(q) => (q.sel ? { hub: true } : {})}><Lamp x={160} y={92} on={!!s.hub && on} r={8} /></Hot>{!!s.hub && flow('M66 120Q90 60 152 90')}{!!s.two && !!s.hub && flow('M254 120Q230 60 168 90')}<Hot id="s1" do={(q) => (q.hub ? { a: !q.a } : { sel: true })}><R x={62} y={112} w={14} h={18} f={s.sel ? YEL : '#fff'} rx={2} /><circle cx={69} cy={121} r={3} fill={s.a ? GREEN : SOFT} /></Hot><T x={82} y={134} s="S1" a="start" b />{!!s.two && <Hot id="s2" do={(q) => ({ b: !q.b })}><R x={244} y={112} w={14} h={18} f="#fff" rx={2} /><circle cx={251} cy={121} r={3} fill={s.b ? GREEN : SOFT} /></Hot>}{!!s.two && <T x={238} y={134} s="S2" a="end" b />}</g>; },
    c: [tog('two', 'Two-way: tambah saklar kedua')],
    r: (s) => (!s.hub ? 'Saklar belum terhubung ke lampu.' : !!s.a !== (!!s.two && !!s.b) ? 'Lampu menyala.' : 'Lampu mati.'),
    t: [klik('s1', 'Klik saklar S1', (s) => !!s.sel), klik('lampu', 'Klik lampunya untuk menghubungkan', (s) => !!s.hub), klik('s1', 'Klik S1. Lampunya menyala', (s) => !!s.a), nyala('two', 'Nyalakan two-way'), klik('s2', 'Klik S2 di sisi lain. Lampunya mati', (s) => !!s.b)],
  },
  stopkontak: {
    s: { u: 40, p: false },
    v: (s) => { const z = 0.5; const pl = (x: number, h: number, ac?: boolean) => <g><R x={x - 8} y={172 - h * z - 7} w={16} h={14} f="#fff" rx={2} /><circle cx={x - 3} cy={172 - h * z} r={1.5} fill={INK} /><circle cx={x + 3} cy={172 - h * z} r={1.5} fill={INK} />{ac && <T x={x} y={172 - h * z + 18} s="AC" size={7} />}</g>; return <g><R x={24} y={20} w={272} h={152} f={WALL} /><L d="M10 172H310" w={1.6} /><R x={206} y={34} w={66} h={18} f="#fff" rx={3} /><R x={104} y={138} w={52} h={34} f="#c79a6b" /><Hot id="a" do={() => ({})}>{pl(60, N(s.u))}</Hot><Hot id="b" do={(q) => ({ p: !q.p })}>{pl(130, s.p ? 110 : N(s.u))}{!!s.p && <T x={130} y={104} s="sendiri 110" c={RED} b />}</Hot>{pl(186, 220, true)}<Dim x1={36} y1={172 - N(s.u) * z} x2={36} y2={172} s="" /></g>; },
    c: [num('u', 'Elevasi universal', 20, 140, 5, 'cm')],
    r: (s) => (s.p ? 'Titik di atas meja memakai elevasinya sendiri.' : `Semua stopkontak biasa ${N(s.u)} cm. Stopkontak AC 220 cm.`),
    fig: [['Semua ikut universal 40 cm', {}], ['Satu titik di atas meja', { p: true }]],
    t: [klik('b', 'Klik stopkontak di balik meja untuk memberi elevasi sendiri', (s) => !!s.p), isi('u', 30, 'Isi elevasi universal 30 cm. Titik di atas meja tidak ikut')],
  },
  mcb: {
    s: { o: false, k: [], t: 'C16', m: true, n: 0 },
    v: (s) => { const n = N(s.n); return !s.o ? <g><Room x={60} y={30} w={200} h={130} n="Lantai 1" /><Hot id="kotak" do={() => ({ o: true })}><R x={63} y={70} w={12} h={30} f={YEL} /><rect x={56} y={62} width={30} height={46} fill="transparent" /></Hot><T x={82} y={88} s="Rumah MCB" a="start" b /></g> : <g><R x={40} y={20} w={240} h={150} f="#f8fafc" rx={8} sw={2} /><R x={56} y={52} w={208} h={76} f="#e2e8f0" rx={4} />{Array.from({ length: 6 }, (_, i) => { const x = 62 + i * 33; const f = i === 0 ? 'C20' : i <= n ? JSON.parse(String(s.l || '[]'))[i - 1] : ''; return <Hot key={i} id={`m${i}`} do={(q) => (i === n + 1 ? { n: n + 1, l: JSON.stringify([...JSON.parse(String(q.l || '[]')), q.t]) } : {})}><R x={x} y={58} w={29} h={64} f={f ? '#fff' : '#cbd5e1'} dash={f ? undefined : '3 2'} />{f && <g><R x={x + 10} y={70} w={9} h={20} f={i === 0 ? RED : '#1e293b'} /><T x={x + 14.5} y={112} s={f} b /></g>}{!f && i === n + 1 && <T x={x + 14.5} y={94} s="+" size={14} b />}</Hot>; })}<T x={160} y={42} s="Rumah MCB lantai 1" b /></g>; },
    c: [pick('t', 'MCB yang dipasang', ['C10', 'C16', 'C20'])],
    r: (s) => (s.o ? `1 induk + ${N(s.n)} pembagi${N(s.n) < 2 ? '. Masih kurang' : ''}` : 'Klik Rumah MCB untuk membukanya.'),
    t: [klik('kotak', 'Klik Rumah MCB di dinding', (s) => !!s.o), klik('m1', 'Klik tempat kosong untuk memasang MCB C16', (s) => N(s.n) >= 1), pilih('t', 'C10', 'Pilih C10, misalnya untuk lampu'), klik('m2', 'Pasang di tempat berikutnya', (s) => N(s.n) >= 2)],
  },
  kabel: {
    s: { k: '' },
    v: (s) => { const C: [string, string, string, string][] = [['a', 'M22 150V44H70V96', 'Meteran ke Rumah MCB', 'NYM 4 × 6 mm²'], ['b', 'M78 96V50H150V104', 'Rumah MCB ke saklar', 'NYM 2 × 2,5 mm²'], ['c', 'M158 104V50H206V58', 'Saklar ke lampu', 'NYM 2 × 1,5 mm²'], ['d', 'M84 100V46H276V146', 'Rumah MCB ke stopkontak', 'NYM 3 × 2,5 mm²']]; return <g><R x={40} y={24} w={256} h={12} f={CON} /><L d="M44 60H292" c="#475569" w={2.4} dash="8 2" /><T x={288} y={72} s="plafon" a="end" size={7} /><L d="M10 172H310" w={1.6} />{C.map(([k, d]) => <Hot key={k} id={k} do={() => ({ k })}><path d={d} fill="none" stroke="transparent" strokeWidth={9} /><path d={d} fill="none" stroke={s.k === k ? YEL : ({ a: RED, b: '#d97706', c: '#d97706', d: BLUE } as Record<string, string>)[k]} strokeWidth={s.k === k ? 5 : 2} /></Hot>)}<R x={14} y={150} w={18} h={16} f="#fff" /><T x={23} y={186} s="Meteran" size={7} /><R x={66} y={96} w={22} h={26} f="#fff" /><T x={77} y={132} s="MCB" size={7} /><R x={148} y={104} w={12} h={16} f="#fff" /><Lamp x={206} y={64} /><R x={269} y={146} w={14} h={12} f="#fff" /></g>; },
    r: (s) => ({ a: 'Meteran ke Rumah MCB: NYM 4 × 6 mm², conduit 25 mm', b: 'Rumah MCB ke saklar: NYM 2 × 2,5 mm²', c: 'Saklar ke lampu: NYM 2 × 1,5 mm²', d: 'Rumah MCB ke stopkontak: NYM 3 × 2,5 mm²' } as Record<string, string>)[s.k] ?? 'Semua kabel mendatar lewat di atas plafon.',
    fig: [['Jalur kabel di atas plafon', {}]],
    t: [klik('a', 'Klik kabel merah dari meteran', (s) => s.k === 'a'), klik('c', 'Klik kabel dari saklar ke lampu', (s) => s.k === 'c'), klik('d', 'Klik kabel biru ke stopkontak', (s) => s.k === 'd')],
  },
  'pipa-otomatis': {
    s: { a: false, k: false, w: false },
    v: (s) => <g><Room x={70} y={26} w={180} h={110} n="Kamar mandi" />{!!s.a && <g><circle cx={30} cy={60} r={12} fill="#e0f2fe" stroke={WATER} strokeWidth={1.6} /><T x={30} y={84} s="Sumur" size={7} /></g>}{!!s.k && <g><circle cx={236} cy={44} r={6} fill="#e0f2fe" stroke={WATER} /><T x={226} y={58} s="Kran" size={7} a="end" /></g>}{!!s.w && <g><R x={86} y={98} w={24} h={30} f="#fff" rx={8} /><T x={122} y={116} s="WC" size={7} /><R x={30} y={160} w={50} h={24} f="#d6d3d1" /><T x={55} y={175} s="Septictank" size={7} /></g>}{!!s.a && !!s.k && <L d="M42 60H60V34H236V38" c={WATER} w={2.6} />}{!!s.a && !!s.w && <L d="M60 60V90H90V98" c={WATER} w={2.6} />}{!!s.w && <L d="M98 128V172H80" c={DIRTY} w={4} />}</g>,
    c: [tog('a', 'Pasang sumur'), tog('k', 'Pasang kran'), tog('w', 'Pasang WC dan septictank')],
    r: (s) => (s.a && s.k && s.w ? 'Biru: air bersih. Cokelat: air kotor.' : 'Pipa muncul sendiri setelah sumber dan alatnya ada.'),
    fig: [['Sumur dan kran: pipa air bersih', { a: true, k: true }], ['Ditambah WC dan septictank', { a: true, k: true, w: true }]],
    t: [nyala('a', 'Pasang sumur'), nyala('k', 'Pasang kran. Pipanya terbentuk sendiri'), nyala('w', 'Pasang WC dan septictank. Pipa kotornya ikut')],
  },
  'ukuran-pipa': {
    s: { u: 0.75, w: 4 },
    v: (s) => { const z = 14; const P = ({ x, d, t, c }: { x: number; d: number; t: string; c: string }) => <g><circle cx={x} cy={90} r={Math.max(4, (d * z) / 2 + 2)} fill="#fff" stroke={c} strokeWidth={3} /><T x={x} y={140} s={t} b /><T x={x} y={152} s={`${({ 0.5: '½', 0.75: '¾' } as Record<number, string>)[d] ?? d}"`} c={c} b size={10} /></g>; return <g><P x={36} d={0.5} t="Cabang" c={WATER} /><P x={86} d={N(s.u)} t="Utama" c={WATER} /><P x={140} d={2} t="Wastafel" c={GREEN} /><P x={202} d={3} t="Floor drain" c={GREEN} /><P x={274} d={N(s.w)} t="WC" c={DIRTY} /></g>; },
    c: [pick('u', 'Pipa utama air bersih', [[0.5, '½"'], [0.75, '¾"'], [1, '1"']]), pick('w', 'Pipa WC', [[3, '3"'], [4, '4"']])],
    fig: [['Perbandingan ukuran bawaan', {}]],
    t: [pilih('u', 1, 'Pilih pipa utama 1"'), pilih('w', 3, 'Bandingkan pipa WC 3"'), pilih('w', 4, 'Kembalikan ke 4"')],
  },
  'kemiringan-pipa': {
    s: { k: 2, l: 6 },
    v: (s) => { const w = N(s.l) * 32; const d = N(s.l) * N(s.k) * 0.9; const x = 40; return <g><L d={`M${x} 60H${x + w}`} c={SOFT} dash="4 3" /><path d={`M${x} 60L${x + w} ${60 + d}`} stroke={DIRTY} strokeWidth={9} strokeLinecap="round" /><path d={`M${x + 12} 60L${x + w - 8} ${60 + d}`} stroke="#fcd34d" strokeWidth={2} strokeDasharray="7 6" /><Dim x1={x} y1={42} x2={x + w} y2={42} s={`${id2(N(s.l), 1)} m`} />{d > 4 && <Dim x1={x + w + 12} y1={60} x2={x + w + 12} y2={60 + d} s={`${id2(N(s.l) * N(s.k), 0)} cm`} />}<T x={x} y={84} s="WC" b /><T x={160} y={176} s="Turunnya digambar lebih besar supaya terlihat" c="#52525b" size={7} /></g>; },
    c: [num('k', 'Kemiringan', 0, 10, 0.5, '%'), num('l', 'Panjang mendatar', 2, 7, 0.5, 'm')],
    r: (s) => `Turun ${id2(N(s.l), 1)} m × ${id2(N(s.k), 1)}% = ${id2(N(s.l) * N(s.k), 1)} cm`,
    fig: [['2%: bawaan', {}], ['5%', { k: 5 }]],
    t: [isi('k', 4, 'Isi kemiringan 4%'), isi('l', 4, 'Isi panjang 4 m')],
  },
  'edit-pipa': {
    s: { y: 70, sel: false, d: false },
    v: (s) => { const y = N(s.y); return <g><Room x={50} y={26} w={220} h={140} /><circle cx={64} cy={96} r={7} fill="#e0f2fe" stroke={WATER} /><circle cx={256} cy={96} r={5} fill="#e0f2fe" stroke={WATER} /><rect x={150} y={26} width={12} height={12} fill="#a21caf" />{s.d ? <L d="M64 103V150H256V101" c={WATER} w={3} /> : <g><L d={`M64 89V${y}H256V91`} c={WATER} w={3} />{[64, 256].map((x) => <circle key={x} cx={x} cy={y} r={4} fill={WATER} />)}<Grab id="pipa" x={160} y={y} at={(_x, ny) => ({ y: snap(lim(ny, 46, 84), 2) })} do={(_q, m) => (m.X ? { d: true } : { sel: true })}><path d={`M72 ${y}H248`} stroke={s.sel ? YEL : WATER} strokeWidth={s.sel ? 5 : 3} /><path d={`M72 ${y}H248`} stroke="transparent" strokeWidth={16} /></Grab></g>}</g>; },
    r: (s) => (s.d ? 'Sisi itu dihapus. Jalurnya disambung lewat bawah.' : s.sel ? `Air bersih ½" · ${id2((192 + 2 * (90 - N(s.y))) / 60)} m · ke kran` : 'Klik pipa untuk melihat ukuran dan tujuannya.'),
    t: [klik('pipa', 'Klik pipa mendatarnya', (s) => !!s.sel), seret('pipa', [0, -18], 'Seret ke atas. Berhenti sebelum menabrak kolom', (s) => N(s.y) < 60), klik('pipa', 'Tahan X lalu klik pipanya untuk menghapus sisi itu', (s) => !!s.d, 'X')],
  },
  'bungkus-pipa': {
    s: { sel: '', m: '' },
    v: (s) => <g><R x={40} y={24} w={12} h={150} f={WALL} /><R x={40} y={24} w={240} h={12} f={WALL} /><T x={180} y={164} s="Sudut ruangan, dilihat dari atas" c="#52525b" /><Hot id="p1" do={(_q, m) => ({ sel: m.Shift ? flip(s.sel, 'a') : 'a' })}><circle cx={76} cy={62} r={14} fill={has(s.sel, 'a') ? YEL : '#fff'} stroke={DIRTY} strokeWidth={4} /></Hot><Hot id="p2" do={(_q, m) => ({ sel: m.Shift ? flip(s.sel, 'b') : 'b' })}><circle cx={114} cy={58} r={9} fill={has(s.sel, 'b') ? YEL : '#fff'} stroke={WATER} strokeWidth={3} /></Hot>{s.m === 'Papan semen' && <path d="M52 86H134V36" fill="none" stroke="#64748b" strokeWidth={4} />}{s.m === 'Dinding' && <path d="M52 90H138V36" fill="none" stroke="#c2553a" strokeWidth={11} />}</g>,
    c: [btn('papan', 'Bungkus papan semen', (s) => (String(s.sel).length === 2 ? { m: 'Papan semen' } : {})), btn('bata', 'Bungkus dinding', (s) => (String(s.sel).length === 2 ? { m: 'Dinding' } : {}))],
    fig: [['Pipa terlihat', {}], ['Papan semen', { m: 'Papan semen' }], ['Dinding', { m: 'Dinding' }]],
    t: [klik('p1', 'Klik pipa pertama', (s) => has(s.sel, 'a')), klik('p2', 'Tahan Shift lalu klik pipa kedua', (s) => String(s.sel).length === 2, 'Shift'), tombol('papan', 'Pilih Bungkus papan semen', (s) => s.m === 'Papan semen'), tombol('bata', 'Bandingkan dengan Bungkus dinding', (s) => s.m === 'Dinding')],
  },
  'titik-air': {
    s: { k: 60, s: 100, h: 170 },
    v: (s) => { const z = 0.66; const y = (v: number) => 174 - v * z; const I = ({ x, v, n, c = WATER }: { x: number; v: number; n: string; c?: string }) => <g><L d={`M${x} 174V${y(v)}`} c="#bae6fd" w={3} /><circle cx={x} cy={y(v)} r={6} fill="#e0f2fe" stroke={c} strokeWidth={2} /><T x={x + 10} y={y(v) + 3} s={`${n} ${id2(v / 100)}`} a="start" b size={7.5} /></g>; return <g><R x={24} y={24} w={272} h={150} f="#f1f5f9" /><L d="M10 174H310" w={1.6} /><I x={46} v={50} n="Kran WC" /><I x={112} v={N(s.k)} n="Kran" /><I x={168} v={N(s.s)} n="Shower" /><I x={226} v={N(s.h)} n="Heater" c={RED} /></g>; },
    c: [num('k', 'Kran', 20, 150, 5, 'cm'), num('s', 'Shower', 60, 200, 5, 'cm'), num('h', 'Water heater', 100, 210, 5, 'cm')],
    fig: [['Tinggi bawaan dari lantai', {}]],
    t: [isi('k', 90, 'Isi tinggi kran 90 cm'), isi('s', 120, 'Isi tinggi shower 120 cm')],
  },
  septictank: {
    s: { g: 'Lantai 1', x: 200, on: false },
    v: (s) => { const gr = s.g === 'Ground'; return <g><rect x={0} y={90} width={320} height={106} fill={SOIL} fillOpacity={gr ? 0.45 : 1} /><R x={16} y={34} w={112} h={56} f={FILL} /><T x={72} y={64} s="Rumah" b /><R x={150} y={86} w={90} h={6} f={CON} /><T x={195} y={80} s="tutup" size={7} />{gr && <g><R x={150} y={92} w={90} h={64} f="#d6d3d1" sw={2} /><L d="M205 92V142" w={2} /><rect x={152} y={112} width={52} height={42} fill="#a16207" fillOpacity={0.6} /><rect x={206} y={118} width={32} height={36} fill="#a16207" fillOpacity={0.35} /><L d="M64 90V104H150" c={DIRTY} w={5} /><L d="M240 122H290" c={DIRTY} w={4} /><T x={288} y={114} s="resapan" size={7} a="end" /></g>}{!!s.on && <Grab id="angin" x={N(s.x)} y={40} at={(x) => ({ x: snap(lim(x, 160, 300), 5) })}><rect x={N(s.x) - 8} y={28} width={16} height={58} fill="transparent" /><L d={`M200 92V${gr ? 82 : 86}H${N(s.x)}V36`} c="#64748b" w={3} /><path d={`M${N(s.x) - 5} 36a5 5 0 0 1 10 0`} fill="none" stroke="#64748b" strokeWidth={3} /></Grab>}</g>; },
    c: [pick('g', 'Tab lantai', ['Lantai 1', 'Ground']), tog('on', 'Ujung pipa angin')],
    fig: [['Di tab Lantai 1: hanya tutupnya', {}], ['Di tab Ground: seluruh bagiannya', { g: 'Ground', on: true, x: 270 }]],
    t: [pilih('g', 'Ground', 'Buka tab Ground'), nyala('on', 'Tambahkan ujung pipa angin'), seret('angin', [60, 0], 'Seret ujungnya menjauh', (s) => N(s.x) > 240)],
  },
  'ground-tank': {
    s: { p: 2, l: 1.5, d: 1.5 },
    v: (s) => { const o: IsoO = { ox: 150, oy: 74, k: 26 }; const [p, l, d] = [N(s.p), N(s.l), N(s.d)]; return <g><Poly3 o={o} p={[[-0.6, -0.6, 0], [p + 0.6, -0.6, 0], [p + 0.6, l + 0.6, 0], [-0.6, l + 0.6, 0]]} c="#cfe3c4" /><Box o={o} x={0} y={0} z={-d} w={p} d={l} h={d} c="#cbd5e1" a={0.35} /><Box o={o} x={0.15} y={0.15} z={-d + 0.15} w={p - 0.3} d={l - 0.3} h={d - 0.35} c="#38bdf8" a={0.75} /><Box o={o} x={0} y={0} z={0} w={p} d={l} h={0.12} c={CON} a={0.5} /></g>; },
    c: [num('p', 'Panjang', 0.9, 3, 0.1, 'm'), num('l', 'Lebar', 0.9, 2.5, 0.1, 'm'), num('d', 'Dalam', 1, 2.4, 0.1, 'm')],
    r: (s) => `${id2(N(s.p) - 0.3)} × ${id2(N(s.l) - 0.3)} × ${id2(N(s.d) - 0.2)} × 1000 = ${Math.round(TANK(s)).toLocaleString('id-ID')} liter`,
    fig: [['2 × 1,5 m, dalam 1,5 m', {}], ['3 × 2 m, dalam 2 m', { p: 3, l: 2, d: 2 }]],
    t: [isi('p', 2.5, 'Isi panjang 2,5 m'), isi('d', 2, 'Isi dalam 2 m. Lihat isinya dalam liter')],
  },
  area: {
    s: { k: false, d: false, r: 'Terbuka' },
    v: (s) => { const o: IsoO = { ox: 146, oy: 84, k: 25 }; const top = s.r === 'Terbuka' ? null : s.r === 'Beton' ? <Box o={o} x={2.2} y={-0.1} z={1.8} w={2.8} d={3.2} h={0.14} c={CON} a={0.92} /> : <Box o={o} x={2.2} y={-0.1} z={1.8} w={2.8} d={3.2} h={0.06} c="#7dd3fc" a={0.45} />; return <g><Poly3 o={o} p={[[2, 0, 0], [5, 0, 0], [5, 3, 0], [2, 3, 0]]} c="#d4d4d8" /><Box o={o} x={0} y={0} w={2} d={3} h={2} c={WALL} />{!!s.d && <Box o={o} x={2} y={0} w={3} d={0.12} h={1.2} c="#e5d5c0" />}{!!s.k && [[4.8, 0], [2.1, 2.8], [4.8, 2.8]].map(([x, y]) => <Box key={`${x}${y}`} o={o} x={x} y={y} w={0.18} d={0.18} h={1.8} c="#d946ef" />)}{top}</g>; },
    c: [tog('k', 'Kolom'), tog('d', 'Dinding'), pick('r', 'Atap garasi', ['Terbuka', 'Beton', 'Kaca'])],
    fig: [['Lantai saja', {}], ['Kolom dan atap kaca', { k: true, r: 'Kaca' }], ['Kolom, dinding, atap beton', { k: true, d: true, r: 'Beton' }]],
    t: [nyala('k', 'Nyalakan Kolom'), pilih('r', 'Kaca', 'Pilih atap Kaca'), nyala('d', 'Nyalakan Dinding')],
  },
  taman: {
    s: { x: 45, y: 80, free: false },
    v: (s) => { const x = N(s.x); const st = x === 232; return <g><R x={8} y={14} w={76} h={168} rx={5} /><T x={46} y={32} s="Taman" b /><R x={18} y={54} w={56} h={52} f="#f4f4f5" c={SOFT} dash="3 3" /><T x={46} y={120} s="Rumput" size={7} /><Room x={112} y={36} w={90} h={110} n="Rumah" /><Grab id="rumput" x={x} y={N(s.y)} at={(a, b, _q, m) => ({ x: !m.Shift && Math.abs(a - 232) < 12 ? 232 : snap(a, 1), y: b, free: m.Shift })}><g>{(() => { const [w, h] = x > 110 ? [54, 60] : [40, 36]; return <g><rect x={x - w / 2} y={N(s.y) - h / 2} width={w} height={h} fill="#86c46a" stroke="#3f7d2a" strokeWidth={1.2} />{Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${x - w / 2 + 6 + (i % 4) * (w / 4.6)} ${N(s.y) - h / 2 + 14 + Math.floor(i / 4) * (h / 3.4)}l2 -6l2 6`} stroke="#3f7d2a" fill="none" />)}</g>; })()}</g></Grab>{st && <L d="M205 30V160" c={YEL} w={3} />}</g>; },
    r: (s) => (N(s.x) === 232 ? 'Menempel ke dinding: garis kuning muncul.' : s.free && N(s.x) > 110 ? 'Digeser bebas, tidak menempel.' : 'Dekatkan sisinya ke rumah.'),
    t: [seret('rumput', [180, 0], 'Seret Rumput ke samping rumah sampai garis kuning muncul', (s) => N(s.x) === 232), seret('rumput', [8, 20], 'Tahan Shift lalu geser sedikit. Tidak menempel lagi', (s) => !!s.free && N(s.x) !== 232, 'Shift')],
  },
  kolam: {
    s: { a: 1.2, b: 1.8, i: false },
    v: (s) => { const z = 42; const [y1, y2] = [54 + N(s.a) * z, 54 + N(s.b) * z]; const w = s.i ? 58 : 50; return <g><rect x={0} y={48} width={320} height={148} fill={SOIL} /><path d={`M40 48H52V${y1}L240 ${y2}V${w}H252V${y2 + 12}L40 ${y1 + 12}Z`} fill={CON} stroke={INK} /><path d={`M52 ${w}V${y1}L240 ${y2}V${w}Z`} fill="#7dd3fc" /><L d={`M52 ${y1}L240 ${y2}`} c={BLUE} w={2.4} />{!!s.i && <g><path d={`M240 58H256V96`} fill="none" stroke="#38bdf8" strokeWidth={4} /><path d="M252 48V104H292V48H284V96H260V48Z" fill={CON} stroke={INK} /><rect x={260} y={80} width={24} height={16} fill="#7dd3fc" /><T x={272} y={42} s="bak limpahan" size={7} /></g>}<Dim x1={74} y1={w} x2={74} y2={y1 + 1} s={id2(N(s.a), 1)} /><Dim x1={214} y1={w} x2={214} y2={y2 - 3} s={id2(N(s.b), 1)} /></g>; },
    c: [num('a', 'Dalam ujung dangkal', 0.4, 2.4, 0.1, 'm'), num('b', 'Dalam ujung dalam', 0.4, 2.8, 0.1, 'm'), tog('i', 'Infinity pool')],
    r: (s) => `Isi kolam 8 × 4 m: ${id2(32 * ((N(s.a) + N(s.b)) / 2), 1)} m³ air`,
    fig: [['Dasar rata', { a: 1.4, b: 1.4 }], ['Dasar miring', {}], ['Infinity dengan bak limpahan', { i: true }]],
    t: [isi('b', 2.4, 'Isi ujung dalam 2,4 m. Dasarnya makin miring'), nyala('i', 'Nyalakan Infinity pool. Bak limpahannya muncul')],
  },
  objek: {
    s: { k: 'Pohon', x: 160 },
    v: (s) => <g><rect x={0} y={150} width={320} height={46} fill="#cfe3c4" /><L d="M0 150H320" w={1.2} /><R x={14} y={60} w={74} h={90} f={FILL} /><T x={50} y={108} s="Rumah" b /><Grab id="objek" x={N(s.x)} y={120} at={(x) => ({ x: snap(lim(x, 110, 290), 5) })}><rect x={N(s.x) - 26} y={70} width={52} height={84} fill="transparent" />{s.k === 'Pohon' && <Tree x={N(s.x)} y={152} h={86} />}{s.k === 'Tumbuhan kecil' && <g>{[-10, 0, 10].map((d) => <circle key={d} cx={N(s.x) + d} cy={146 - (d ? 0 : 5)} r={9} fill="#4d8b4a" />)}</g>}{s.k === 'Mobil' && <g transform={`translate(${N(s.x) - 46} 112)`}><path d="M2 32V20q0 -4 8 -5l14 -1l12 -12h26l14 12l12 3q4 1 4 6v9z" fill="#94a3b8" stroke={INK} /><path d="M28 14l10 -9h10v9zM52 5h9l10 9h-19z" fill="#e0f2fe" stroke={INK} strokeWidth={0.8} />{[22, 74].map((x) => <circle key={x} cx={x} cy={33} r={8} fill={INK} stroke="#fff" strokeWidth={2} />)}</g>}{s.k === 'Motor' && <g transform={`translate(${N(s.x) - 24} 122)`}><path d="M8 20L18 6H30L38 20M18 6l-4 -6M30 6h10" fill="none" stroke={RED} strokeWidth={4} strokeLinecap="round" />{[8, 40].map((x) => <circle key={x} cx={x} cy={22} r={8} fill="#fff" stroke={INK} strokeWidth={3} />)}</g>}</Grab></g>,
    c: [pick('k', 'Objek', ['Pohon', 'Tumbuhan kecil', 'Mobil', 'Motor'])],
    fig: 'k',
    t: [seret('objek', [70, 0], 'Seret pohonnya ke kanan', (s) => N(s.x) > 200), pilih('k', 'Mobil', 'Ganti dengan Mobil'), seret('objek', [-60, 0], 'Seret mobilnya ke dekat rumah', (s) => N(s.x) < 190)],
  },
};
void [Btn, tekan];
