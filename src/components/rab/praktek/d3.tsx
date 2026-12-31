/** Praktek: Bukaan (pintu, jendela, pagar) dan Fasad. */
import React from 'react';
import { BLUE, Box, btn, Btn, CON, Dim, DoorP, FILL, flip, Grab, GREEN, has, Hot, id2, INK, isi, iso, klik, L, lim, Man, N, num, nyala, pick, pilih, Poly3, R, RED, Room, seret, snap, SOFT, T, text, tog, tombol, W, WinP, YEL, type IsoO, type Prak, type S } from './kit';

const WALL = '#e7e2d6';
const KAYU = '#a9744f';
const GLASS = '#cfe8f7';

/** Dinding tampak depan dengan lantainya. */
const Face = ({ x = 40, y = 30, w = 240, h = 146, f = WALL }: { x?: number; y?: number; w?: number; h?: number; f?: string }) => <g><R x={x} y={y} w={w} h={h} f={f} /><L d={`M10 ${y + h}H310`} w={1.6} /></g>;
const Leaf = ({ x, y, w, h, f = KAYU, c = INK, kusen = INK, knob }: { x: number; y: number; w: number; h: number; f?: string; c?: string; kusen?: string; knob?: 'l' | 'r' }) => <g><R x={x - 4} y={y - 4} w={w + 8} h={h + 4} f={kusen} c={INK} sw={0.7} /><R x={x} y={y} w={w} h={h} f={f} c={c} sw={0.8} />{knob && <circle cx={knob === 'l' ? x + 6 : x + w - 6} cy={y + h * 0.52} r={2.2} fill={YEL} stroke={INK} strokeWidth={0.6} />}</g>;

/** Denah daun pintu dari atas; t = 0 tertutup sampai 1 terbuka. Lubang dari x = 90 sampai 230. */
const DoorTop = ({ k, t }: { k: string; t: number }) => {
  const [a, b, y] = [90, 230, 152];
  const w = b - a;
  const m = (a + b) / 2;
  const ang = (t * Math.PI) / 2;
  const leaf = (x1: number, y1: number, x2: number, y2: number, i: number) => <L key={i} d={`M${x1} ${y1}L${x2} ${y2}`} c={KAYU} w={5} />;
  const arc = (h: number, r: number, s: 1 | -1) => <L d={`M${h + s * r} ${y}A${r} ${r} 0 0 ${s > 0 ? 0 : 1} ${h} ${y - r}`} c={GREEN} w={0.9} dash="3 3" />;
  return (
    <g>
      <R x={20} y={y - 5} w={a - 20} h={10} f={WALL} /><R x={b} y={y - 5} w={300 - b} h={10} f={WALL} />
      {k === 'Swing' && <g>{arc(a, w, 1)}{leaf(a, y, a + w * Math.cos(ang), y - w * Math.sin(ang), 0)}</g>}
      {k === 'Double swing' && <g>{arc(a, w / 2, 1)}{arc(b, w / 2, -1)}{leaf(a, y, a + (w / 2) * Math.cos(ang), y - (w / 2) * Math.sin(ang), 0)}{leaf(b, y, b - (w / 2) * Math.cos(ang), y - (w / 2) * Math.sin(ang), 1)}</g>}
      {k === 'Geser' && <g><L d={`M${a} ${y}H${b}`} c={SOFT} dash="3 2" />{leaf(a, y - 2.6, m + 3, y - 2.6, 0)}{leaf(m - 3 - t * (w / 2 - 6), y + 2.6, b - t * (w / 2 - 6), y + 2.6, 1)}</g>}
      {k === 'Barn door' && <g><L d={`M22 ${y - 11}H${b}`} c={SOFT} w={2} />{leaf(a - t * 66, y - 11, b - t * 66 - (t * 6), y - 11, 0)}</g>}
      {k === 'Double bifold' && [[a, 1], [b, -1]].map(([h, s], i) => { const q = w / 4; const c = Math.cos(ang * 0.93); const n = Math.sin(ang * 0.93); return <g key={i}>{leaf(h, y, h + s * q * c, y - q * n, 0)}{leaf(h + s * q * c, y - q * n, h + s * 2 * q * c, y, 1)}</g>; })}
      {k === 'Single swing atas-bawah' && <g>{leaf(a + 22 - 22 * Math.cos(ang), y + 22 * Math.sin(ang), a + 22 + (w - 22) * Math.cos(ang), y - (w - 22) * Math.sin(ang), 0)}<circle cx={a + 22} cy={y} r={4} fill={RED} /></g>}
      <T x={m} y={y + 26} s={t ? 'terbuka' : 'tertutup'} c="#52525b" />
    </g>
  );
};
const DOORS = ['Swing', 'Geser', 'Barn door', 'Double swing', 'Double bifold', 'Single swing atas-bawah'];

/** Garasi dilihat dari samping: dinding, plafon, dan jalur daunnya. */
const GarSide = ({ k, t }: { k: string; t: number }) => {
  const [x, top, bot] = [90, 60, 164];
  const h = bot - top;
  const n = 5;
  const seg = h / n;
  return (
    <g>
      <R x={84} y={24} w={10} h={top - 24} f={WALL} /><R x={84} y={24} w={210} h={6} f={CON} /><L d="M20 164H300" w={1.6} /><T x={40} y={150} s="Luar" c="#52525b" /><T x={250} y={150} s="Dalam" c="#52525b" />
      {k === 'Sectional ke plafon' && <g><L d={`M${x} ${bot}V${top + 8}Q${x} ${top - 4} ${x + 12} ${top - 4}H290`} c={SOFT} />{Array.from({ length: n }, (_, i) => { const s = i * seg + t * (h - 4); const at = (d: number): [number, number] => (d < h ? [x, bot - d] : [x + d - h, top - 4]); const p = at(s); const q = at(s + seg - 2); return <L key={i} d={`M${p.join(' ')}L${q.join(' ')}`} c={KAYU} w={5} />; })}</g>}
      {k === 'Rolling door' && <g><circle cx={x + 14} cy={top - 12} r={9 + t * 4} fill={KAYU} stroke={INK} /><circle cx={x + 14} cy={top - 12} r={3} fill="#fff" stroke={INK} />{t < 1 && <L d={`M${x} ${top - 10}V${bot - t * h}`} c={KAYU} w={5} dash="7 1.5" />}</g>}
      {k === 'Tilt-up' && (() => { const a = (t * Math.PI) / 2; const px = x + t * 40; const py = bot - h * 0.45 - t * 46; const l = h * 0.5; return <L d={`M${px - l * Math.sin(a)} ${py + l * Math.cos(a)}L${px + l * Math.sin(a)} ${py - l * Math.cos(a)}`} c={KAYU} w={5} />; })()}
      {t > 0 && <Man x={x - 26} y={164} h={62} />}
    </g>
  );
};

const JEND = ['Standar', 'Swing 2 daun', 'Top-hung', 'Double swing', 'Kustom'];
const WinArt = ({ k, x, y, w, h, open }: { k: string; x: number; y: number; w: number; h: number; open?: boolean }) => {
  const P = ({ a, b, u = 0, v = h }: { a: number; b: number; u?: number; v?: number }) => <R x={x + a} y={y + u} w={b - a} h={v - u} f={GLASS} c={INK} sw={1.6} />;
  const tri = (d: string) => <L d={d} c={RED} w={0.9} dash="4 3" />;
  return (
    <g>
      <R x={x - 4} y={y - 4} w={w + 8} h={h + 8} f="#3f3f46" />
      {k === 'Kustom' ? <g><P a={0} b={w * 0.4} /><P a={w * 0.4 + 3} b={w} v={h * 0.35} /><P a={w * 0.4 + 3} b={w} u={h * 0.35 + 3} /></g> : k === 'Swing 2 daun' || k === 'Double swing' ? <g><P a={0} b={w / 2 - 1} /><P a={w / 2 + 1} b={w} /></g> : <P a={0} b={w} />}
      {k === 'Top-hung' && tri(`M${x} ${y + h}L${x + w / 2} ${y}L${x + w} ${y + h}`)}
      {(k === 'Swing 2 daun' || k === 'Double swing') && <g>{tri(`M${x + w / 2} ${y}L${x} ${y + h / 2}L${x + w / 2} ${y + h}`)}{tri(`M${x + w / 2} ${y}L${x + w} ${y + h / 2}L${x + w / 2} ${y + h}`)}</g>}
      {k === 'Kustom' && tri(`M${x + w * 0.4 + 3} ${y + h * 0.35}L${x + w * 0.7} ${y}L${x + w} ${y + h * 0.35}`)}
      {open && <path d={`M${x} ${y}h${w}l10 ${h * 0.8}h-${w}z`} fill={GLASS} fillOpacity={0.7} stroke={INK} />}
    </g>
  );
};

/** Bidang yang bisa dibelah dan diisi: jendela kustom dan Desain panel. */
type Cell = [number, number, number, number, string];
const cells = (s: S) => JSON.parse(s.q) as Cell[];
const split = (s: S, tegak: boolean): S => {
  const q = cells(s);
  const c = q[N(s.sel)];
  if (!c || q.length > 11 || (tegak ? c[2] : c[3]) < 24) return {};
  const [x, y, w, h, k] = c;
  const two: Cell[] = tegak ? [[x, y, w / 2, h, k], [x + w / 2, y, w / 2, h, k]] : [[x, y, w, h / 2, k], [x, y + h / 2, w, h / 2, k]];
  return { q: JSON.stringify([...q.slice(0, N(s.sel)), ...two, ...q.slice(N(s.sel) + 1)]) };
};
const fillCell = (s: S, k: string): S => { const q = cells(s); if (!q[N(s.sel)]) return {}; q[N(s.sel)][4] = k; return { q: JSON.stringify(q) }; };
const Fill = ({ c, on }: { c: Cell; on: boolean }) => {
  const [x, y, w, h, k] = c;
  const col: Record<string, string> = { 'Kaca mati': GLASS, 'Top-hung': GLASS, Swing: GLASS, Bilah: '#fff', 'Plat solid': '#71717a', Kaca: GLASS, Perforasi: '#a1a1aa' };
  return (
    <g>
      <R x={x + 1} y={y + 1} w={w - 2} h={h - 2} f={col[k] ?? '#fff'} c={INK} sw={1.6} />
      {k === 'Bilah' && Array.from({ length: Math.floor((h - 4) / 8) }, (_, i) => <R key={i} x={x + 2} y={y + 4 + i * 8} w={w - 4} h={5} f={KAYU} sw={0.5} />)}
      {k === 'Perforasi' && Array.from({ length: Math.floor((w - 6) / 7) * Math.floor((h - 6) / 7) }, (_, i) => { const n = Math.floor((w - 6) / 7); return <circle key={i} cx={x + 7 + (i % n) * 7} cy={y + 7 + Math.floor(i / n) * 7} r={1.8} fill="#fff" />; })}
      {k === 'Top-hung' && <L d={`M${x + 2} ${y + h - 2}L${x + w / 2} ${y + 2}L${x + w - 2} ${y + h - 2}`} c={RED} dash="4 3" />}
      {k === 'Swing' && <L d={`M${x + w - 2} ${y + 2}L${x + 2} ${y + h / 2}L${x + w - 2} ${y + h - 2}`} c={RED} dash="4 3" />}
      {on && <rect x={x + 2} y={y + 2} width={w - 4} height={h - 4} fill={YEL} fillOpacity={0.35} stroke="#b8860b" strokeWidth={2.4} />}
    </g>
  );
};
const Cells = ({ s }: { s: S }) => <g>{cells(s).map((c, i) => <Hot key={i} id={`q${i}`} do={() => ({ sel: i })}><Fill c={c} on={s.sel === i} /></Hot>)}</g>;

const HANDLE = ({ k, x, y }: { k: string; x: number; y: number }) => (
  <g>
    {k === 'Lever handle' && <g><circle cx={x} cy={y} r={6} fill="#a1a1aa" stroke={INK} /><path d={`M${x} ${y - 2.5}H${x - 26}a2.5 2.5 0 0 0 0 5H${x}z`} fill="#d4d4d8" stroke={INK} /></g>}
    {k === 'Knob handle' && <g><circle cx={x} cy={y} r={9} fill="#d4d4d8" stroke={INK} /><circle cx={x} cy={y} r={4} fill="#a1a1aa" stroke={INK} strokeWidth={0.6} /></g>}
    {k === 'Pull handle' && <g><R x={x - 3} y={y - 34} w={6} h={68} f="#27272a" rx={3} /><circle cx={x} cy={y - 24} r={2} fill="#fff" /><circle cx={x} cy={y + 24} r={2} fill="#fff" /></g>}
    {k === 'Smart door lock' && <g><R x={x - 7} y={y - 26} w={14} h={46} f="#18181b" rx={4} />{Array.from({ length: 9 }, (_, i) => <circle key={i} cx={x - 4 + (i % 3) * 4} cy={y - 18 + Math.floor(i / 3) * 5} r={1.1} fill="#fff" />)}<path d={`M${x} ${y + 8}H${x - 24}`} stroke="#d4d4d8" strokeWidth={5} strokeLinecap="round" /></g>}
  </g>
);

/** Rumah isometri kecil: dinding depan di y = 3. */
const FO: IsoO = { ox: 172, oy: 62, k: 33 };
const Fr = ({ a, b, z, h, c, y = 3, o = FO, op }: { a: number; b: number; z: number; h: number; c: string; y?: number; o?: IsoO; op?: number }) => <Poly3 o={o} p={[[a, y, z], [b, y, z], [b, y, z + h], [a, y, z + h]]} c={c} a={op} />;

const ROSTER: Record<string, (x: number, y: number) => React.ReactNode> = {
  Lipat: (x, y) => <g><path d={`M${x} ${y}h14v14h-14z`} fill="#e7e5e4" stroke="#57534e" strokeWidth={0.6} /><path d={`M${x + 1.5} ${y + 12.5}L${x + 7} ${y + 2}L${x + 12.5} ${y + 12.5}z`} fill="#78716c" /></g>,
  'Kotak polos': (x, y) => <g><path d={`M${x} ${y}h14v14h-14z`} fill="#e7e5e4" stroke="#57534e" strokeWidth={0.6} /><rect x={x + 3} y={y + 3} width={8} height={8} fill="#78716c" /></g>,
  'Lubang bulat': (x, y) => <g><path d={`M${x} ${y}h14v14h-14z`} fill="#e7e5e4" stroke="#57534e" strokeWidth={0.6} /><circle cx={x + 7} cy={y + 7} r={4.6} fill="#78716c" /></g>,
  'Garis miring': (x, y) => <g><path d={`M${x} ${y}h14v14h-14z`} fill="#e7e5e4" stroke="#57534e" strokeWidth={0.6} /><path d={`M${x + 2} ${y + 8}l6 -6M${x + 2} ${y + 12}l10 -10M${x + 6} ${y + 12}l6 -6`} stroke="#78716c" strokeWidth={1.8} /></g>,
};
const archPath = (k: string, w: number, dots: number) => { const [a, b, y] = [160 - w / 2, 160 + w / 2, 90]; return k === 'Setengah lingkaran' ? `M${a} 172V${y}A${w / 2} ${w / 2} 0 0 1 ${b} ${y}V172` : k === 'Lengkung rendah' ? `M${a} 172V${y - 20}Q160 ${y - 56} ${b} ${y - 20}V172` : `M${a} 172V${y - 10}L160 ${dots}L${b} ${y - 10}V172`; };

export const D3: Record<string, Prak> = {
  'bukaan-proyek-lain': {
    s: { o: false, p: '', b: false },
    v: (s) => <g><R x={14} y={10} w={178} h={176} rx={5} /><T x={26} y={28} s="Pintu di proyek ini" a="start" b /><R x={26} y={36} w={154} h={20} f="#f4f4f5" c="none" rx={3} /><T x={34} y={49} s="P1 · 1,00 × 2,50" a="start" />{!!s.p && <g><R x={26} y={60} w={154} h={20} f="#fff1b0" c="none" rx={3} /><T x={34} y={73} s={`P2 · ${s.b ? '1,00' : '0,90'} × 2,20 (salinan)`} a="start" /></g>}<Btn id="buka" x={26} y={90} w={154} t={s.o ? 'Dari proyek lain  ⌃' : 'Dari proyek lain  ⌄'} on={!!s.o} do={(q) => ({ o: !q.o })} />{!!s.o && <g>{['P2 · 0,90 × 2,20', 'PJ1 · 1,60 × 2,40'].map((t, i) => <g key={t}><R x={26} y={114 + i * 26} w={154} h={24} f="#fff" c={SOFT} /><T x={34} y={129 + i * 26} s={t} a="start" />{i === 0 && <Btn id="pakai" x={138} y={117} w={38} t="Pakai" do={() => ({ p: 'P2' })} />}</g>)}</g>}<T x={252} y={40} s="Proyek asal" b /><Leaf x={236} y={60} w={32} h={78} /><T x={252} y={156} s="P2 · 0,90 × 2,20" /></g>,
    c: [btn('ubah', 'Lebarkan P2 di proyek ini', (s) => (s.p ? { b: true } : {}))],
    r: (s) => (s.b ? 'Salinannya 1,00 m. Tipe di proyek asal tetap 0,90 m.' : 'Tipe dari proyek lain tidak tampil sebelum dipakai.'),
    t: [klik('buka', 'Buka dropdown Dari proyek lain', (s) => !!s.o), klik('pakai', 'Tekan Pakai pada P2', (s) => !!s.p), tombol('ubah', 'Lebarkan salinannya. Proyek asal tidak berubah', (s) => !!s.b)],
  },
  'tipe-bukaan': {
    s: { l: 90, t: 220, sel: 0, x1: 0 },
    v: (s) => { const w = N(s.l) * 0.36; const h = N(s.t) * 0.46; return <g><Face x={14} w={292} y={34} h={140} />{[60, 160, 260].map((x, i) => <Hot key={x} id={`u${i}`} do={() => ({ sel: i })}><Leaf x={x - w / 2} y={174 - h} w={w} h={h} f={s.sel === i ? YEL : KAYU} knob="r" /><T x={x} y={188} s="P2" b /></Hot>)}</g>; },
    c: [num('l', 'Lebar tipe P2', 60, 160, 5, 'cm'), num('t', 'Tinggi tipe P2', 190, 260, 5, 'cm')],
    r: (s) => `Lubang = ${N(s.l) + 10} × ${N(s.t) + 5} cm, karena kusen 5 cm di kiri, kanan, dan atas`,
    t: [klik('u1', 'Klik pintu tengah. Kodenya P2, sama dengan yang lain', (s) => s.sel === 1), isi('l', 120, 'Isi lebar 120 cm. Ketiga pintu ikut berubah'), isi('t', 240, 'Isi tinggi 240 cm')],
  },
  'pasang-bukaan': {
    s: { x: 54, y: 96, d: false, f: false, del: false },
    v: (s) => { const on = Math.abs(N(s.y) - 60) < 26 && N(s.x) > 120; const fit = N(s.x) >= 156 && N(s.x) <= 262; const x = N(s.x); return <g><R x={8} y={14} w={92} h={168} rx={5} /><T x={54} y={32} s="Bukaan & Pagar" b size={7.5} /><R x={18} y={74} w={72} h={44} f="#f4f4f5" c={SOFT} dash="3 3" /><T x={54} y={132} s="P2 · 0,90 × 2,20" size={7} /><Room x={130} y={60} w={160} h={104} n="Kamar" />{!s.del && <Grab id="kartu" x={x} y={N(s.y)} at={(a, b) => (Math.abs(b - 60) < 26 && a > 120 ? { x: snap(a, 4), y: 60 } : { x: a, y: b })}>{on ? <g><DoorP x={x - 18} y={60} w={36} flip={!!s.f} /><rect x={x - 21} y={53} width={42} height={14} fill={fit ? GREEN : RED} fillOpacity={0.35} stroke={fit ? GREEN : RED} /></g> : <g transform={`translate(${x} ${N(s.y)})`}><rect x={-30} y={-18} width={60} height={36} fill="transparent" /><DoorP x={-14} y={-8} w={28} /></g>}</Grab>}</g>; },
    c: [btn('balik', 'Balik arah', (s) => (N(s.x) > 120 ? { f: !s.f } : {})), btn('hapus', 'Hapus bukaan ini', (s) => (N(s.x) > 120 ? { del: true } : {}))],
    r: (s) => (s.del ? 'Pintunya dihapus. Tipe P2 tetap ada di daftar.' : N(s.x) > 120 && N(s.y) === 60 ? (N(s.x) >= 156 && N(s.x) <= 262 ? `Muat. Jarak dari sudut ${id2((N(s.x) - 148) / 40)} m` : 'Merah: tidak muat di sana.') : 'Seret kartunya ke dinding.'),
    t: [seret('kartu', [130, -36], 'Seret kartu P2 ke dinding atas ruangan', (s) => N(s.y) === 60 && N(s.x) >= 156), seret('kartu', [44, 0], 'Geser di sepanjang dinding', (s) => N(s.x) >= 210), tombol('balik', 'Tekan Balik arah', (s) => !!s.f), tombol('hapus', 'Hapus. Tipenya tetap ada', (s) => !!s.del)],
  },
  pintu: {
    s: { k: 'Swing', t: 0 },
    v: (s) => <Hot id="daun" do={(q) => ({ t: q.t ? 0 : 1 })}><rect width={320} height={196} fill="transparent" /><DoorTop k={s.k} t={N(s.t)} /></Hot>,
    c: [pick('k', 'Cara buka', DOORS)],
    fig: DOORS.map((k) => [k, { k, t: 0.75 }]),
    t: [klik('daun', 'Klik pintunya untuk membuka', (s) => s.t === 1), pilih('k', 'Double bifold', 'Ganti ke Double bifold (lipat)'), klik('daun', 'Klik untuk menutup dan melihat lipatannya', (s) => s.t === 0), pilih('k', 'Barn door', 'Ganti ke Barn door')],
  },
  garasi: {
    s: { k: 'Sectional ke plafon', t: 0 },
    v: (s) => <Hot id="daun" do={(q) => ({ t: q.t ? 0 : 1 })}><rect width={320} height={196} fill="transparent" /><GarSide k={s.k} t={N(s.t)} /></Hot>,
    c: [pick('k', 'Jenis (dilihat dari samping)', ['Sectional ke plafon', 'Rolling door', 'Tilt-up'])],
    fig: [['Sectional: ruasnya naik ke plafon', { t: 0.55 }], ['Rolling door: digulung di atas', { k: 'Rolling door', t: 0.5 }], ['Tilt-up: satu daun rebah ke atas', { k: 'Tilt-up', t: 0.6 }]],
    t: [klik('daun', 'Klik pintunya untuk membuka', (s) => s.t === 1), pilih('k', 'Rolling door', 'Ganti ke Rolling door'), klik('daun', 'Klik untuk menutupnya', (s) => s.t === 0), pilih('k', 'Tilt-up', 'Ganti ke Tilt-up')],
  },
  jendela: {
    s: { k: 'Standar', a: 215, h: 120 },
    v: (s) => { const z = 0.56; const h = N(s.h) * z; const y = 176 - N(s.a) * z; return <g><Face y={26} h={150} /><Leaf x={60} y={176 - 210 * z} w={42} h={210 * z} knob="r" /><L d={`M44 ${y - 4}H276`} c={RED} dash="4 3" w={0.8} /><WinArt k={s.k} x={150} y={y} w={84} h={h} /><Dim x1={262} y1={y + h + 4} x2={262} y2={176} s={`${N(s.a) - N(s.h) - 10}`} /></g>; },
    c: [pick('k', 'Model', JEND), num('h', 'Tinggi jendela', 40, 180, 10, 'cm'), num('a', 'Ambang atas', 180, 260, 5, 'cm')],
    r: (s) => `Ambang bawah = ${N(s.a)} − ${N(s.h) + 10} = ${N(s.a) - N(s.h) - 10} cm dari lantai`,
    fig: 'k',
    t: [pilih('k', 'Top-hung', 'Pilih Top-hung. Segitiga merah menunjuk ke sisi engselnya'), isi('h', 60, 'Isi tinggi 60 cm. Ambang atasnya tetap sejajar pintu'), isi('a', 240, 'Isi ambang atas 240 cm. Jendelanya naik sendiri')],
  },
  'jendela-kustom': {
    s: { q: '[[70,30,180,136,"Kaca mati"]]', sel: -1 },
    v: (s) => <g><R x={64} y={24} w={192} h={148} f="#3f3f46" /><Cells s={s} /></g>,
    c: [btn('tegak', 'Bagi tegak', (s) => split(s, true)), btn('datar', 'Bagi mendatar', (s) => split(s, false)), btn('top', 'Jadikan Top-hung', (s) => fillCell(s, 'Top-hung')), btn('swing', 'Jadikan Swing', (s) => fillCell(s, 'Swing'))],
    r: (s) => `${cells(s).length} kaca · ${cells(s).filter((c) => c[4] !== 'Kaca mati').length} bisa dibuka`,
    fig: [['Satu kaca mati', {}], ['Kaca atas top-hung', { q: '[[70,30,90,136,"Kaca mati"],[160,30,90,50,"Top-hung"],[160,80,90,86,"Kaca mati"]]' }], ['Tiga daun berbeda', { q: '[[70,30,50,136,"Swing"],[120,30,80,136,"Kaca mati"],[200,30,50,136,"Top-hung"]]' }]],
    t: [klik('q0', 'Klik kacanya', (s) => s.sel === 0), tombol('tegak', 'Tekan Bagi tegak', (s) => cells(s).length === 2), klik('q1', 'Klik kaca kanan', (s) => s.sel === 1), tombol('datar', 'Tekan Bagi mendatar', (s) => cells(s).length === 3), tombol('top', 'Jadikan kaca itu Top-hung', (s) => cells(s).some((c) => c[4] === 'Top-hung'))],
  },
  'grup-jendela': {
    s: { sel: '', g: false, j: 40 },
    v: (s) => { const w = 44; const xs = s.g ? [60, 60 + w + N(s.j) * 0.5, 60 + 2 * (w + N(s.j) * 0.5)] : [60, 140, 206]; return <g><Face />{xs.map((x, i) => <Hot key={i} id={`j${i}`} do={(q, m) => ({ sel: m.Shift ? flip(q.sel, String(i)) : String(i) })}><WinArt k="Standar" x={x} y={66} w={w} h={62} />{has(s.sel, String(i)) && <rect x={x - 7} y={59} width={w + 14} height={76} fill="none" stroke={BLUE} strokeWidth={2} />}</Hot>)}{!!s.g && <Dim x1={60 + w + 2} y1={146} x2={xs[1] - 2} y2={146} s={`${N(s.j)}`} off={16} />}</g>; },
    c: [btn('jadi', 'Jadikan grup', (s) => (String(s.sel).length === 3 ? { g: true } : {})), num('j', 'Jarak dalam grup', -5, 80, 5, 'cm')],
    r: (s) => (!s.g ? `${String(s.sel).length} jendela dipilih` : N(s.j) < 0 ? 'Jarak −5 cm: kusennya menyatu.' : `Jarak ${N(s.j)} cm antar jendela`),
    fig: [['Jarak 40 cm', { g: true }], ['Jarak 0: kusen bersebelahan', { g: true, j: 0 }], ['Jarak −5 cm: kusen menyatu', { g: true, j: -5 }]],
    t: [klik('j0', 'Tahan Shift lalu klik jendela pertama. Ini patokannya', (s) => has(s.sel, '0'), 'Shift'), klik('j1', 'Tahan Shift lalu klik jendela kedua', (s) => has(s.sel, '1'), 'Shift'), klik('j2', 'Tahan Shift lalu klik jendela ketiga', (s) => String(s.sel).length === 3, 'Shift'), tombol('jadi', 'Tekan Jadikan grup', (s) => !!s.g), isi('j', -5, 'Isi jarak −5 cm supaya kusennya menyatu')],
  },
  'pisah-daun': {
    s: { a: 80 },
    v: (s) => { const z = 0.9; const a = N(s.a) * z; const w = 160 * z; const x = 160 - w / 2; return <g><Face y={24} h={150} /><R x={x - 5} y={43} w={w + 10} h={131} f="#3f3f46" /><R x={x} y={48} w={a - 0.6} h={126} f={KAYU} /><R x={x + a + 0.6} y={48} w={w - a - 0.6} h={126} f={KAYU} /><circle cx={x + a - 6} cy={114} r={2.4} fill={YEL} stroke={INK} /><circle cx={x + a + 6} cy={114} r={2.4} fill={YEL} stroke={INK} /><Dim x1={x} y1={38} x2={x + a} y2={38} s={`${N(s.a)}`} /><Dim x1={x + a} y1={38} x2={x + w} y2={38} s={`${160 - N(s.a)}`} /><Grab id="temu" x={x + a} y={80} at={(nx) => ({ a: lim(snap((nx - x) / z, 5), 20, 140) })} /></g>; },
    c: [num('a', 'Lebar daun kiri', 20, 140, 5, 'cm')],
    r: (s) => `Daun kiri ${N(s.a)} cm, daun kanan ${160 - N(s.a)} cm. Jumlahnya tetap 160 cm.`,
    fig: [['Sama lebar', {}], ['Daun kiri kecil 40 cm', { a: 40 }]],
    t: [isi('a', 40, 'Isi lebar daun kiri 40 cm'), seret('temu', [50, 0], 'Seret titik temunya ke kanan', (s) => N(s.a) >= 80)],
  },
  'warna-daun': {
    s: { k: '#2b2b2b', d: '' },
    v: (s) => <g><Face y={20} h={156} /><g transform="translate(120 0)"><R x={-6} y={40} w={92} h={136} f={s.k} /><R x={2} y={48} w={76} h={128} f={s.d || s.k} c="#111" /><L d="M12 60H68V104H12ZM12 114H68V166H12Z" c="#00000055" /><circle cx={70} cy={112} r={2.6} fill="#e4e4e7" stroke={INK} /></g><T x={230} y={60} s="Kusen" a="start" b /><R x={214} y={52} w={11} h={11} f={s.k} /><T x={230} y={82} s={s.d ? 'Daun' : 'Daun (ikut kusen)'} a="start" b /><R x={214} y={74} w={11} h={11} f={s.d || s.k} /></g>,
    c: [pick('k', 'Warna kusen', [['#2b2b2b', 'Hitam'], ['#fafafa', 'Putih'], ['#7a4b2a', 'Cokelat']]), pick('d', 'Warna daun', [['', 'Ikut kusen'], ['#c08552', 'Kayu terang'], ['#3f6b5c', 'Hijau tua']])],
    fig: [['Daun ikut kusen', {}], ['Kusen hitam, daun kayu', { d: '#c08552' }], ['Kusen putih, daun hijau', { k: '#fafafa', d: '#3f6b5c' }]],
    t: [pilih('d', '#c08552', 'Pilih warna daun Kayu terang'), pilih('k', '#fafafa', 'Ganti kusen menjadi Putih. Daunnya tidak berubah'), pilih('d', '', 'Pilih Ikut kusen lagi')],
  },
  gagang: {
    s: { on: false, k: 'Lever handle', h: 105, p: false },
    v: (s) => { const y = 180 - N(s.h) * 0.68; return <g><L d="M10 180H310" w={1.6} />{[50, 170].map((x, i) => { const kk = i === 1 && s.p ? 'Knob handle' : s.k; return <Hot key={x} id={`p${i}`} do={() => (i ? { p: !s.p } : {})}><Leaf x={x} y={36} w={88} h={144} />{!!s.on && <HANDLE k={kk} x={x + 76} y={y} />}</Hot>; })}{!!s.on && <Dim x1={292} y1={y} x2={292} y2={180} s={`${N(s.h)}`} />}{!!s.p && <T x={214} y={26} s="Tidak ikut universal" c={RED} b />}</g>; },
    c: [tog('on', 'Gagang/Handle Pintu universal'), pick('k', 'Jenis', ['Lever handle', 'Knob handle', 'Pull handle', 'Smart door lock']), num('h', 'Tinggi pasang', 40, 180, 5, 'cm')],
    fig: ['Lever handle', 'Knob handle', 'Pull handle', 'Smart door lock'].map((k) => [k, { on: true, k }]),
    t: [nyala('on', 'Nyalakan universalnya. Semua pintu mendapat gagang'), pilih('k', 'Pull handle', 'Pilih Pull handle'), klik('p1', 'Klik pintu kanan untuk memutusnya dari universal', (s) => !!s.p), isi('h', 100, 'Isi tinggi pasang 100 cm')],
  },
  'desain-panel': {
    s: { q: '[[90,24,140,148,"Bilah"]]', sel: -1 },
    v: (s) => <g><R x={84} y={18} w={152} h={160} f="#3f3f46" /><Cells s={s} /></g>,
    c: [btn('tegak', 'Belah tegak', (s) => split(s, true)), btn('datar', 'Belah mendatar', (s) => split(s, false)), btn('kaca', 'Isi Kaca', (s) => fillCell(s, 'Kaca')), btn('plat', 'Isi Plat solid', (s) => fillCell(s, 'Plat solid')), btn('perf', 'Isi Perforasi', (s) => fillCell(s, 'Perforasi'))],
    r: (s) => `${cells(s).length} bagian`,
    fig: [['Bilah penuh', {}], ['Bilah dan kaca', { q: '[[90,24,140,100,"Bilah"],[90,124,140,48,"Kaca"]]' }], ['Plat, perforasi, bilah', { q: '[[90,24,50,148,"Plat solid"],[140,24,90,74,"Perforasi"],[140,98,90,74,"Bilah"]]' }]],
    t: [klik('q0', 'Klik bidangnya', (s) => s.sel === 0), tombol('datar', 'Tekan Belah mendatar', (s) => cells(s).length === 2), tombol('kaca', 'Isi bagian atas dengan Kaca', (s) => cells(s)[0][4] === 'Kaca'), klik('q1', 'Klik bagian bawah', (s) => s.sel === 1), tombol('plat', 'Isi dengan Plat solid', (s) => cells(s)[1]?.[4] === 'Plat solid')],
  },
  'tali-air': {
    s: { p: 'Alur kotak', j: 30, d: 10 },
    v: (s) => { const step = N(s.j) * 0.6; const n = Math.floor(118 / step); const d = N(s.d) * 1.5; const y = 160; const g = (x: number) => (s.p === 'Alur kotak' ? `V${y + d}H${x + 10}V${y}` : s.p === 'Bevel V' ? `L${x + 5} ${y + d}L${x + 10} ${y}` : `L${x + 3} ${y + d}H${x + 7}L${x + 10} ${y}`); return <g><R x={90} y={14} w={140} h={122} f="#71717a" />{Array.from({ length: n }, (_, i) => <g key={i}><L d={`M90 ${14 + (i + 1) * step}H230`} c="#27272a" w={s.p === 'Alur kotak' ? 2.4 : 1.6} />{s.p !== 'Alur kotak' && <L d={`M90 ${15.6 + (i + 1) * step}H230`} c="#d4d4d8" w={1} />}</g>)}<path d={`M70 ${y}${[95, 155, 215].map((x) => `H${x}${g(x)}`).join('')}H250V${y + 26}H70Z`} fill="#a1a1aa" stroke={INK} /><T x={262} y={y + 16} s="potongan" a="start" c="#52525b" size={7} /></g>; },
    c: [pick('p', 'Bentuk alur', ['Alur kotak', 'Bevel V', 'Bevel datar']), num('j', 'Jarak antar alur', 10, 60, 5, 'cm'), num('d', 'Kedalaman', 2, 15, 1, 'mm')],
    fig: 'p',
    t: [pilih('p', 'Bevel V', 'Pilih Bevel V dan lihat potongannya'), isi('j', 20, 'Isi jarak 20 cm'), isi('d', 5, 'Isi kedalaman 5 mm')],
  },
  'rangka-laser': {
    s: { y: 40, h: '4 × 4', l: false },
    v: (s) => { const y = N(s.y); const sw = { '4 × 4': 6, '6 × 4': 8, '10 × 10': 12 }[String(s.h)] ?? 6; return <g><L d="M20 178H300" w={1.6} /><path d={`M80 40Q80 40 80 40L160 ${y}L240 40V174H80Z`} fill={s.l ? '#71717a' : '#f4f4f5'} stroke={INK} strokeWidth={sw} strokeLinejoin="miter" />{!s.l && [100, 120, 140, 160, 180, 200, 220].map((x) => <L key={x} d={`M${x} ${40 + ((y - 40) * (1 - Math.abs(x - 160) / 80)) + 3}V172`} w={2.4} />)}{!!s.l && Array.from({ length: 20 }, (_, i) => { const x = 104 + (i % 5) * 28; const yy = 62 + Math.floor(i / 5) * 30; return <path key={i} d={`M${x} ${yy - 9}q9 9 0 18q-9 -9 0 -18z`} fill="#fff" transform={`rotate(${i % 2 ? 45 : -45} ${x} ${yy})`} />; })}<Grab id="puncak" x={160} y={y} at={(_x, ny) => ({ y: snap(lim(ny, 12, 60), 2) })} /></g>; },
    c: [pick('h', 'Hollow (cm)', ['4 × 4', '6 × 4', '10 × 10']), tog('l', 'Isian Cutting laser')],
    r: (s) => `Hollow ${s.h} cm, tebal 1,6 mm: ${({ '4 × 4': '1,93', '6 × 4': '2,43', '10 × 10': '4,94' } as Record<string, string>)[s.h]} kg per meter`,
    fig: [['Rangka kotak', {}], ['Puncak di tengah', { y: 16 }], ['Cutting laser', { y: 24, l: true }]],
    t: [seret('puncak', [0, -22], 'Seret dots di tengah atas ke atas', (s) => N(s.y) < 28), pilih('h', '6 × 4', 'Pilih hollow 6 × 4. Beratnya ikut berubah'), nyala('l', 'Nyalakan isian Cutting laser')],
  },
  pagar: {
    s: { m: 'Ikut turun', d: 0 },
    v: (s) => { const y = (x: number) => 150 + ((x - 40) / 240) * N(s.d) * 0.7; const b = s.m === 'Atas tetap'; return <g><path d={`M0 ${y(0)}L320 ${y(320)}V196H0Z`} fill="#d6c3a5" />{Array.from({ length: 25 }, (_, i) => { const x = 40 + i * 10; const t = b ? 80 : y(x) - 70; return <L key={i} d={`M${x} ${t}V${y(x) - 4}`} w={2.6} />; })}{[0.06, 0.94].map((q) => <L key={q} d={b ? `M40 ${80 + q * 66}H280` : `M40 ${y(40) - 70 + q * 66}L280 ${y(280) - 70 + q * 66}`} w={3} />)}{[36, 284].map((x) => <R key={x} x={x - 5} y={b ? 72 : y(x) - 78} w={10} h={y(x) - (b ? 72 : y(x) - 78) + 6} f={CON} />)}</g>; },
    c: [pick('m', 'Bagian bawah mengikuti lantai', ['Ikut turun', 'Atas tetap']), num('d', 'Turun tanah sampai ujung', 0, 60, 10, 'cm')],
    r: (s) => (s.m === 'Ikut turun' ? 'Di Area: pagar ikut turun, tingginya tetap 1 m.' : `Di dalam ruangan: atasnya tetap, jadi di ujung tingginya ${id2(1 + N(s.d) / 100)} m.`),
    fig: [['Tanah datar', {}], ['Di Area: ikut turun', { d: 50 }], ['Di dalam ruangan: atasnya tetap', { d: 50, m: 'Atas tetap' }]],
    t: [isi('d', 40, 'Isi turun tanah 40 cm'), pilih('m', 'Atas tetap', 'Bandingkan dengan pagar di dalam ruangan')],
  },
  'tabel-kusen': {
    s: { sel: '', w: 90 },
    v: (s) => <g>{['Kode', 'Lebar', 'Tinggi', 'Jumlah'].map((t, i) => <g key={t}><R x={14 + i * 44} y={20} w={44} h={20} f="#141414" c="#141414" /><T x={36 + i * 44} y={33} s={t} c="#fff" b size={7.5} /></g>)}{[['P1', '100', '250', '1'], ['P2', String(N(s.w)), '220', '3'], ['J1', '120', '120', '4']].map((r, n) => <Hot key={r[0]} id={`b${n}`} do={() => ({ sel: r[0] })}>{r.map((t, i) => <g key={i}><R x={14 + i * 44} y={40 + n * 24} w={44} h={24} f={s.sel === r[0] ? '#fff1b0' : '#fff'} c={SOFT} /><T x={36 + i * 44} y={55 + n * 24} s={t} b={i === 0} /></g>)}</Hot>)}<T x={250} y={32} s={s.sel || 'Klik barisnya'} b />{s.sel === 'J1' ? <WinArt k="Standar" x={224} y={60} w={54} h={54} /> : s.sel ? <Leaf x={250 - (s.sel === 'P1' ? 100 : N(s.w)) * 0.22} y={50} w={(s.sel === 'P1' ? 100 : N(s.w)) * 0.44} h={s.sel === 'P1' ? 118 : 104} knob="r" /> : null}</g>,
    c: [num('w', 'Lebar P2 di tabel', 60, 140, 5, 'cm')],
    r: (s) => `P2: ${N(s.w)} × 220 cm, 3 buah. Denah dan RAB memakai angka ini.`,
    t: [klik('b1', 'Klik baris P2 untuk melihat gambarnya', (s) => s.sel === 'P2'), isi('w', 120, 'Ubah lebarnya menjadi 120 cm. Gambarnya ikut'), klik('b2', 'Klik baris J1', (s) => s.sel === 'J1')],
  },
  topian: {
    s: { on: false, k: 60, b: 15 },
    v: (s) => { const e = N(s.b) / 100; return <g><Box o={FO} x={0} y={2.8} w={4.5} d={0.2} h={2.8} c={WALL} /><Fr a={1.6} b={2.9} z={0.9} h={1.1} c="#3f3f46" /><Fr a={1.66} b={2.84} z={0.96} h={0.98} c={GLASS} />{!!s.on && <Box o={FO} x={1.6 - e} y={3} z={2.1} w={1.3 + 2 * e} d={N(s.k) / 100} h={0.12} c="#d4d4d8" />}</g>; },
    c: [tog('on', 'Topian di atas jendela ini'), num('k', 'Keluar dari dinding', 20, 150, 10, 'cm'), num('b', 'Lebih ke samping', 0, 60, 5, 'cm')],
    r: (s) => (s.on ? `Pelat ${id2(1.3 + (2 * N(s.b)) / 100)} × ${id2(N(s.k) / 100)} m, tebal 8 cm` : 'Belum ada topian.'),
    fig: [['Tanpa topian', {}], ['Topian 60 cm', { on: true }], ['Lebih lebar dan lebih keluar', { on: true, k: 100, b: 40 }]],
    t: [nyala('on', 'Nyalakan topian'), isi('k', 100, 'Isi keluar 100 cm'), isi('b', 40, 'Isi lebih ke samping 40 cm')],
  },
  kantilever: {
    s: { a: true, b: true, c: true, d: true, k: 40 },
    v: (s) => { const k = N(s.k) / 100; const [x1, x2, z1, z2] = [1.2, 3.2, 0.8, 2.3]; const c = '#d4d4d8'; return <g><Box o={FO} x={0} y={2.8} w={4.5} d={0.2} h={2.9} c={WALL} /><Fr a={x1} b={x2} z={z1} h={z2 - z1} c="#3f3f46" /><Fr a={x1 + 0.07} b={x2 - 0.07} z={z1 + 0.07} h={z2 - z1 - 0.14} c={GLASS} />{!!s.b && <Box o={FO} x={x1 - 0.12} y={3} z={z1 - 0.12} w={x2 - x1 + 0.24} d={k} h={0.12} c={c} />}{!!s.c && <Box o={FO} x={x1 - 0.12} y={3} z={z1} w={0.12} d={k} h={z2 - z1} c={c} />}{!!s.d && <Box o={FO} x={x2} y={3} z={z1} w={0.12} d={k} h={z2 - z1} c={c} />}{!!s.a && <Box o={FO} x={x1 - 0.12} y={3} z={z2} w={x2 - x1 + 0.24} d={k} h={0.12} c={c} />}</g>; },
    c: [tog('a', 'Sisi atas'), tog('b', 'Sisi bawah'), tog('c', 'Sisi kiri'), tog('d', 'Sisi kanan'), num('k', 'Keluar', 5, 200, 5, 'cm')],
    r: (s) => `${[s.a, s.b, s.c, s.d].filter(Boolean).length} sisi menyala, keluar ${N(s.k)} cm`,
    fig: [['Bentuk O: empat sisi', {}], ['Bentuk C: kanan dimatikan', { d: false }], ['Hanya atas dan kiri', { b: false, d: false }]],
    t: [nyala('d', 'Matikan sisi kanan. Bentuknya menjadi C', false), nyala('b', 'Matikan juga sisi bawah', false), isi('k', 80, 'Isi keluar 80 cm')],
  },
  'kaca-sudut': {
    s: { on: false, a: 0.6, b: 1 },
    v: (s) => { const z = 60; const a = N(s.a) * z; const b = N(s.b) * z; return <g><rect x={60} y={40} width={150} height={120} fill={FILL} /><W pts={[[210 - (s.on ? a : 0), 40], [60, 40], [60, 160], [210, 160], [210, 40 + (s.on ? b : 0)]]} open w={8} />{s.on ? <g><L d={`M${210 - a} 40H210V${40 + b}`} c={BLUE} w={3} /><rect x={210 - a - 9} y={34} width={12} height={12} fill="#a21caf" /><rect x={204} y={40 + b - 3} width={12} height={12} fill="#a21caf" /><Dim x1={210 - a} y1={26} x2={210} y2={26} s={id2(N(s.a), 1)} /><Dim x1={228} y1={40} x2={228} y2={40 + b} s={id2(N(s.b), 1)} /></g> : <g><L d="M206 40H210V44" w={2} /><rect x={203} y={34} width={13} height={13} fill="#a21caf" /></g>}<T x={135} y={104} s="Ruang tamu" b /></g>; },
    c: [tog('on', 'Kaca sudut di sini'), num('a', 'Sisi pertama', 0.2, 2, 0.1, 'm'), num('b', 'Sisi kedua', 0.2, 1.8, 0.1, 'm')],
    r: (s) => (s.on ? 'Kolom sudut pindah ke kedua tepi kaca.' : 'Kolom ada di sudut.'),
    fig: [['Sudut biasa dengan kolom', {}], ['Kaca sudut: kolom pindah ke tepi', { on: true }], ['Kaca 1,2 × 1,6 m', { on: true, a: 1.2, b: 1.6 }]],
    t: [nyala('on', 'Nyalakan kaca sudut. Perhatikan kolomnya'), isi('a', 1.2, 'Isi sisi pertama 1,2 m'), isi('b', 1.6, 'Isi sisi kedua 1,6 m')],
  },
  roster: {
    s: { m: 'Lipat', w: 1.6, h: 1.2 },
    v: (s) => { const nx = Math.round(N(s.w) / 0.2); const ny = Math.round(N(s.h) / 0.2); const [x, y] = [160 - nx * 7, 96 - ny * 7]; return <g><Face y={18} h={158} />{Array.from({ length: nx * ny }, (_, i) => <React.Fragment key={i}>{ROSTER[s.m](x + (i % nx) * 14, y + Math.floor(i / nx) * 14)}</React.Fragment>)}</g>; },
    c: [pick('m', 'Motif', Object.keys(ROSTER)), num('w', 'Lebar', 0.4, 3, 0.2, 'm'), num('h', 'Tinggi', 0.4, 2, 0.2, 'm')],
    r: (s) => { const n = Math.round(N(s.w) / 0.2) * Math.round(N(s.h) / 0.2); return `${Math.round(N(s.w) / 0.2)} × ${Math.round(N(s.h) / 0.2)} = ${n} keping, dengan cadangan 5% menjadi ${Math.ceil(n * 1.05)}`; },
    fig: 'm',
    t: [pilih('m', 'Lubang bulat', 'Pilih motif Lubang bulat'), isi('w', 2.4, 'Isi lebar 2,4 m. Jumlah kepingnya bertambah'), isi('h', 1.6, 'Isi tinggi 1,6 m')],
  },
  arch: {
    s: { k: 'Setengah lingkaran', w: 1.5, l: 10, d: 34 },
    v: (s) => { const w = N(s.w) * 48; const p = archPath(s.k, w, N(s.d)); return <g><Face y={16} h={156} /><path d={`${p}Z`} fill="#b8a48a" /><L d={p} c="#fff" w={N(s.l) * 0.6 + 2} /><L d={p} c={INK} w={1} />{s.k === 'Bentuk bebas' && <Grab id="puncak" x={160} y={N(s.d)} at={(_x, y) => ({ d: snap(lim(y, 24, 78), 2) })} />}</g>; },
    c: [pick('k', 'Bentuk', ['Setengah lingkaran', 'Lengkung rendah', 'Bentuk bebas']), num('w', 'Lebar', 0.3, 2.4, 0.1, 'm'), num('l', 'Lebar list', 3, 40, 1, 'cm')],
    fig: 'k',
    t: [pilih('k', 'Lengkung rendah', 'Pilih Lengkung rendah'), isi('w', 2, 'Isi lebar 2 m'), pilih('k', 'Bentuk bebas', 'Pilih Bentuk bebas'), seret('puncak', [0, 30], 'Seret dots di puncaknya ke bawah', (s) => N(s.d) > 50)],
  },
  lisplang: {
    s: { on: false, h: 30, k: 0 },
    v: (s) => { const k = N(s.k) * 0.8; const h = N(s.h) * 1.1; return <g><R x={40} y={70} w={150} h={14} f={CON} /><R x={172} y={84} w={18} h={28} f={CON} /><R x={176} y={112} w={12} h={70} f={WALL} /><L d="M20 182H300" w={1.6} /><T x={104} y={62} s="Dak" b /><Hot id="tepi" do={() => ({ on: true })}><rect x={180} y={58} width={24} height={36} fill={s.on ? 'transparent' : YEL} fillOpacity={0.5} /></Hot>{!!s.on && <g>{k > 0 && <R x={190} y={70} w={k} h={14} f="#dfe3e8" c={RED} />}<R x={190 + k} y={70} w={9} h={h} f="#dfe3e8" c={RED} sw={1.6} /><Dim x1={214 + k} y1={70} x2={214 + k} y2={70 + h} s={`${N(s.h)}`} />{k > 0 && <Dim x1={190} y1={58} x2={190 + k} y2={58} s={`${N(s.k)}`} />}</g>}</g>; },
    c: [num('h', 'Tinggi', 10, 90, 5, 'cm'), num('k', 'Keluar', 0, 90, 5, 'cm')],
    r: (s) => (!s.on ? 'Potongan tepi dak, dilihat dari samping.' : N(s.k) ? 'Pelat penyambungnya ikut dihitung.' : 'Lisplang menempel di tepi dak.'),
    fig: [['Menempel di tepi dak', { on: true }], ['Maju 40 cm dengan pelat', { on: true, k: 40 }], ['Tinggi 60 cm', { on: true, h: 60 }]],
    t: [klik('tepi', 'Klik tepi dak yang berwarna kuning', (s) => !!s.on), isi('h', 50, 'Isi tinggi 50 cm'), isi('k', 40, 'Isi keluar 40 cm')],
  },
  tampak: {
    s: { v: 'Tampak Depan', x: 190, y: 96 },
    v: (s) => <g><L d="M10 172H310" w={1.6} />{s.v === 'Tampak Depan' && <g><path d="M46 64L160 20L274 64Z" fill="#b45309" stroke={INK} /><R x={60} y={64} w={200} h={108} f={WALL} /><Leaf x={86} y={98} w={38} h={74} knob="r" /><Grab id="jendela" x={N(s.x)} y={N(s.y)} at={(x, y) => ({ x: snap(lim(x, 164, 226), 2), y: snap(lim(y, 88, 144), 2) })}><WinArt k="Swing 2 daun" x={N(s.x) - 24} y={N(s.y) - 16} w={48} h={34} /></Grab><Dim x1={286} y1={N(s.y) + 22} x2={286} y2={172} s={id2((150 - N(s.y)) / 36)} /></g>}{s.v === 'Tampak Samping Kanan' && <g><path d="M60 64H260L240 26H80Z" fill="#c2612a" stroke={INK} /><R x={70} y={64} w={180} h={108} f={WALL} /><WinArt k="Standar" x={100} y={86} w={34} h={34} /><WinArt k="Top-hung" x={190} y={84} w={30} h={18} /></g>}{s.v === 'Potongan' && <g><path d="M46 64L160 20L274 64Z" fill="#fff" stroke={INK} strokeWidth={3} /><R x={60} y={64} w={200} h={108} f="#fff" /><R x={60} y={64} w={8} h={108} f={CON} /><R x={252} y={64} w={8} h={108} f={CON} /><R x={156} y={64} w={7} h={108} f={CON} /><R x={60} y={64} w={200} h={7} f={CON} /><T x={112} y={124} s="Kamar" b /><T x={208} y={124} s="R. Keluarga" b /></g>}</g>,
    c: [pick('v', 'Arah pandang', ['Tampak Depan', 'Tampak Samping Kanan', 'Potongan'])],
    fig: 'v',
    t: [seret('jendela', [24, -8], 'Geser jendelanya langsung di Tampak Depan', (s) => N(s.x) > 200), pilih('v', 'Tampak Samping Kanan', 'Ganti ke Tampak Samping Kanan'), pilih('v', 'Potongan', 'Ganti ke Potongan')],
  },
};
void [WinP, text, iso, Btn];
