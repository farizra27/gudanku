/** Praktek: Mode 3D, Unduh & berbagi, Cara sistem berpikir, RAB. */
import React from 'react';
import { BLUE, Box, btn, Btn, CON, Dim, DoorP, FILL, Grab, GREEN, gulir, Hot, id2, INK, isi, klik, L, lim, Man, N, num, nyala, pick, pilih, Poly3, R, RED, Room, seret, snap, SOFT, T, tekan, text, tog, tombol, Tree, W, WinP, YEL, type IsoO, type Prak, type S } from './kit';

const WALL = '#e7e2d6';
const WATER = '#0284c7';

/** Lorong satu titik hilang untuk latihan bergerak: d = maju, x = geser, z = tinggi, a = arah pandang. */
const Hall = ({ d, x, z, a }: { d: number; x: number; z: number; a: number }) => {
  const [cx, cy] = [160 - a * 2.2, 98 + z * 6];
  const q = (wx: number, wy: number, dz: number): [number, number] => { const s = 210 / Math.max(0.6, dz - d); return [cx + (wx - x) * s, cy + (wy + z * 0.35) * s * 0.9]; };
  const zs = [1, 4, 7, 10, 13].filter((v) => v > d + 0.7);
  const near = d + 0.62;
  const P = (p: [number, number][], f: string) => <polygon points={p.map((v) => v.map((n) => n.toFixed(1)).join(',')).join(' ')} fill={f} stroke="#a8a29e" strokeWidth={0.7} />;
  const E = 14;
  return (
    <g>
      {P([q(-1.4, 0.75, near), q(1.4, 0.75, near), q(1.4, 0.75, E), q(-1.4, 0.75, E)], '#e2cfae')}
      {P([q(-1.4, -0.75, near), q(1.4, -0.75, near), q(1.4, -0.75, E), q(-1.4, -0.75, E)], '#fafaf9')}
      {P([q(-1.4, -0.75, near), q(-1.4, 0.75, near), q(-1.4, 0.75, E), q(-1.4, -0.75, E)], '#ece7db')}
      {P([q(1.4, -0.75, near), q(1.4, 0.75, near), q(1.4, 0.75, E), q(1.4, -0.75, E)], '#e0d9c9')}
      {P([q(-1.4, -0.75, E), q(1.4, -0.75, E), q(1.4, 0.75, E), q(-1.4, 0.75, E)], '#d6cfbe')}
      {P([q(-0.4, -0.35, E), q(0.4, -0.35, E), q(0.4, 0.75, E), q(-0.4, 0.75, E)], '#a9744f')}
      {zs.slice().reverse().map((v) => <g key={v}>{P([q(-1.4, -0.35, v), q(-1.4, 0.75, v), q(-1.4, 0.75, v + 1), q(-1.4, -0.35, v + 1)], '#a9744f')}{P([q(1.4, -0.4, v), q(1.4, 0.2, v), q(1.4, 0.2, v + 1.3), q(1.4, -0.4, v + 1.3)], '#cfe8f7')}</g>)}
    </g>
  );
};

/** Rumah kecil di 3D menurut gayanya. */
const HO: IsoO = { ox: 146, oy: 92, k: 24 };
const Rumah = ({ g, sun = 0.5, night }: { g: string; sun?: number; night?: boolean }) => {
  const [w, d, z] = [4.2, 3, 1.7];
  const h = 3;
  const line = g === 'Wireframe' || g === 'Hidden Line';
  const real = !line;
  const sup = g === 'Super Realistis';
  const wall = line ? '#ffffff' : night ? '#6b7280' : '#efe6d4';
  const roof = line ? '#ffffff' : night ? '#4b3a34' : '#b4532f';
  const al = g === 'Wireframe' ? 0 : 1;
  const ln = line ? INK : undefined;
  const sh = (0.5 - sun) * 6;
  const F = ({ p, c }: { p: [number, number, number][]; c: string }) => <Poly3 o={HO} p={p} c={c} a={al} line={ln} />;
  return (
    <g>
      {real && <rect width={320} height={196} fill={night ? '#1e293b' : sup ? '#bfe0f5' : '#e6f1f8'} />}
      {real && <Poly3 o={HO} p={[[-1.6, -1, 0], [5.8, -1, 0], [5.8, 4.4, 0], [-1.6, 4.4, 0]]} c={night ? '#27402f' : sup ? '#7fb765' : '#c9d6bd'} />}
      {real && !night && <Poly3 o={HO} p={[[0, d, 0], [w, d, 0], [w - sh, d + 1.3, 0], [-sh, d + 1.3, 0]]} c="#1f2937" a={0.28} line="none" />}
      {g === 'Wireframe' && <g><F p={[[0, 0, 0], [w, 0, 0], [w, 0, z], [0, 0, z]]} c={wall} /><F p={[[0, 0, 0], [0, d, 0], [0, d, z], [0, 0, z]]} c={wall} /></g>}
      <F p={[[-0.3, -0.3, z], [w + 0.3, -0.3, z], [w + 0.3, d / 2, h], [-0.3, d / 2, h]]} c={roof} />
      <F p={[[0, d, 0], [w, d, 0], [w, d, z], [0, d, z]]} c={wall} />
      <F p={[[w, 0, 0], [w, d, 0], [w, d, z], [w, d / 2, h - 0.15], [w, 0, z]]} c={line ? wall : night ? '#4b5563' : '#d3c7b0'} />
      <F p={[[0.5, d, 0], [1.3, d, 0], [1.3, d, 1.3], [0.5, d, 1.3]]} c={line ? '#ffffff' : '#7a4b2a'} />
      <F p={[[2.1, d, 0.6], [3.5, d, 0.6], [3.5, d, 1.3], [2.1, d, 1.3]]} c={line ? '#ffffff' : night ? '#fde68a' : '#9cc9e3'} />
      <F p={[[w, 1, 0.6], [w, 2, 0.6], [w, 2, 1.3], [w, 1, 1.3]]} c={line ? '#ffffff' : night ? '#fde68a' : '#8ab8d3'} />
      <F p={[[-0.3, d + 0.3, z], [w + 0.3, d + 0.3, z], [w + 0.3, d / 2, h], [-0.3, d / 2, h]]} c={roof} />
      {sup && !night && <g>{[[70, 128], [96, 142], [122, 157]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r={7} fill="#4d8b4a" /><circle cx={x + 7} cy={y + 2} r={5} fill="#5fa257" /></g>)}{Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${150 + i * 7} ${182 - Math.abs(7 - i) * 1.5}l2 -6l2 6`} stroke="#4c8a3a" fill="none" />)}</g>}
    </g>
  );
};

/** Lembar gambar berkop. */
const Sheet = ({ no, t, scale = '1 : 100', children, x = 40, y = 12, w = 240, h = 170 }: { no: string; t: string; scale?: string; children?: React.ReactNode; x?: number; y?: number; w?: number; h?: number }) => (
  <g><R x={x} y={y} w={w} h={h} /><R x={x + 5} y={y + 5} w={w - 10} h={h - 10} f="none" sw={1.4} /><L d={`M${x + w - 58} ${y + 5}V${y + h - 5}`} /><T x={x + w - 31.5} y={y + 26} s="RaB.Ku" b size={7} /><T x={x + w - 31.5} y={y + h - 44} s={t} size={5.6} /><T x={x + w - 31.5} y={y + h - 30} s={scale} size={6} /><T x={x + w - 31.5} y={y + h - 14} s={no} b size={9} />{children}</g>
);
const Plan = ({ dim }: { dim?: boolean }) => <g transform="translate(-6 -2)"><Room x={66} y={46} w={56} h={44} n="Kamar" wall={4} /><Room x={122} y={46} w={76} h={84} n="Keluarga" wall={4} /><Room x={66} y={90} w={56} h={40} n="Dapur" wall={4} /><WinP x={140} y={46} w={26} />{dim && <g><Dim x1={66} y1={148} x2={122} y2={148} s="3,00" /><Dim x1={122} y1={148} x2={198} y2={148} s="4,00" /></g>}</g>;
const FileT = ({ x, t, c }: { x: number; t: string; c: string }) => <g><path d={`M${x} 60h36l12 12v52h-48z`} fill="#fff" stroke={INK} /><path d={`M${x + 36} 60v12h12`} fill="none" stroke={INK} /><rect x={x + 5} y={92} width={38} height={18} rx={3} fill={c} /><T x={x + 24} y={104.5} s={t} c="#fff" b /></g>;
/** Tabel kecil. */
const Tab = ({ x, y, w, rows, hi }: { x: number; y: number; w: number[]; rows: string[][]; hi?: Record<number, string> }) => <g>{rows.map((r, j) => { let q = x; return <g key={j}>{r.map((c, i) => { const a = q; q += w[i]; return <g key={i}><R x={a} y={y + j * 19} w={w[i]} h={19} f={j ? hi?.[j] ?? '#fff' : '#141414'} c={j ? SOFT : '#141414'} sw={0.7} /><T x={i ? a + w[i] - 5 : a + 5} y={y + j * 19 + 12.4} s={c} a={i ? 'end' : 'start'} b={!j} c={j ? INK : '#fff'} size={7.4} /></g>; })}</g>; })}</g>;
const rp = (v: number) => Math.round(v).toLocaleString('id-ID');

/** Mode Jalan dilihat dari samping: 8 anak tangga dari x = 104 ke 216, lantai 1 di y = 170, dak lantai 2 di y = 90. */
const pijak = (x: number) => 170 - Math.round((lim(x, 104 - 7, 216) - 104) / 14 + 0.5) * 10;
const Jalan = ({ x, on, v }: { x: number; on: boolean; v: boolean }) => {
  const y = on ? pijak(x) : 60;
  const mata = y - 36;
  return (
    <g>
      <rect x={12} y={170} width={296} height={12} fill={CON} stroke={INK} />
      <Hot id="lantai1" do={(s) => (s.on ? { x: 40 } : {})}><rect x={14} y={162} width={86} height={18} fill={on ? FILL : '#fff'} stroke={INK} strokeWidth={0.8} /><T x={57} y={174} s="Lantai 1" size={7} /></Hot>
      <path d={`M104 170${Array.from({ length: 8 }, (_, i) => `V${160 - i * 10}H${118 + i * 14}`).join('')}V170Z`} fill="#e7e2d6" stroke={INK} />
      <Hot id="dak" do={(s) => (s.on ? { x: 270 } : {})}><rect x={216} y={90} width={92} height={12} fill={on ? FILL : '#fff'} stroke={INK} /><T x={262} y={99} s="Dak lantai 2" size={7} /></Hot>
      {!v && <rect x={104} y={90} width={112} height={12} fill={CON} stroke={INK} />}
      <rect x={302} y={20} width={6} height={70} fill="#e7e2d6" stroke={INK} />
      <Man x={x} y={y} h={40} />
      {on && <g><L d={`M${x + 9} ${y}V${mata}`} c={BLUE} /><T x={x + 12} y={y - 16} s="1,55 m" a="start" c={BLUE} size={7} /></g>}
    </g>
  );
};

export const D6: Record<string, Prak> = {
  'gerak-3d': {
    s: { d: 0, x: 0, z: 0, a: 0 },
    v: (s) => <Grab id="layar" x={160} y={98} at={(x) => ({ a: lim(Math.round((160 - x) * 0.4) * -1, -40, 40) })}><Hall d={N(s.d)} x={N(s.x)} z={N(s.z)} a={N(s.a)} /></Grab>,
    keys: { w: (s) => ({ d: lim(N(s.d) + 0.6, 0, 11) }), s: (s) => ({ d: lim(N(s.d) - 0.6, 0, 11) }), a: (s) => ({ x: lim(N(s.x) - 0.2, -1, 1) }), d: (s) => ({ x: lim(N(s.x) + 0.2, -1, 1) }), e: (s) => ({ z: lim(N(s.z) + 0.3, -1.5, 1.5) }), q: (s) => ({ z: lim(N(s.z) - 0.3, -1.5, 1.5) }), 'Shift+w': (s) => ({ d: lim(N(s.d) + 1.8, 0, 11), run: true }) },
    wheel: (s, up) => ({ d: lim(N(s.d) + (up ? 0.6 : -0.6), 0, 11), w: true }),
    r: (s) => `Maju ${id2(N(s.d), 1)} m · geser ${id2(N(s.x), 1)} m · naik ${id2(N(s.z), 1)} m`,
    t: [tekan('w', 'Tekan W beberapa kali untuk maju', (s) => N(s.d) >= 1.7, 3), tekan('d', 'Tekan D untuk bergeser ke kanan', (s) => N(s.x) >= 0.35, 2), tekan('e', 'Tekan E untuk naik', (s) => N(s.z) >= 0.5, 2), seret('layar', [50, 0], 'Seret untuk menoleh. Di 3D aslinya pakai klik kanan', (s) => Math.abs(N(s.a)) > 12), gulir(true, 'Putar roda untuk maju', (s) => !!s.w)],
  },
  'jalan-3d': {
    s: { on: false, x: 76, v: true },
    v: (s) => <Jalan x={N(s.x)} on={!!s.on} v={!!s.v} />,
    c: [tog('on', 'Jalan'), tog('v', 'Dak diberi void')],
    keys: { w: (s) => (s.on ? { x: lim(N(s.x) + 14, 20, 290) } : {}), s: (s) => (s.on ? { x: lim(N(s.x) - 14, 20, 290) } : {}) },
    r: (s) => { const x = N(s.x); return !s.on ? 'Terbang: kamera bebas, tidak menempel di lantai.' : x >= 209 ? 'Lantai aktif: Lantai 2.' : !s.v && x > 130 ? 'Tangga belum punya void di dak Lantai 2, jadi kepala menembus dak.' : x >= 97 ? 'Di tangga: mata ikut naik mengikuti anak tangga.' : 'Lantai aktif: Lantai 1.'; },
    fig: [['Di lantai 1', { on: true, x: 60 }], ['Di tangga', { on: true, x: 153 }], ['Di dak lantai 2', { on: true, x: 250 }]],
    t: [nyala('on', 'Nyalakan Jalan'), tekan('w', 'Tekan W terus sampai berdiri di dak lantai 2', (s) => N(s.x) >= 216, 10), klik('lantai1', 'Klik Lantai 1 untuk pindah ke sana', (s) => N(s.x) < 100), nyala('v', 'Matikan void, lalu naik lagi', false), tekan('w', 'Tekan W sampai peringatannya muncul', (s) => !s.v && N(s.x) > 130, 7)],
  },
  'gaya-3d': {
    s: { g: 'Wireframe' },
    v: (s) => <Rumah g={s.g} />,
    c: [pick('g', 'Gaya 3D', ['Wireframe', 'Hidden Line', 'Realistis', 'Super Realistis'])],
    r: (s) => ({ Wireframe: 'Semua garis terlihat, termasuk yang di belakang.', 'Hidden Line': 'Garis di belakang disembunyikan.', Realistis: 'Tekstur, bayangan, dan langit.', 'Super Realistis': 'Ditambah rumput dan semak.' } as Record<string, string>)[s.g],
    fig: 'g',
    t: [pilih('g', 'Hidden Line', 'Pilih Hidden Line'), pilih('g', 'Realistis', 'Pilih Realistis'), pilih('g', 'Super Realistis', 'Pilih Super Realistis')],
  },
  'aliran-3d': {
    s: { on: false, j: 'Air bersih', p: false, m: true },
    v: (s) => { const C: Record<string, [string, string][]> = { Listrik: [['M30 130V46H150V80', '#d97706'], ['M150 46H276V120', '#d97706']], 'Air bersih': [['M36 160H84V36H214V96', WATER], ['M84 90H110', WATER]], 'Air kotor': [['M124 118V160H262V172', '#92400e']] }; const A = { Listrik: '#ffde1f', 'Air bersih': '#7ddcff', 'Air kotor': '#d19a6b' }[String(s.j)]; const n = { Listrik: 'Meteran ke panel, lalu ke lampu dan stopkontak', 'Air bersih': 'Sumur ke kran dan WC', 'Air kotor': 'WC ke septictank' }[String(s.j)]; return <g><R x={60} y={26} w={210} h={120} f="#f8fafc" />{Object.entries(C).map(([k, l]) => l.map(([d, c]) => <L key={d} d={d} c={k === s.j && !(k === 'Listrik' && !s.m && d.startsWith('M150')) ? c : '#d4d4d8'} w={k === s.j ? 4 : 2} />))}{!!s.on && C[s.j].filter(([d]) => s.m || !d.startsWith('M150')).map(([d]) => <path key={d} d={d} fill="none" stroke={A} strokeWidth={2.6} strokeDasharray="8 14">{!s.p && <animate attributeName="stroke-dashoffset" from="22" to="0" dur="0.8s" repeatCount="indefinite" />}</path>)}<T x={164} y={188} s={n} b size={7.5} /></g>; },
    c: [tog('on', 'Lihat aliran'), pick('j', 'Jaringan', ['Listrik', 'Air bersih', 'Air kotor']), tog('m', 'MCB stopkontak'), tog('p', 'Jeda')],
    fig: [['Listrik', { j: 'Listrik', on: true, p: true }], ['Air bersih', { on: true, p: true }], ['Air kotor', { j: 'Air kotor', on: true, p: true }]],
    t: [nyala('on', 'Nyalakan Lihat aliran'), pilih('j', 'Listrik', 'Pilih jaringan Listrik'), nyala('m', 'Matikan MCB stopkontak. Garis ke stopkontak berhenti', false), nyala('p', 'Tekan Jeda untuk menghentikan garisnya')],
  },
  matahari: {
    s: { j: 9, p: 40 },
    v: (s) => { const t = (N(s.j) - 6) / 12; const night = t < 0 || t > 1; const a = Math.PI * (1 - t); return <g><Rumah g="Realistis" sun={lim(t, 0, 1)} night={night} />{!night && <circle cx={160 + Math.cos(a) * 140} cy={74 - Math.sin(a) * 56} r={10} fill={YEL} stroke="#b8860b" />}{night && <g><circle cx={280} cy={26} r={9} fill="#e2e8f0" />{N(s.p) > 0 && [[152, 146], [226, 128]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={8 + N(s.p) * 0.22} fill="#fde047" fillOpacity={0.2 + N(s.p) / 500} />)}</g>}</g>; },
    c: [num('j', 'Jam', 5, 21, 1), num('p', 'Pendar lampu', 0, 150, 10, '%')],
    r: (s) => (N(s.j) < 6 || N(s.j) > 18 ? 'Malam: lampu menyala.' : N(s.j) < 12 ? 'Pagi: matahari dari timur.' : N(s.j) === 12 ? 'Tengah hari: bayangan paling pendek.' : 'Sore: matahari dari barat.'),
    fig: [['Jam 8 pagi', { j: 8 }], ['Jam 16 sore', { j: 16 }], ['Jam 19 malam', { j: 19 }]],
    t: [isi('j', 16, 'Isi jam 16. Bayangannya pindah sisi'), isi('j', 19, 'Isi jam 19. Lampunya menyala'), isi('p', 100, 'Isi Pendar lampu 100% dan bandingkan silaunya')],
  },
  render: {
    s: { z: 1, d: 0, u: false },
    v: (s) => <g><Grab id="kamera" x={160} y={98} at={(x) => ({ z: lim(1 + (x - 160) / 200, 0.8, 1.6) })}><g transform={`translate(160 98) scale(${N(s.z)}) translate(-160 -98)`}><Rumah g={s.d ? 'Super Realistis' : 'Realistis'} /></g></Grab>{!!s.d && <g><rect x={96} y={168} width={128} height={18} rx={4} fill="#141414" /><T x={160} y={180} s={s.u ? 'render.png tersimpan' : 'Render selesai'} c="#fff" b /></g>}</g>,
    c: [btn('render', 'Render Foto', () => ({ d: 1 })), btn('unduh', 'Unduh PNG', (s) => (s.d ? { u: true } : {}))],
    t: [seret('kamera', [60, 0], 'Seret untuk mengatur kamera', (s) => N(s.z) > 1.15), tombol('render', 'Tekan Render Foto', (s) => !!s.d), tombol('unduh', 'Unduh hasilnya', (s) => !!s.u)],
  },
  pdf: {
    s: { f: '', dim: true, u: false },
    v: (s) => <g>{s.f === 'DXF' ? <g><rect width={320} height={196} fill="#18181b" /><g fill="none" strokeWidth={1.4}><path d="M60 50H240V150H60ZM130 50V150M130 100H240" stroke="#f4f4f5" /><path d="M160 47h30M160 53h30" stroke="#38bdf8" /><path d="M150 100v-22a22 22 0 0 1 22 22" stroke="#4ade80" /></g>{[['DINDING', '#f4f4f5'], ['JENDELA', '#38bdf8'], ['PINTU', '#4ade80']].map(([t, c], i) => <g key={t}><rect x={254} y={52 + i * 18} width={9} height={9} fill={c} /><T x={268} y={60 + i * 18} s={t} c={c} a="start" size={7} /></g>)}</g> : s.f === 'PDF' ? <Sheet no="1" t="Lantai 1" scale="A3"><Plan dim={!!s.dim} /></Sheet> : <g><FileT x={80} t="PDF" c={RED} /><FileT x={190} t="DXF" c={BLUE} /></g>}{!!s.u && <T x={160} y={192} s="File terunduh" c={GREEN} b />}</g>,
    c: [pick('f', 'Unduh sebagai', [['PDF', 'PDF A3'], ['DXF', 'DXF untuk AutoCAD']]), tog('dim', 'Tampilkan ukuran di PDF'), btn('unduh', 'Unduh', (s) => (s.f ? { u: true } : {}))],
    fig: [['PDF A3 dengan ukuran', { f: 'PDF' }], ['DXF terbagi per layer', { f: 'DXF' }]],
    t: [pilih('f', 'PDF', 'Pilih PDF A3'), nyala('dim', 'Matikan ukurannya', false), pilih('f', 'DXF', 'Pilih DXF. Garisnya terbagi per layer'), tombol('unduh', 'Tekan Unduh', (s) => !!s.u)],
  },
  'gambar-kerja': {
    s: { a: true, b: false, k: '', u: false },
    v: (s) => { const l: [string, string][] = [...(s.a ? [['ARS-01', 'Denah'], ['ARS-02', 'Tampak'], ['ARS-03', 'Potongan']] : []), ...(s.b ? [['STR-01', 'Pondasi'], ['STR-02', 'Balok']] : [])] as [string, string][]; return <g>{l.slice().reverse().map(([no, t], i) => { const q = l.length - 1 - i; return <g key={no} transform={`translate(${q * 16} ${q * 8})`}><Sheet no={no} t={t} x={16} y={8} w={220} h={146}>{q === 0 && <g transform="translate(-24 -14)"><Plan dim /></g>}</Sheet></g>; })}{!!s.k && l.length > 0 && <T x={204.5} y={52} s={s.k} size={6} b />}{!l.length && <T x={160} y={98} s="Centang bagian yang diperlukan" />}{!!s.u && <T x={160} y={192} s="PDF terunduh" c={GREEN} b />}</g>; },
    c: [tog('a', 'Bagian Arsitektur'), tog('b', 'Bagian Struktur'), text('k', 'Nama proyek di kop', 'Rumah Pak Budi'), btn('unduh', 'Unduh gambar kerja', (s) => (s.a || s.b ? { u: true } : {}))],
    r: (s) => `${(s.a ? 3 : 0) + (s.b ? 2 : 0)} lembar. Nomornya urut per bagian.`,
    t: [nyala('b', 'Centang bagian Struktur'), isi('k', 'Rumah Budi', 'Ketik Rumah Budi sebagai nama proyek'), tombol('unduh', 'Tekan Unduh gambar kerja', (s) => !!s.u)],
  },
  'gambar-kerja-struktur': {
    s: { d: 150, w: 180 },
    v: (s) => { const a = N(s.w) / 1.44; const p = a / N(s.d); return <g><rect x={0} y={118} width={320} height={78} fill="#d6c3a5" /><R x={60} y={36} w={26} h={106} f="#e9d5ff" c="#a21caf" /><R x={22} y={142} w={102} h={18} f="#bfdbfe" c={BLUE} /><path d="M73 10V32m-6 -7l6 8l6 -8" fill="none" stroke={RED} strokeWidth={2.4} /><T x={88} y={20} s={`${N(s.w)} kN`} a="start" c={RED} b />{[32, 52, 73, 94, 114].map((x) => <path key={x} d={`M${x} 184V165m-3 5l3 -6l3 6`} fill="none" stroke={GREEN} strokeWidth={1.4} />)}<T x={73} y={154} s="F1 · 1,20 × 1,20" size={7} b /><R x={170} y={48} w={130} h={16} f="#f4f4f5" /><rect x={170} y={48} width={Math.min(130, p * 100)} height={16} fill={p > 1 ? RED : GREEN} /><L d="M270 42V70" w={1.6} /><T x={270} y={38} s="100%" size={7} /><T x={235} y={88} s={`Terpakai ${Math.round(p * 100)}%`} b size={11} c={p > 1 ? RED : GREEN} /><T x={235} y={102} s={p > 1 ? 'KURANG' : 'CUKUP'} b c={p > 1 ? RED : GREEN} /></g>; },
    c: [num('d', 'Daya dukung tanah', 50, 300, 10, 'kN/m²'), num('w', 'Beban di kolom ini', 60, 300, 10, 'kN')],
    r: (s) => `${N(s.w)} ÷ 1,44 m² = ${id2(N(s.w) / 1.44, 0)} kN/m², dibanding ${N(s.d)}`,
    fig: [['Cukup', {}], ['KURANG: masuk daftar yang harus diputuskan', { d: 90 }]],
    t: [isi('d', 100, 'Isi daya dukung tanah 100. Hasilnya KURANG'), isi('d', 200, 'Isi 200, misalnya dari hasil uji tanah')],
  },
  'gambar-kerja-mep': {
    s: { p: 2, b: false, l: 12 },
    v: (s) => { const btu = N(s.l) * 500 * (s.b ? 1.1 : 1) + Math.max(0, N(s.p) - 2) * 600; const pk = btu <= 5000 ? '½' : btu <= 7000 ? '¾' : btu <= 9000 ? '1' : btu <= 12000 ? '1½' : '2'; const w = Math.sqrt(N(s.l)) * 30; return <g><Room x={96 - w / 2} y={98 - w / 2} w={w} h={w} />{s.b && <g><rect x={96 - w / 2 - 6} y={98 - w / 2} width={6} height={w} fill={YEL} /><T x={96 - w / 2 - 10} y={100} s="barat" size={7} a="end" /></g>}{Array.from({ length: N(s.p) }, (_, i) => <Man key={i} x={96 + (i - (N(s.p) - 1) / 2) * 13} y={118} h={30} />)}<R x={204} y={50} w={92} h={26} rx={4} /><L d="M212 70H288" c={SOFT} /><T x={250} y={64} s={`AC ${pk} PK`} b size={10} />{[222, 250, 278].map((x) => <path key={x} d={`M${x} 82q-5 8 0 14t0 14`} fill="none" stroke="#38bdf8" strokeWidth={2} />)}<T x={250} y={132} s={`${rp(btu)} BTU/jam`} b /></g>; },
    c: [num('p', 'Penghuni ruang ini', 1, 6, 1, 'org'), num('l', 'Luas ruang', 6, 24, 1, 'm²'), tog('b', 'Dinding menghadap barat')],
    r: (s) => `${N(s.l)} m² × 500${s.b ? ' + 10%' : ''}${N(s.p) > 2 ? ` + ${N(s.p) - 2} × 600` : ''}`,
    t: [isi('p', 4, 'Isi 4 penghuni'), nyala('b', 'Nyalakan dinding menghadap barat'), isi('l', 20, 'Isi luas 20 m². Lihat PK yang disarankan')],
  },
  'gambar-kerja-belanja': {
    s: { n: 0 },
    v: (s) => { const rows = [['No', 'Bahan', 'Beli'], ['12', 'Hebel 10 cm', '412 bh'], ['13', 'Besi Ø12', '34 btg'], ['14', 'Lampu 12 W', '9 bh']]; return <g>{rows.map((r, j) => <Hot key={j} id={`b${j}`} do={() => (j ? { n: j } : {})}><R x={12} y={24 + j * 26} w={122} h={26} f={!j ? '#141414' : s.n === j ? YEL : '#fff'} c={SOFT} /><T x={24} y={40 + j * 26} s={r[0]} b c={j ? INK : '#fff'} /><T x={38} y={40 + j * 26} s={r[1]} a="start" c={j ? INK : '#fff'} size={7.4} /><T x={129} y={40 + j * 26} s={r[2]} a="end" c={j ? INK : '#fff'} size={7.4} /></Hot>)}<g><Room x={156} y={36} w={70} h={56} n={s.n ? '' : 'Kamar'} /><Room x={226} y={36} w={76} h={110} /><Room x={156} y={92} w={70} h={54} />{s.n === 1 && <g><W pts={[[156, 36], [302, 36], [302, 146], [156, 146]]} c="#b8860b" w={7} /><W pts={[[226, 36], [226, 146]]} open c="#b8860b" w={7} /></g>}{s.n === 2 && [[156, 36], [226, 36], [302, 36], [156, 146], [226, 146], [302, 146]].map(([x, y]) => <rect key={`${x}${y}`} x={x - 6} y={y - 6} width={12} height={12} fill={YEL} stroke="#b8860b" />)}{s.n === 3 && [[190, 64], [190, 118], [264, 60], [264, 120]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={6} fill={YEL} stroke="#b8860b" />)}{N(s.n) > 0 && <T x={229} y={166} s={`Letak barang no. ${11 + N(s.n)}`} b />}</g></g>; },
    r: (s) => (N(s.n) ? 'Nomornya sama di PDF, denah letak, dan Excel.' : 'Klik barang di daftar untuk melihat letaknya.'),
    t: [klik('b1', 'Klik Hebel. Letaknya menyala di denah', (s) => s.n === 1), klik('b2', 'Klik Besi', (s) => s.n === 2), klik('b3', 'Klik Lampu', (s) => s.n === 3)],
  },
  'menu-belanja': {
    s: { k: 412, h: 0, c: 5 },
    v: (s) => { const beli = Math.ceil(N(s.k) * (1 + N(s.c) / 100)); const t = beli * N(s.h); return <Tab x={16} y={30} w={[92, 62, 62, 72]} rows={[['Bahan', 'Beli', 'Harga', 'Jumlah'], ['Hebel 10 cm', `${beli} bh`, N(s.h) ? rp(N(s.h)) : 'kosong', N(s.h) ? rp(t) : '-'], ['Semen 50 kg', '38 sak', '65.000', rp(38 * 65000)], ['Total', '', '', rp(t + 38 * 65000)]]} hi={{ 1: N(s.h) ? '#fff' : '#fee2e2', 3: '#f4f4f5' }} />; },
    c: [num('h', 'Harga satuan hebel', 0, 30000, 100, 'Rp'), num('c', 'Cadangan', 0, 20, 1, '%'), num('k', 'Kebutuhan dari denah', 100, 1000, 1, 'bh')],
    r: (s) => `${N(s.k)} × ${id2(1 + N(s.c) / 100)} = ${Math.ceil(N(s.k) * (1 + N(s.c) / 100))} buah, dibulatkan ke atas`,
    t: [isi('h', 12000, 'Isi harga hebel 12000. Tanda merahnya hilang'), isi('c', 10, 'Isi cadangan 10%')],
  },
  'gambar-kerja-tapak': {
    s: { a: 8, t: 6 },
    v: (s) => { const e = 90 - Math.abs(N(s.a) - 12) * 15; const l = N(s.t) / Math.tan((lim(e, 8, 89) * Math.PI) / 180); const dir = N(s.a) < 12 ? -1 : 1; const z = 11; const x = 160; const w = 60; const sx = dir > 0 ? x + w / 2 : x - w / 2; const m = Math.min(l * z, 120); const an = (e * Math.PI) / 180; return <g><L d="M10 160H310" w={1.6} /><path d={`M${sx} 160h${dir * m}v5h${-dir * m}z`} fill="#1f2937" fillOpacity={0.5} /><R x={x - w / 2} y={160 - N(s.t) * z} w={w} h={N(s.t) * z} f={FILL} /><T x={x} y={140} s="Rumah" b /><circle cx={x - dir * Math.cos(an) * 130} cy={150 - Math.sin(an) * 128} r={9} fill={YEL} stroke="#b8860b" />{l * z > 2 && <Dim x1={sx} y1={180} x2={sx + dir * m} y2={180} s={`${id2(l, 1)} m`} />}</g>; },
    c: [num('a', 'Jam', 7, 17, 1), num('t', 'Tinggi rumah', 3, 10, 0.5, 'm')],
    r: (s) => { const e = 90 - Math.abs(N(s.a) - 12) * 15; return e >= 89 ? 'Tengah hari: hampir tanpa bayangan.' : `${id2(N(s.t), 1)} ÷ tan ${e}° = ${id2(N(s.t) / Math.tan((e * Math.PI) / 180), 1)} m bayangan`; },
    fig: [['Jam 8: bayangan panjang ke barat', {}], ['Jam 12: hampir tanpa bayangan', { a: 12 }], ['Jam 15: bayangan ke timur', { a: 15 }]],
    t: [isi('a', 15, 'Isi jam 15. Bayangannya berpindah'), isi('t', 9, 'Isi tinggi 9 m. Bayangannya memanjang'), isi('a', 12, 'Isi jam 12')],
  },
  'unduh-3d': {
    s: { f: 'GLB', u: false },
    v: (s) => <g><Rumah g={s.f === 'GLB' ? 'Realistis' : 'Hidden Line'} />{s.f === 'DAE' && <g><Box o={HO} x={0} y={0} w={4.2} d={3} h={1.7} c="#efe6d4" /><Poly3 o={HO} p={[[-0.3, 3.3, 1.7], [4.5, 3.3, 1.7], [4.5, 1.5, 3], [-0.3, 1.5, 3]]} c="#b4532f" /></g>}<rect x={216} y={10} width={94} height={34} rx={5} fill="#fff" stroke={INK} /><T x={263} y={24} s={s.f === 'GLB' ? 'rumah.glb' : 'rumah.dae'} b size={9} /><T x={263} y={37} s={s.u ? 'terunduh' : s.f === 'GLB' ? 'tekstur + lampu' : 'warna saja'} size={7} c={s.u ? GREEN : INK} /></g>,
    c: [pick('f', 'Format', [['GLB', 'GLB: Blender, SketchUp 2024+'], ['DAE', 'DAE: SketchUp lama']]), btn('unduh', 'Unduh', () => ({ u: true }))],
    fig: 'f',
    t: [pilih('f', 'DAE', 'Pilih DAE. Hanya warnanya yang ikut'), pilih('f', 'GLB', 'Pilih GLB. Tekstur dan lampu ikut'), tombol('unduh', 'Tekan Unduh', (s) => !!s.u)],
  },
  screenshot: {
    s: { on: false, x: 0 },
    v: (s) => <g><Grab id="denah" x={160 + N(s.x)} y={98} at={(x) => (s.on ? { x: lim(x - 160, -60, 60) } : {})}><g transform={`translate(${N(s.x)} 0)`}><rect x={90} y={30} width={160} height={136} fill="transparent" /><Room x={96} y={50} w={70} h={96} n="Kamar" /><Room x={166} y={50} w={80} h={96} n="Keluarga" /></g></Grab>{!s.on && <g><R x={0} y={0} w={320} h={22} f="#141414" c="none" /><T x={40} y={14} s="RaB.Ku" c="#fff" b /><R x={0} y={22} w={30} h={174} f="#f4f4f5" />{[40, 64, 88, 112].map((y) => <R key={y} x={7} y={y} w={16} h={16} rx={3} />)}<Btn id="mode" x={206} y={2} w={106} t="Mode Screenshot" do={() => ({ on: true })} /></g>}{!!s.on && !s.off && <Hot id="layar" do={() => ({ on: false, done: true })}><rect x={4} y={168} width={312} height={24} fill="#141414" fillOpacity={0.75} rx={5} /><T x={160} y={183} s="Ketuk di sini: Selesai" c="#fff" b /></Hot>}</g>,
    r: (s) => (s.on ? 'Semua menu disembunyikan. Denah hanya bisa digeser.' : 'Menu terlihat.'),
    t: [klik('mode', 'Klik Mode Screenshot. Menunya hilang', (s) => !!s.on), seret('denah', [30, 0], 'Geser denahnya ke tempat yang pas', (s) => Math.abs(N(s.x)) > 15), klik('layar', 'Ketuk Selesai untuk kembali', (s) => !!s.done)],
  },
  import: {
    s: { f: '', q: 60, ok: false },
    v: (s) => <g>{!s.f ? <g><FileT x={60} t="DXF" c={BLUE} /><FileT x={136} t="FOTO" c={GREEN} /><FileT x={212} t="PDF" c={RED} /></g> : !s.ok ? <g><path d={`M${N(s.q)} 40L250 30L270 166L40 158Z`} fill="#efe9dc" stroke={SOFT} /><g stroke="#57534e" strokeWidth={3} fill="none"><path d={`M${N(s.q) + 22} 54L230 46L246 148L66 142ZM${148} 50L152 145`} /></g><Grab id="sudut" x={N(s.q)} y={40} at={(x) => ({ q: snap(lim(x, 36, 90), 2) })} /><T x={156} y={188} s="Tarik sudutnya ke pojok kertas" size={7.5} /></g> : <g><Room x={66} y={40} w={90} h={112} n="Kamar" /><Room x={156} y={40} w={96} h={112} n="Keluarga" /><T x={160} y={176} s="Terbaca: 2 ruangan" c={GREEN} b /></g>}</g>,
    c: [pick('f', 'Pilih file', [['DXF', 'denah.dxf'], ['Foto', 'foto-denah.jpg']]), btn('baca', 'Tinjau hasil', (s) => (s.f ? { ok: true } : {}))],
    fig: [['Foto diluruskan dengan 4 sudut', { f: 'Foto' }], ['Hasilnya menjadi ruangan', { f: 'Foto', ok: true }]],
    t: [pilih('f', 'Foto', 'Pilih foto-denah.jpg'), seret('sudut', [-16, 0], 'Tarik sudut kiri atas ke pojok kertas', (s) => N(s.q) < 52), tombol('baca', 'Tekan Tinjau hasil', (s) => !!s.ok)],
  },
  live: {
    s: { x: 90, a: 'Hanya lihat', m: 0 },
    v: (s) => { const Scr = ({ x, n, c, on }: { x: number; n: string; c: string; on?: boolean }) => <g><R x={x} y={24} w={144} h={128} rx={6} /><T x={x + 72} y={18} s={n} b c={c} /><rect x={x + 18 + N(s.x) * 0.35 - 20} y={56} width={56} height={56} fill={FILL} stroke={INK} strokeWidth={3} />{on && <path d={`M${x + 40 + N(s.x) * 0.35} 96l0 16l4 -4l3 7l3 -1l-3 -7l6 0z`} fill={c} stroke="#fff" strokeWidth={0.8} />}</g>; return <g><Grab id="a" x={N(s.x)} y={80} at={(x) => ({ x: snap(lim(x, 60, 230), 5) })}><Scr x={8} n="Anda" c={BLUE} on /></Grab><Hot id="b" do={(q) => (q.a === 'Bisa edit' ? { x: 60, m: 1 } : { no: true })}><Scr x={168} n="Rekan" c={GREEN} on={s.a === 'Bisa edit'} /></Hot><T x={160} y={176} s={s.m ? 'Rekan menggeser ruangan. Layar Anda ikut.' : s.no && s.a !== 'Bisa edit' ? 'Rekan hanya bisa melihat.' : 'Kedua layar selalu sama.'} b /></g>; },
    c: [pick('a', 'Akses rekan', ['Hanya lihat', 'Bisa edit'])],
    t: [seret('a', [80, 0], 'Seret ruangan di layar Anda. Layar rekan ikut', (s) => N(s.x) > 140), klik('b', 'Klik layar rekan. Ia belum bisa mengubah', (s) => !!s.no), pilih('a', 'Bisa edit', 'Beri akses Bisa edit'), klik('b', 'Klik layar rekan lagi. Ruangannya bergeser', (s) => !!s.m)],
  },
  'tautan-klien': {
    s: { m: 'Limited', d: '' },
    v: (s) => { const Ph = ({ id, x, n }: { id: string; x: number; n: string }) => { const first = s.d === id; const open = s.m === 'Public' ? String(s.d).includes(id) : s.m === 'Limited' ? first : false; const no = s.m === 'Restricted' ? s.t === id : s.m === 'Limited' && s.d && !first && s.t === id; return <Hot id={id} do={(q) => ({ t: id, d: q.m === 'Public' ? (String(q.d).includes(id) ? q.d : String(q.d) + id) : q.d || (q.m === 'Limited' ? id : '') })}><R x={x} y={26} w={78} h={132} rx={9} sw={2} /><T x={x + 39} y={174} s={n} b />{open ? <g transform={`translate(${x + 3} 62) scale(0.225)`}><Rumah g="Realistis" /></g> : <T x={x + 39} y={92} s={no ? 'Ditolak' : 'Ketuk tautan'} c={no ? RED : SOFT} b />}</Hot>; }; return <g><Ph id="x" x={60} n="HP pertama" /><Ph id="y" x={182} n="HP kedua" /></g>; },
    c: [pick('m', 'Jenis tautan', ['Public', 'Limited', 'Restricted'])],
    r: (s) => ({ Public: 'Siapa pun yang memegang tautan bisa membuka.', Limited: 'Terkunci di perangkat pertama, dengan batas waktu.', Restricted: 'Tautan ditutup.' } as Record<string, string>)[s.m],
    t: [klik('x', 'Buka tautan di HP pertama', (s) => String(s.d).includes('x')), klik('y', 'Coba buka di HP kedua. Limited menolaknya', (s) => s.t === 'y'), pilih('m', 'Public', 'Ganti menjadi Public'), klik('y', 'Buka lagi di HP kedua', (s) => String(s.d).includes('y'))],
  },
  universal: {
    s: { u: 3000, own: 0 },
    v: (s) => { const col = (k: number) => (k <= 3000 ? '#fbbf24' : k <= 4000 ? '#fde68a' : '#bfdbfe'); return <g><Btn id="induk" x={112} y={14} w={96} t={`Universal ${N(s.u)} K`} on do={() => ({})} />{[50, 124, 198, 272].map((x, i) => { const own = i === 2 && N(s.own); const k = own || N(s.u); return <Hot key={x} id={`l${i}`} do={(q) => (i === 2 ? { own: q.own ? 0 : q.u } : {})}><L d={`M160 34V56H${x}V88`} c={own ? '#e4e4e7' : INK} dash={own ? '3 3' : undefined} /><circle cx={x} cy={112} r={24} fill={col(k)} fillOpacity={0.45} /><circle cx={x} cy={112} r={12} fill={col(k)} stroke={own ? RED : INK} strokeWidth={1.6} /><T x={x} y={152} s={`${k} K`} b c={own ? RED : INK} /><T x={x} y={164} s={own ? 'sendiri' : 'ikut'} size={7} /></Hot>; })}</g>; },
    c: [pick('u', 'Warna cahaya universal', [[3000, '3000 K'], [4000, '4000 K'], [6500, '6500 K']])],
    r: (s) => (s.own ? 'Lampu ketiga memakai nilainya sendiri.' : 'Semua lampu ikut Universal.'),
    fig: [['Semua ikut induk', {}], ['Satu diputus: nilainya sendiri', { u: 6500, own: 3000 }]],
    t: [klik('l2', 'Klik lampu ketiga untuk memutusnya. Nilainya tidak melompat', (s) => !!s.own), pilih('u', 6500, 'Ganti universal ke 6500 K. Lampu ketiga tetap'), klik('l2', 'Klik lagi untuk menyambungkan. Ia ikut induknya', (s) => !s.own)],
  },
  'pilih-banyak': {
    s: { q: '', dx: 0 },
    v: (s) => <g>{[0, 1, 2].map((i) => { const on = String(s.q).includes(String(i)); const x = 40 + i * 80 + (on ? N(s.dx) : 0); return <Grab key={i} id={`r${i}`} x={x} y={60} at={(nx, _y, q, m) => (!m.Shift && String(q.q).includes(String(i)) ? { dx: snap(lim(nx - 40 - i * 80, -20, 50), 5) } : {})} do={(q, m) => ({ q: m.Shift ? (String(q.q).includes(String(i)) ? String(q.q).replace(String(i), '') : String(q.q) + i) : String(i) })}><Room x={x} y={60} w={64} h={76} n={`Kamar ${i + 1}`} on={on} /></Grab>; })}</g>,
    r: (s) => `${String(s.q).length} dipilih`,
    t: [klik('r0', 'Klik Kamar 1', (s) => s.q === '0'), klik('r1', 'Tahan Shift lalu klik Kamar 2', (s) => String(s.q).length === 2, 'Shift'), seret('r0', [30, 0], 'Seret salah satunya. Keduanya bergerak', (s) => N(s.dx) >= 20), klik('r0', 'Tahan Shift lalu klik Kamar 1 untuk melepasnya', (s) => String(s.q).length === 1, 'Shift')],
  },
  snap: {
    s: { x: 210, k: '' },
    v: (s) => { const st = N(s.x) === 130; return <g><Room x={50} y={50} w={80} h={90} n="Kamar 1" /><rect x={130} y={50} width={25} height={90} fill={YEL} fillOpacity={0.3} /><T x={142} y={42} s="25 cm" size={7} /><Grab id="b" x={N(s.x)} y={50} at={(x) => ({ x: Math.abs(x - 130) < 25 ? 130 : snap(lim(x, 130, 226), 5), k: '' })}><Room x={N(s.x)} y={50} w={80} h={90} n="Kamar 2" on /></Grab>{st && <L d="M130 38V152" c={RED} w={2.4} />}</g>; },
    keys: { ArrowRight: (s) => ({ x: lim(N(s.x) + 5, 130, 226), k: '5' }), ArrowLeft: (s) => ({ x: lim(N(s.x) - 5, 130, 226), k: '5' }), 'Shift+ArrowRight': (s) => ({ x: lim(N(s.x) + 50, 130, 226), k: '50' }), 'Ctrl+ArrowRight': (s) => ({ x: lim(N(s.x) + 1, 130, 226), k: '1' }), 'Shift+ArrowLeft': (s) => ({ x: lim(N(s.x) - 50, 130, 226), k: '50' }), 'Ctrl+ArrowLeft': (s) => ({ x: lim(N(s.x) - 1, 130, 226), k: '1' }) },
    r: (s) => `Jarak ${N(s.x) - 130} cm${s.k ? ` · langkah ${s.k} cm` : ''}`,
    t: [seret('b', [-66, 0], 'Seret Kamar 2 masuk ke daerah kuning. Ia menempel sendiri', (s) => N(s.x) === 130), tekan('ArrowRight', 'Tekan panah kanan: 5 cm', (s) => s.k === '5'), tekan('Shift+ArrowRight', 'Shift + panah kanan: 50 cm', (s) => s.k === '50'), tekan('Ctrl+ArrowRight', 'Ctrl + panah kanan: 1 cm', (s) => s.k === '1')],
  },
  otomatis: {
    s: { w: 160, del: false, add: false },
    v: (s) => { const w = N(s.w); const xs = [0, w / 2, w]; return <g><Room x={60} y={50} w={w} h={96} n="Ruangan" />{xs.map((x, i) => [50, 146].map((y) => (i === 1 && y === 50 && s.del ? <g key={`${i}${y}`}><rect x={54 + x} y={y - 6} width={12} height={12} fill="#fff" stroke={RED} strokeDasharray="3 2" /></g> : <Hot key={`${i}${y}`} id={`k${i}${y}`} do={() => (i === 1 && y === 50 ? { del: true } : {})}><rect x={54 + x} y={y - 6} width={12} height={12} fill="#a21caf" /></Hot>)))}{!!s.add && <rect x={94} y={140} width={12} height={12} fill={GREEN} stroke={INK} />}<Grab id="dinding" x={60 + w} y={98} at={(x) => ({ w: snap(lim(x - 60, 120, 230), 5) })} /></g>; },
    c: [btn('tambah', 'Tambah kolom sendiri', () => ({ add: true })), btn('balik', 'Kembalikan yang otomatis', () => ({ del: false }))],
    r: (s) => `Ungu dari sistem${s.add ? ', hijau buatan Anda' : ''}${s.del ? ', merah putus-putus sudah dihapus' : ''}`,
    t: [klik('k150', 'Klik kolom tengah atas untuk menghapusnya', (s) => !!s.del), tombol('tambah', 'Tambah kolom sendiri', (s) => !!s.add), seret('dinding', [40, 0], 'Seret dinding kanan. Yang Anda hapus dan tambah tetap diingat', (s) => N(s.w) >= 185), tombol('balik', 'Kembalikan yang otomatis', (s) => !s.del)],
  },
  kunci: {
    s: { on: false, x: 80, no: 0 },
    v: (s) => <g><Grab id="kamar" x={N(s.x)} y={50} at={(x) => (s.on ? { no: 1 } : { x: snap(lim(x, 20, 200), 5) })}><Room x={N(s.x)} y={50} w={100} h={90} n="Kamar" on={!s.on} /></Grab>{!!s.on && <g transform="translate(286 28)"><rect x={-9} y={0} width={18} height={14} rx={3} fill={INK} /><path d="M-5 0v-5a5 5 0 0 1 10 0v5" fill="none" stroke={INK} strokeWidth={2.6} /></g>}{!!s.on && !!s.no && <T x={160} y={172} s="Terkunci. Denah tidak berubah." c={RED} b />}</g>,
    c: [tog('on', 'Lock Edit')],
    r: (s) => (s.on ? 'Hanya bisa dilihat, digeser layarnya, dan dijelajahi.' : 'Denah bisa diubah.'),
    t: [nyala('on', 'Nyalakan Lock Edit'), seret('kamar', [40, 0], 'Coba seret kamarnya. Tidak bergerak', (s) => !!s.no), nyala('on', 'Matikan Lock Edit', false), seret('kamar', [50, 0], 'Seret lagi. Sekarang bergerak', (s) => N(s.x) > 110)],
  },
  luas: {
    s: { v: false, c: true, u: 1 },
    v: (s) => <g><g><Room x={40} y={40} w={90} h={110} n="6 × 5 m" />{!!s.v && <g><R x={52} y={56} w={36} h={36} f="#fff" dash="3 2" /><T x={70} y={77} s="void" size={7} /></g>}</g><g><rect x={130} y={80} width={70} height={70} fill={s.c ? '#dbeafe' : '#fff'} stroke={BLUE} strokeDasharray="5 3" /><T x={165} y={118} s="Carport" b c={BLUE} /></g><Tab x={212} y={48} w={[58, 38]} rows={[['Luas', 'm²'], ['Lantai', id2(30 - (s.v ? 4 : 0), 0)], ['Bangunan', id2((30 - (s.v ? 4 : 0)) * N(s.u), 0)], ['Tanah', id2(30 + (s.c ? 12 : 0), 0)]]} /></g>,
    c: [tog('v', 'Void 4 m²'), tog('c', 'Carport 12 m²'), num('u', 'Jumlah unit', 1, 6, 1)],
    r: () => 'Carport masuk Luas Tanah, tetapi tidak masuk Luas Bangunan.',
    t: [nyala('v', 'Nyalakan void. Luas lantai berkurang'), nyala('c', 'Matikan carport. Hanya Luas Tanah yang berubah', false), isi('u', 3, 'Isi 3 unit. Luas Bangunan dikali 3')],
  },
  'hitung-dinding': {
    s: { j: 'Luar', p: 4, w: false },
    v: (s) => { const C: Record<string, [number, number]> = { Luar: [1, 2], 'Dempet Ruang': [0.5, 1], 'Dempet Tetangga': [1, 1], 'Tanpa Dinding': [0, 0] }; const [b, m] = C[s.j]; const o: IsoO = { ox: 60, oy: 62, k: 22 }; const w = N(s.p) * 0.75; return <g>{b > 0 ? <g>{m === 2 && <Box o={o} x={0} y={0} w={w} d={0.12} h={2} c="#93c5fd" />}<Box o={o} x={0} y={0.12} w={w} d={0.5 * b + 0.15} h={2} c="#d9775a" /><Box o={o} x={0} y={0.27 + 0.5 * b} w={w} d={0.12} h={2} c="#93c5fd" /></g> : <Poly3 o={o} p={[[0, 0, 0], [w, 0, 0], [w, 0.4, 0], [0, 0.4, 0]]} c="#f4f4f5" />}{(() => { const A = N(s.p) * 3; const q = s.w ? 1.8 : 0; return <Tab x={184} y={40} w={[62, 62]} rows={[['Pekerjaan', 'm²'], ['Bata', id2(Math.max(0, A - q) * b, 1)], ['Plester', id2(Math.max(0, A - q) * m, 1)], ['Cat', id2(Math.max(0, A - q) * m, 1)]]} />; })()}<T x={60} y={182} s="merah = bata, biru = plester" size={7} c="#52525b" /></g>; },
    c: [pick('j', 'Status dinding', ['Luar', 'Dempet Ruang', 'Dempet Tetangga', 'Tanpa Dinding']), num('p', 'Panjang (tinggi 3 m)', 2, 6, 0.5, 'm'), tog('w', 'Kurangi luas bukaan (jendela 1,8 m²)')],
    r: (s) => `Luas sisi ${id2(N(s.p), 1)} × 3 = ${id2(N(s.p) * 3, 1)} m²`,
    fig: 'j',
    t: [pilih('j', 'Dempet Ruang', 'Pilih Dempet Ruang. Batanya setengah untuk ruangan ini'), pilih('j', 'Luar', 'Pilih Luar lagi'), nyala('w', 'Nyalakan pengurangan bukaan')],
  },
  'saran-rab': {
    s: { p: 8, l: 12, ok: false },
    v: (s) => { const [p, l] = [N(s.p), N(s.l)]; const z = Math.min(8, 110 / Math.max(p, l)); return <g><Room x={74 - (p * z) / 2} y={92 - (l * z) / 2} w={p * z} h={l * z} n="Denah" /><Dim x1={74 - (p * z) / 2} y1={168} x2={74 + (p * z) / 2} y2={168} s={id2(p, 0)} />{s.ok ? <Tab x={142} y={40} w={[108, 56]} rows={[['Saran pekerjaan', 'Volume'], ['Pembersihan lahan', `${(p + 2) * (l + 2)} m²`], ['Bouwplank', `${2 * (p + l) + 8} m`], ['Titik lampu (taksiran)', `${Math.ceil((p * l) / 9)} titik`]]} /> : <T x={222} y={96} s="Tekan Saran dari denah" c="#52525b" />}</g>; },
    c: [num('p', 'Lebar bangunan', 4, 14, 1, 'm'), num('l', 'Panjang bangunan', 6, 18, 1, 'm'), btn('saran', 'Saran dari denah', () => ({ ok: true }))],
    r: (s) => `Pembersihan = (${N(s.p)} + 2) × (${N(s.l)} + 2) = ${(N(s.p) + 2) * (N(s.l) + 2)} m²`,
    t: [tombol('saran', 'Tekan Saran dari denah. Daftarnya terisi', (s) => !!s.ok), isi('p', 10, 'Isi lebar 10 m. Volumenya ikut')],
  },
  'update-rab': {
    s: { w: 4, v: 4, m: false, e: false },
    v: (s) => { const now = N(s.w) * 3; const old = N(s.v) * 3; const ch = now !== old; return <g><Room x={16} y={50} w={N(s.w) * 16} h={48} n="Kamar" /><Grab id="dinding" x={16 + N(s.w) * 16} y={74} at={(x) => ({ w: lim(snap((x - 16) / 16, 0.5), 3, 7) })} /><Tab x={140} y={44} w={[106, 62]} rows={[['Uraian', 'Volume'], [s.e ? 'Keramik lantai putih' : 'Keramik lantai 60×60', `${id2(old, 1)} m²`], ['Plint', '12,0 m']]} hi={{ 1: ch ? '#fef3c7' : s.m ? '#dcfce7' : '#fff' }} /><T x={224} y={120} s={ch ? `Denah sekarang ${id2(now, 1)} m²` : s.m ? 'Volume diperbarui, uraian tetap' : 'Sama dengan denah'} b c={ch ? '#b45309' : GREEN} /></g>; },
    c: [btn('uraian', 'Ubah uraiannya', () => ({ e: true })), btn('update', 'Update RAB', (s) => ({ v: s.w, m: s.w !== s.v || s.m }))],
    t: [tombol('uraian', 'Ubah uraian barisnya', (s) => !!s.e), seret('dinding', [32, 0], 'Seret dinding kamar supaya lebih lebar', (s) => N(s.w) > 5), tombol('update', 'Tekan Update RAB. Volumenya berubah, uraian Anda tetap', (s) => !!s.m && s.w === s.v)],
  },
  'tidak-masuk-rab': {
    s: { q: '' },
    v: (s) => { const I: [string, number, number, string, boolean][] = [['kasur', 62, 62, 'Kasur', false], ['mobil', 160, 62, 'Mobil', false], ['meja', 258, 62, 'Meja beton', true], ['cat', 62, 132, 'Catatan', false], ['tower', 160, 132, 'Tower air', true], ['pintu', 258, 132, 'Pintu P1', true]]; return <g>{I.map(([k, x, y, t, ok]) => { const on = String(s.q).includes(k); return <Hot key={k} id={k} do={(q) => (String(q.q).includes(k) ? {} : { q: `${q.q},${k}` })}><R x={x - 42} y={y - 28} w={84} h={58} rx={6} f={on ? (ok ? '#dcfce7' : '#fee2e2') : '#fff'} c={on ? (ok ? GREEN : RED) : SOFT} /><T x={x} y={y - 2} s={t} b /><T x={x} y={y + 14} s={on ? (ok ? 'masuk RAB' : 'hanya gambar') : 'klik'} c={on ? (ok ? GREEN : RED) : SOFT} size={7.4} /></Hot>; })}</g>; },
    r: () => 'Furnitur hanya gambar, kecuali meja beton, dindingnya, dan tower air.',
    fig: [['Hijau masuk RAB, merah hanya gambar', { q: 'kasur,mobil,meja,cat,tower,pintu' }]],
    t: [klik('kasur', 'Klik Kasur', (s) => String(s.q).includes('kasur')), klik('meja', 'Klik Meja beton', (s) => String(s.q).includes('meja')), klik('mobil', 'Klik Mobil', (s) => String(s.q).includes('mobil')), klik('tower', 'Klik Tower air', (s) => String(s.q).includes('tower'))],
  },
};
void [CON, WALL, DoorP, Tree];
export type { S };
