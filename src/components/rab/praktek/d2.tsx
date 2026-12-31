/** Praktek: Lantai & tanah, Dinding. */
import React from 'react';
import { area, BLUE, Box, BROWN, btn, Btn, CON, Dim, DoorP, FILL, flip, Grab, GREEN, has, Hot, id2, INK, isi, iso, jsonPts, klik, L, lim, Man, N, num, nyala, pick, pilih, Poly3, R, RED, Room, seret, snap, SOFT, T, tekan, tog, tombol, Tree, W, YEL, type IsoO, type Prak, type S } from './kit';

const SOIL = '#d6c3a5';
const WALL = '#e7e2d6';
const say = (v: number) => (v === 0 ? '±0,00' : `${v > 0 ? '+' : '−'}${id2(Math.abs(v) / 100)}`);

/** Enam status sisi dinding, berurutan seperti Shift + klik di editor. */
const SIDES = ['Luar', 'Dempet Ruang', 'Dempet Tetangga', 'Sisi Terbuka', 'Dinding Parapet', 'Tanpa Dinding'];
const SIDE_SAY = ['Dinding luar. Kedua mukanya dikerjakan.', 'Dipakai bersama ruangan sebelah. Bata dihitung sekali.', 'Menempel rumah tetangga. Muka luarnya tidak dikerjakan.', 'Tanpa dinding, bisa diberi railing atau kaca.', 'Tembok pendek dari bata atau beton.', 'Menyatu dengan ruangan sebelah.'];
const SideIso = ({ j }: { j: number }) => {
  const o: IsoO = { ox: 214, oy: 74, k: 15.5 };
  const back = ['#cfe3c4', '#f6ead0', '#d4d4d8', '#cfe3c4', '#cfe3c4', '#f3ead0'][j];
  return (
    <g>
      <Poly3 o={o} p={[[0, -2.4, 0], [4, -2.4, 0], [4, 0, 0], [0, 0, 0]]} c={back} />
      {j === 2 && <Box o={o} x={0} y={-2.4} w={4} d={2.2} h={2.4} c="#b8bcc4" />}
      {j === 0 && [0.7, 2, 3.3].map((x) => { const [a, b] = iso(o, x, -1.5, 0); return <Tree key={x} x={a} y={b} h={24} />; })}
      {j === 1 && <Box o={o} x={0} y={-2.4} w={4} d={0.15} h={1.5} c={WALL} />}
      <Poly3 o={o} p={[[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]]} c="#f3ead0" />
      {j <= 2 && <Box o={o} x={0} y={-0.1} w={4} d={0.2} h={2} c={YEL} />}
      {j === 4 && <Box o={o} x={0} y={-0.1} w={4} d={0.2} h={0.8} c={YEL} />}
      {j === 3 && <g>{[0, 1, 2, 3, 3.95].map((x) => <Poly3 key={x} o={o} p={[[x, 0, 0], [x + 0.06, 0, 0], [x + 0.06, 0, 0.9], [x, 0, 0.9]]} c="#b8860b" />)}{[0.45, 0.9].map((z) => <Poly3 key={z} o={o} p={[[0, 0, z], [4, 0, z], [4, 0, z + 0.07], [0, 0, z + 0.07]]} c="#b8860b" />)}</g>}
      {j === 5 && <L d={`M${iso(o, 0, 0, 0).join(' ')}L${iso(o, 4, 0, 0).join(' ')}`} c="#b8860b" w={2} dash="4 3" />}
    </g>
  );
};
const SidePlan = ({ j }: { j: number }) => {
  const [x, y, w] = [28, 84, 96];
  return (
    <g>
      <rect x={x} y={y} width={w} height={74} fill={FILL} />
      {(j === 1 || j === 5) && <rect x={x} y={y - 52} width={w} height={52} fill={FILL} />}
      {(j === 1 || j === 5) && <W pts={[[x, y], [x, y - 52], [x + w, y - 52], [x + w, y]]} open />}
      {j === 2 && <g><R x={x} y={y - 48} w={w} h={42} f="#d4d4d8" c={SOFT} /><T x={x + w / 2} y={y - 24} s="Tetangga" c="#52525b" /></g>}
      {j === 0 && <T x={x + w / 2} y={y - 20} s="Halaman" c="#52525b" />}
      <W pts={[[x, y], [x, y + 74], [x + w, y + 74], [x + w, y]]} open />
      <T x={x + w / 2} y={y + 42} s="Kamar" b />
      {(j === 1 || j === 5) && <T x={x + w / 2} y={y - 24} s="Ruang sebelah" />}
      <Hot id="sisi" do={(s, m) => (m.Shift ? { j: (N(s.j) + 1) % 6 } : {})}>
        <rect x={x - 3} y={y - 9} width={w + 6} height={18} fill="transparent" />
        {j <= 2 && <R x={x - 3} y={y - 3} w={w + 6} h={6} f={YEL} />}
        {j === 2 && <L d={`M${x - 3} ${y - 3.5}H${x + w + 3}`} w={2.6} />}
        {j === 4 && <R x={x - 3} y={y - 3} w={w + 6} h={6} f={YEL} dash="3 2" />}
        {j === 3 && <L d={`M${x} ${y - 1.5}H${x + w}M${x} ${y + 1.5}H${x + w}`} c="#b8860b" />}
        {j === 5 && <L d={`M${x} ${y}H${x + w}`} c="#b8860b" dash="4 3" />}
      </Hot>
    </g>
  );
};

/** Pasangan dinding: susunan keping dan tebalnya. */
const BLOCK: Record<string, { l: number; t: number; h: number; c: string; n: number }> = { Hebel: { l: 60, t: 10, h: 20, c: '#e5e7eb', n: 8.75 }, 'Bata merah': { l: 22, t: 11, h: 5, c: '#c2553a', n: 70 }, Batako: { l: 40, t: 10, h: 20, c: '#a8a29e', n: 12.5 } };
const Bricks = ({ b, one }: { b: string; one?: boolean }) => {
  const k = BLOCK[b];
  const o: IsoO = { ox: 92, oy: 88, k: 1.12 };
  const len = b === 'Bata merah' ? 110 : 120;
  const rows = Math.round(60 / k.h);
  const out: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    const gap = 1;
    for (const y of one ? [0, k.t] : [0]) {
      if (one && r % 2) { if (y) continue; for (let x = 0; x < len; x += k.t) out.push(<Box key={`${r}-${x}`} o={o} x={x} y={0} z={r * k.h} w={k.t - gap} d={k.t * 2 - 0.5} h={k.h - 0.7} c={k.c} />); continue; }
      const off = r % 2 && !one ? -k.l / 2 : 0;
      for (let x = off; x < len; x += k.l) { const a = Math.max(0, x); const e = Math.min(len, x + k.l); if (e > a) out.push(<Box key={`${r}-${y}-${x}`} o={o} x={a} y={y} z={r * k.h} w={e - a - gap} d={k.t - 0.5} h={k.h - 0.7} c={k.c} />); }
    }
  }
  const t = one ? 22 : k.t;
  const p = iso(o, 0, t, 0); const q = iso(o, 0, 0, 0);
  return <g>{out}<L d={`M${p[0]} ${p[1] + 5}L${p[0] - 8} ${p[1] + 9}`} c={RED} /><L d={`M${q[0]} ${q[1] + 5}L${q[0] - 8} ${q[1] + 9}`} c={RED} dash="2 2" /><T x={(p[0] + q[0]) / 2 - 12} y={p[1] + 20} s={`tebal ${t} cm`} c={RED} b /></g>;
};

const NEXT4: Record<string, string> = { Luar: 'Dempet ruang', 'Dempet ruang': 'Dempet tetangga', 'Dempet tetangga': 'Tanpa dinding', 'Tanpa dinding': 'Luar' };

export const D2: Record<string, Prak> = {
  'kelola-lantai': {
    s: { l: '["Lantai 1","Rooftop"]', p: 0 },
    v: (s) => { const l = JSON.parse(s.l) as string[]; return <g><L d="M20 176H300" w={1.6} />{l.map((n, i) => { const y = 176 - (i + 1) * 30; const top = i === l.length - 1; return <Hot key={n} id={`l${i}`} do={() => ({ p: i })}><R x={90} y={y} w={140} h={30} f={s.p === i ? YEL : top ? '#eef2f7' : FILL} /><rect x={86} y={y - 3} width={148} height={5} fill={INK} /><T x={160} y={y + 19} s={n} b /></Hot>; })}</g>; },
    c: [btn('tambah', 'Tambah lantai', (s) => { const l = JSON.parse(s.l) as string[]; return l.length > 4 ? {} : { l: JSON.stringify([...l.slice(0, -1), `Lantai ${l.length}`, 'Rooftop']) }; }), btn('hapus', 'Hapus lantai yang dipilih', (s) => { const l = JSON.parse(s.l) as string[]; return N(s.p) === l.length - 1 || l.length < 3 ? {} : { l: JSON.stringify([...l.filter((_, i) => i !== s.p && i < l.length - 1).map((_, i) => `Lantai ${i + 1}`), 'Rooftop']), p: 0 }; })],
    r: (s) => `${(JSON.parse(s.l) as string[]).length - 1} lantai. Rooftop selalu paling atas.`,
    t: [tombol('tambah', 'Tambah lantai. Letaknya di bawah Rooftop', (s) => String(s.l).includes('Lantai 2')), klik('l1', 'Klik Lantai 2', (s) => s.p === 1), tombol('hapus', 'Hapus lantai itu', (s) => !String(s.l).includes('Lantai 2'))],
  },
  elevasi: {
    s: { sel: '', a: 0, b: 0 },
    v: (s) => { const G = ({ k, x, n }: { k: 'a' | 'b'; x: number; n: string }) => { const f = 132 - N(s[k]) * 0.6; const on = has(s.sel, k); return <Hot id={k} do={(q, m) => ({ sel: m.Shift ? flip(q.sel, k) : k })}><R x={x} y={44} w={100} h={f - 44} f={on ? '#fff1b0' : FILL} c="none" /><R x={x - 5} y={44} w={6} h={f - 36} f={WALL} /><R x={x + 99} y={44} w={6} h={f - 36} f={WALL} /><R x={x} y={f} w={100} h={8} f={CON} /><T x={x + 50} y={84} s={n} b /><T x={x + 50} y={100} s={say(N(s[k]))} c={RED} b /></Hot>; }; return <g><rect x={0} y={150} width={320} height={46} fill={SOIL} /><R x={50} y={36} w={220} h={8} f={CON} /><G k="a" x={58} n="Kamar" /><G k="b" x={164} n="Kamar mandi" /><L d="M14 132H306" c={RED} dash="4 3" w={0.8} /></g>; },
    c: [btn('turun', 'Turunkan 10 cm', (s) => ({ a: has(s.sel, 'a') ? lim(N(s.a) - 10, -40, 40) : s.a, b: has(s.sel, 'b') ? lim(N(s.b) - 10, -40, 40) : s.b })), btn('naik', 'Naikkan 10 cm', (s) => ({ a: has(s.sel, 'a') ? lim(N(s.a) + 10, -40, 40) : s.a, b: has(s.sel, 'b') ? lim(N(s.b) + 10, -40, 40) : s.b }))],
    r: (s) => `Kamar ${say(N(s.a))} · Kamar mandi ${say(N(s.b))}`,
    fig: [['Kamar mandi turun 10 cm', { b: -10 }], ['Dua ruangan turun 30 cm', { a: -30, b: -30 }]],
    t: [klik('b', 'Klik kamar mandi', (s) => has(s.sel, 'b')), tombol('turun', 'Turunkan 10 cm. Dindingnya ikut memanjang ke bawah', (s) => N(s.b) === -10), klik('a', 'Tahan Shift lalu klik kamar, supaya keduanya terpilih', (s) => String(s.sel).length === 2, 'Shift'), tombol('naik', 'Naikkan keduanya 10 cm', (s) => N(s.a) === 10)],
  },
  landai: {
    s: { on: false, d: 20, x: 110 },
    v: (s) => { const x = N(s.x); const y = s.on ? 100 + N(s.d) * 0.9 : 100; return <g><path d={`M0 108H${s.on ? x : 280}L280 ${y + 8}H320V196H0Z`} fill={SOIL} /><path d={`M40 100H${s.on ? x : 280}L280 ${y}V${y + 9}L${s.on ? x : 280} 109H40Z`} fill={CON} stroke={INK} /><R x={34} y={34} w={8} h={74} f={WALL} /><T x={74} y={92} s="Garasi" b /><Man x={56} y={100} />{!!s.on && <g><Dim x1={292} y1={100} x2={292} y2={y} s="" /><T x={312} y={(100 + y) / 2 + 3} s={`${N(s.d)}`} a="end" c={RED} b /><Grab id="jangkar" x={x} y={100} at={(nx) => ({ x: snap(lim(nx, 60, 240), 5) })} /></g>}</g>; },
    c: [tog('on', 'Lantai miring'), num('d', 'Turun di ujung', 0, 60, 5, 'cm')],
    r: (s) => (!s.on ? 'Lantai datar.' : `Kemiringan ${id2((N(s.d) / ((280 - N(s.x)) * 2)) * 100, 1)}% sepanjang ${id2((280 - N(s.x)) / 50)} m`),
    fig: [['Lantai datar', {}], ['Miring dari tengah', { on: true, d: 40, x: 160 }], ['Miring sejak dalam', { on: true, d: 40, x: 70 }]],
    t: [nyala('on', 'Nyalakan lantai miring'), isi('d', 40, 'Isi turun 40 cm'), seret('jangkar', [50, 0], 'Seret jangkarnya. Kemiringan mulai dari sana', (s) => N(s.x) >= 150)],
  },
  penahan: {
    s: { j: 'Tidak ada' },
    v: (s) => <g><path d="M0 66H150V138H320V196H0Z" fill={SOIL} /><R x={150} y={132} w={170} h={7} f={CON} /><R x={156} y={24} w={8} h={108} f={WALL} /><T x={240} y={120} s="Ruangan lebih rendah" b /><T x={70} y={58} s="Tanah tinggi" b />{s.j === 'Tidak ada' && <path d="M150 66L178 132H150Z" fill={SOIL} stroke={BROWN} strokeDasharray="3 2" />}{s.j === 'Sloof tambahan' && <R x={138} y={66} w={14} h={30} f={CON} c={RED} sw={1.6} />}{s.j === 'Pondasi beton' && <path d="M140 62H152V150H176V160H112V150H140Z" fill={CON} stroke={RED} strokeWidth={1.6} />}{s.j === 'Batu kali' && <g><path d="M134 62H152V164H104Z" fill="#a8a29e" stroke={RED} strokeWidth={1.6} />{[[140, 78, 6], [132, 96, 7], [144, 104, 6], [126, 120, 8], [142, 126, 7], [118, 146, 8], [136, 148, 8]].map(([x, y, r]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx={r} ry={r * 0.7} fill="#d6d3d1" stroke="#57534e" strokeWidth={0.7} />)}</g>}</g>,
    c: [pick('j', 'Penahan tanah di sisi ini', ['Tidak ada', 'Sloof tambahan', 'Pondasi beton', 'Batu kali'])],
    fig: 'j',
    t: [pilih('j', 'Sloof tambahan', 'Pilih Sloof tambahan, untuk beda tinggi kecil'), pilih('j', 'Pondasi beton', 'Bandingkan dengan Pondasi beton'), pilih('j', 'Batu kali', 'Bandingkan dengan Batu kali')],
  },
  'tanah-jalan': {
    s: { k: 0, w: 4, e: 0 },
    v: (s) => { const y = (x: number) => 110 + ((x - 110) * N(s.k)) / 100; const j = 210; const w = N(s.w) * 18; const e = y(j) - N(s.e) * 0.5; return <g><path d={`M0 ${y(0)}L${j} ${y(j)}V196H0Z`} fill={SOIL} /><path d={`M${j} ${e}H${j + w}V${e + 7}H${j}Z`} fill="#52525b" /><rect x={j} y={e + 7} width={w} height={196} fill={SOIL} /><T x={j + w / 2} y={e - 6} s="Jalan" b /><path d="M54 62L110 34L166 62Z" fill="#b45309" stroke={INK} /><R x={62} y={62} w={96} h={48} f={FILL} /><R x={62} y={108} w={96} h={Math.max(6, y(158) - 104)} f={CON} /><T x={110} y={90} s="Rumah" b /></g>; },
    c: [num('k', 'Kemiringan tanah', 0, 30, 1, '%'), num('w', 'Lebar jalan', 2, 6, 0.5, 'm'), num('e', 'Elevasi jalan', -60, 40, 10, 'cm')],
    r: (s) => `Di tepi jalan, 5 m dari pusat bangunan, tanah turun ${id2((N(s.k) / 100) * 5)} m`,
    fig: [['Tanah datar', {}], ['Tanah turun 12% ke jalan', { k: 12 }], ['Jalan lebih tinggi 30 cm', { e: 30 }]],
    t: [isi('k', 10, 'Isi kemiringan tanah 10%'), isi('w', 5, 'Isi lebar jalan 5 m'), isi('e', -20, 'Isi elevasi jalan −20 cm')],
  },
  tanah: {
    s: { p: '[[50,24],[250,24],[250,172],[50,172]]', x: 100, top: false },
    v: (s) => { const p = jsonPts(s.p); const land = <path d={`M${p.map((q) => q.join(' ')).join('L')}Z`} fill="#dcecd2" fillOpacity={s.top ? 0.75 : 1} stroke={GREEN} strokeWidth={2} strokeDasharray="7 3" />; return <g>{!s.top && land}<Grab id="rumah" x={N(s.x)} y={60} at={(x) => ({ x: Math.abs(x - 50) < 12 ? 50 : snap(lim(x, 0, 170), 2) })}><Room x={N(s.x)} y={60} w={110} h={76} n="Bangunan" /></Grab>{!!s.top && land}{N(s.x) === 50 && <L d="M50 50V146" c={RED} w={2.4} />}<Grab id="sudut" x={p[1][0]} y={p[1][1]} at={(x, y, q) => { const a = jsonPts(q.p); a[1] = [snap(lim(x, 180, 310), 2), snap(lim(y, 8, 80), 2)]; return { p: JSON.stringify(a) }; }} /></g>; },
    c: [btn('atas', 'Bring to Top', () => ({ top: true })), btn('bawah', 'Bring Backward', () => ({ top: false }))],
    r: (s) => `Luas tanah ${id2(area(jsonPts(s.p)) / 400, 1)} m²${N(s.x) === 50 ? ' · bangunan menempel di batas' : ''}`,
    t: [seret('sudut', [40, 0], 'Seret sudut kanan atas tanah ke kanan', (s) => jsonPts(s.p)[1][0] > 270), seret('rumah', [-46, 0], 'Seret bangunan ke batas kiri. Dekat 25 cm, ia menempel', (s) => N(s.x) === 50), tombol('atas', 'Tekan Bring to Top', (s) => !!s.top)],
  },
  'dinding-tanah': {
    s: { a: 'Luar', b: 'Luar', c: 'Luar', k: true },
    v: (s) => { const P: Record<string, [number, number, number, number]> = { a: [50, 24, 270, 24], b: [270, 24, 270, 172], c: [50, 24, 50, 172] }; return <g><rect x={50} y={24} width={220} height={148} fill="#eaf3e3" /><L d="M50 172H270" c={GREEN} dash="6 3" /><Room x={56} y={66} w={90} h={70} n="Rumah" />{Object.entries(P).map(([k, [x1, y1, x2, y2]]) => { const v = String(s[k]); const h = y1 === y2; return <Hot key={k} id={k} do={(q, m) => (m.Shift ? { [k]: NEXT4[q[k]] } : {})}><path d={`M${x1} ${y1}L${x2} ${y2}`} stroke="transparent" strokeWidth={18} />{v === 'Tanpa dinding' ? <L d={`M${x1} ${y1}L${x2} ${y2}`} c={GREEN} dash="6 3" /> : <W pts={[[x1, y1], [x2, y2]]} w={7} open c={v === 'Dempet ruang' ? BLUE : INK} />}{v === 'Dempet tetangga' && <L d={h ? `M${x1} ${y1 - 4}H${x2}` : `M${x1 + (x1 > 100 ? 4 : -4)} ${y1}V${y2}`} w={3} />}{!!s.k && v !== 'Tanpa dinding' && [0, 0.33, 0.67, 1].map((t) => <rect key={t} x={x1 + (x2 - x1) * t - 5} y={y1 + (y2 - y1) * t - 5} width={10} height={10} fill="#a21caf" />)}</Hot>; })}<T x={160} y={14} s={s.a} b /><T x={312} y={100} s={s.b} a="end" b size={7} /><T x={4} y={56} s={s.c} a="start" b size={6.5} /></g>; },
    c: [tog('k', 'Kolom dinding tanah')],
    r: (s) => `Batas belakang: ${s.a}`,
    fig: [['Semua sisi Luar', {}], ['Belakang Dempet tetangga: garis luar tebal', { a: 'Dempet tetangga' }], ['Kiri Dempet ruang, kanan Tanpa dinding', { b: 'Tanpa dinding', c: 'Dempet ruang' }]],
    t: [klik('a', 'Tahan Shift lalu klik batas belakang: menjadi Dempet ruang', (s) => s.a === 'Dempet ruang', 'Shift'), klik('a', 'Sekali lagi: menjadi Dempet tetangga', (s) => s.a === 'Dempet tetangga', 'Shift'), nyala('k', 'Matikan kolomnya', false)],
  },
  'arah-fasad': {
    s: { m: 'Putar kompas', a: 0 },
    v: (s) => { const d = s.m === 'Putar denah'; return <g><g transform={`rotate(${d ? N(s.a) : 0} 130 98)`}><Room x={80} y={56} w={100} h={84} n="Denah" /><DoorP x={120} y={140} w={20} /><T x={130} y={168} s="Fasad" c={RED} b /></g><g transform={`translate(262 70) rotate(${d ? 0 : -N(s.a)})`}><circle r={30} fill="#fff" stroke={INK} /><path d="M0 -26L7 0H-7Z" fill={RED} /><path d="M0 26L7 0H-7Z" fill={SOFT} /><T x={0} y={-33} s="U" b /></g></g>; },
    c: [pick('m', 'Cara mengubah', ['Putar kompas', 'Putar denah']), num('a', 'Sudut', 0, 360, 15, '°')],
    r: (s) => { const n = ['Selatan', 'Barat Daya', 'Barat', 'Barat Laut', 'Utara', 'Timur Laut', 'Timur', 'Tenggara']; return `Fasad menghadap ${n[Math.round(N(s.a) / 45) % 8]}`; },
    fig: [['Fasad menghadap Selatan', {}], ['Putar kompas 90°: denah tetap', { a: 90 }], ['Putar denah 90°: gambar ikut', { a: 90, m: 'Putar denah' }]],
    t: [isi('a', 90, 'Isi 90°. Hanya kompasnya yang berputar'), pilih('m', 'Putar denah', 'Pilih Putar denah. Sekarang gambarnya yang berputar')],
  },
  'jenis-dinding': {
    s: { j: 0 },
    v: (s) => <g><SidePlan j={N(s.j)} /><SideIso j={N(s.j)} /><T x={76} y={180} s="Denah" c="#52525b" /><T x={232} y={180} s="Bentuknya (dinding dipotong rendah)" c="#52525b" /></g>,
    c: [pick('j', 'Status dinding ini', SIDES.map((n, i) => [i, n]))],
    r: (s) => `${SIDES[N(s.j)]}: ${SIDE_SAY[N(s.j)]}`,
    fig: 'j',
    t: [klik('sisi', 'Tahan Shift lalu klik dinding kuning di denah: menjadi Dempet Ruang', (s) => s.j === 1, 'Shift'), klik('sisi', 'Sekali lagi: menjadi Dempet Tetangga', (s) => s.j === 2, 'Shift'), klik('sisi', 'Sekali lagi: menjadi Sisi Terbuka', (s) => s.j === 3, 'Shift'), pilih('j', 5, 'Pilih langsung Tanpa Dinding dari daftar, seperti di Edit Ruangan')],
  },
  'dinding-bersama': {
    s: { x: 190 },
    v: (s) => { const j = N(s.x) === 130; return <g><Room x={30} y={50} w={100} h={90} n="Kamar 1" /><Grab id="b" x={N(s.x)} y={50} at={(x) => ({ x: Math.abs(x - 130) < 14 ? 130 : snap(lim(x, 130, 210), 2) })}><Room x={N(s.x)} y={50} w={100} h={90} n="Kamar 2" /></Grab>{j && <g><R x={127} y={47} w={6} h={96} f={YEL} /><T x={130} y={38} s="Dempet Ruang" b c={RED} /></g>}</g>; },
    r: (s) => (N(s.x) === 130 ? 'Dinding tengah: bata 9 m² dibagi 4,5 + 4,5. Plester tetap 9 m² di tiap muka.' : 'Dua dinding terpisah: bata 9 m² + 9 m².'),
    fig: [['Terpisah: dua dinding', {}], ['Menempel: satu dinding dipakai berdua', { x: 130 }]],
    t: [seret('b', [-56, 0], 'Seret Kamar 2 sampai menempel ke Kamar 1', (s) => N(s.x) === 130), seret('b', [50, 0], 'Jauhkan lagi. Dindingnya kembali dua', (s) => N(s.x) > 150)],
  },
  'dinding-tambahan': {
    s: { g: false, n: 0, bx: 160, by: 100, t: 'Penuh' },
    v: (s) => { const n = N(s.n); const f = s.t === 'Penuh'; const P: [number, number][] = [[160, 33], [N(s.bx), N(s.by)], [237, 100]]; const seg = P.slice(0, n); return <g><Room x={80} y={30} w={160} h={130} />{!!s.g && n < 3 && <Hot id={`t${n}`} do={() => ({ n: n + 1 })}><circle cx={P[n][0]} cy={P[n][1]} r={12} fill="transparent" /><circle cx={P[n][0]} cy={P[n][1]} r={5} fill="#fff" stroke={RED} strokeWidth={2} /></Hot>}{n > 1 && <W pts={seg} open w={f ? 6 : 4} c={f ? INK : '#b8860b'} />}{n === 3 && f && P.map(([x, y], i) => <rect key={i} x={x - 4} y={y - 4} width={8} height={8} fill="#a21caf" />)}{n === 3 && <Grab id="dot" x={N(s.bx)} y={N(s.by)} at={(x, y) => ({ bx: snap(lim(x, 100, 220), 5), by: snap(lim(y, 50, 145), 5) })} />}</g>; },
    c: [btn('gambar', 'Gambar garis', () => ({ g: true })), pick('t', 'Tinggi dinding', ['Penuh', 'Parapet'])],
    r: (s) => (N(s.n) < 3 ? 'Garis belum selesai.' : s.t === 'Penuh' ? 'Bata penuh: kolom praktis di setiap ujung dan sudut.' : 'Parapet setinggi 1 m, tanpa kolom otomatis.'),
    fig: [['Sekat penuh dengan kolom praktis', { n: 3 }], ['Parapet', { n: 3, t: 'Parapet' }]],
    t: [tombol('gambar', 'Tekan Gambar garis', (s) => !!s.g), klik('t0', 'Klik titik awalnya', (s) => N(s.n) >= 1), klik('t1', 'Klik titik sudutnya', (s) => N(s.n) >= 2), klik('t2', 'Klik titik akhirnya', (s) => N(s.n) >= 3), seret('dot', [-20, 20], 'Seret dots di sudut untuk mengubah bentuknya', (s) => N(s.bx) !== 160), pilih('t', 'Parapet', 'Ganti menjadi Parapet')],
  },
  'bahan-dinding': {
    s: { b: 'Hebel', l: 10, one: false },
    v: (s) => { const k = BLOCK[s.b]; return <g><Bricks b={s.b} one={!!s.one} /><T x={292} y={30} s={s.one ? 'pasangan 1 bata' : s.b === 'Bata merah' ? 'pasangan ½ bata' : s.b} a="end" b size={9} /><T x={292} y={43} s={`1 keping ${k.l} × ${k.t} × ${k.h} cm`} a="end" c="#52525b" size={7.5} /></g>; },
    c: [pick('b', 'Bahan Dinding', ['Hebel', 'Bata merah', 'Batako']), num('l', 'Luas dinding', 1, 100, 1, 'm²')],
    r: (s) => `${N(s.l)} m² × ${id2(BLOCK[s.b].n, s.b === 'Bata merah' ? 0 : 2)} = ${Math.ceil(N(s.l) * BLOCK[s.b].n)} buah`,
    fig: [['Hebel: tebal 10 cm', {}], ['Bata merah ½ bata: satu lapis, tebal 11 cm', { b: 'Bata merah' }], ['Pembanding 1 bata: dua lapis, tebal 22 cm', { b: 'Bata merah', one: true }], ['Batako: tebal 10 cm', { b: 'Batako' }]],
    t: [pilih('b', 'Bata merah', 'Pilih Bata merah. Perhatikan satu bata ditidurkan memanjang'), isi('l', 20, 'Isi luas dinding 20 m²'), pilih('b', 'Batako', 'Bandingkan dengan Batako')],
  },
  'bentuk-dinding': {
    s: { a: 40, b: 40 },
    v: (s) => { const p: [number, number][] = [[80, N(s.a)], [240, N(s.b)], [240, 160], [80, 160]]; return <g><L d="M30 160H290" w={1.6} /><path d="M80 40H240V160H80Z" fill="none" stroke={SOFT} strokeDasharray="4 3" /><path d={`M${p.map((q) => q.join(' ')).join('L')}Z`} fill={WALL} stroke={INK} strokeWidth={1.4} /><Dim x1={66} y1={N(s.a)} x2={66} y2={160} s="" /><T x={60} y={(N(s.a) + 160) / 2} s={id2((160 - N(s.a)) / 40)} a="end" /><Dim x1={254} y1={N(s.b)} x2={254} y2={160} s={id2((160 - N(s.b)) / 40)} /><Grab id="kiri" x={80} y={N(s.a)} at={(_x, y) => ({ a: snap(lim(y, 40, 140), 4) })} /><Grab id="kanan" x={240} y={N(s.b)} at={(_x, y) => ({ b: snap(lim(y, 40, 140), 4) })} /></g>; },
    r: (s) => `Luas ${id2((4 * ((160 - N(s.a)) / 40 + (160 - N(s.b)) / 40)) / 2)} m². Tidak bisa melewati tinggi ruangan 3 m.`,
    fig: [['Penuh', {}], ['Miring', { b: 90 }], ['Rendah', { a: 110, b: 110 }]],
    t: [seret('kanan', [0, 50], 'Seret titik kanan atas ke bawah', (s) => N(s.b) > 76), seret('kiri', [0, 40], 'Seret juga titik kiri atas', (s) => N(s.a) > 66)],
  },
  'bukaan-polos': {
    s: { h: 0, w: 120 },
    v: (s) => { const w = N(s.w) * 0.6; const h = N(s.h) * 0.46; const x = 160 - w / 2; return <g><L d="M30 174H290" w={1.6} /><path d={`M70 36H250V174H${x + w}V${h ? 174 - h : 36}H${x}V174H70Z`} fill={WALL} stroke={INK} strokeWidth={1.4} />{h > 0 && <g><R x={x - 9} y={174 - h - 5} w={w + 18} h={5} f={CON} c={RED} /><T x={160} y={174 - h - 10} s="balok gantung 10 cm" size={7} c={RED} /></g>}<Man x={160} y={174} h={78} /></g>; },
    c: [num('h', 'Tinggi bukaan', 0, 280, 10, 'cm'), num('w', 'Lebar', 80, 200, 10, 'cm')],
    r: (s) => (N(s.h) ? `Di atasnya ada pasangan bata ${id2(3 - N(s.h) / 100 - 0.1)} m` : 'Tinggi 0: terbuka penuh, tanpa pasangan di atasnya.'),
    fig: [['Tinggi 0: terbuka penuh', {}], ['Tinggi 220 cm: ada balok gantung', { h: 220 }]],
    t: [isi('h', 220, 'Isi tinggi bukaan 220 cm'), isi('w', 160, 'Isi lebar 160 cm'), isi('h', 0, 'Isi 0 untuk membukanya penuh')],
  },
  railing: {
    s: { k: 'Railing besi', h: 1 },
    v: (s) => { const o: IsoO = { ox: 110, oy: 62, k: 26 }; const h = N(s.h); const G = ({ a, b, z = 0, w = 0.05 }: { a: number; b: number; z?: number; w?: number }) => <Poly3 o={o} p={[[a, 3, z], [b, 3, z], [b, 3, z + w], [a, 3, z + w]]} c={INK} />; return <g><Box o={o} x={0} y={0} z={-0.4} w={5} d={3} h={0.4} c={CON} />{s.k === 'Railing besi' && <g>{Array.from({ length: 21 }, (_, i) => <Poly3 key={i} o={o} p={[[i * 0.25, 3, 0], [i * 0.25 + 0.03, 3, 0], [i * 0.25 + 0.03, 3, h], [i * 0.25, 3, h]]} c={INK} />)}<G a={0} b={5} z={h} /></g>}{s.k === 'Parapet bata' && <Box o={o} x={0} y={2.85} w={5} d={0.15} h={h} c="#d9a088" />}{s.k === 'Railing kaca' && <g>{[0, 1.25, 2.5, 3.75].map((x) => <Poly3 key={x} o={o} p={[[x + 0.04, 3, 0], [x + 1.21, 3, 0], [x + 1.21, 3, h], [x + 0.04, 3, h]]} c="#93c5fd" a={0.55} line={BLUE} />)}<G a={0} b={5} z={h} /></g>}</g>; },
    c: [pick('k', 'Tipe Railing', ['Railing besi', 'Parapet bata', 'Railing kaca']), num('h', 'Tinggi', 0.4, 1.5, 0.1, 'm')],
    r: (s) => `${s.k}, tinggi ${id2(N(s.h), 1)} m di semua tepi yang memakai tipe ini`,
    fig: 'k',
    t: [pilih('k', 'Railing kaca', 'Ganti ke Railing kaca'), isi('h', 1.2, 'Isi tinggi 1,2 m'), pilih('k', 'Parapet bata', 'Bandingkan dengan Parapet bata')],
  },
};
void [Btn, tekan];
