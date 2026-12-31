/** Praktek untuk Pustaka RaB.Ku di luar Editor DWG (artikelnya di rabPustakaApp.ts). */
import React from 'react';
import { BLUE, btn, Btn, CON, Dim, FILL, GREEN, has, Hot, flip, id2, INK, isi, klik, L, lim, N, num, nyala, pick, pilih, type Prak, R, RED, Room, seret, SOFT, T, tekan, text, tog, tombol, WinP, YEL, Grab, type S } from './kit';

const rp = (v: number) => `Rp. ${Math.round(v).toLocaleString('id-ID')}`;
const q = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
/** Latar baris: merah = Cek Harga, kuning = perkiraan, hijau = fix, y = sorot. */
const BG: Record<string, string> = { r: '#fee2e2', k: '#fef9c3', h: '#dcfce7', y: '#fff1b0', a: '#f1f5f9' };
type Cell = [string, string?, string?, string?];
/** Tabel kecil seperti lembar RAB: uraian, volume, satuan/harga, total. */
const Tbl = ({ y = 30, x = 10, w = 300, head, rows, bg = [], hh = 19 }: { y?: number; x?: number; w?: number; head?: Cell; rows: Cell[]; bg?: string[]; hh?: number }) => {
  const at = [x + 7, x + w * 0.54, x + w * 0.72, x + w - 7];
  const line = (r: Cell, yy: number, b?: boolean) => r.map((c, i) => c && <T key={i} x={at[i]} y={yy + hh * 0.67} s={c} size={7.6} a={i ? 'end' : 'start'} b={b} />);
  return (
    <g>
      {head && <g><R x={x} y={y} w={w} h={hh} f="#e2e8f0" c="#cbd5e1" sw={0.7} />{line(head, y, true)}</g>}
      {rows.map((r, i) => {
        const yy = y + (head ? hh : 0) + i * hh;
        return <g key={i}><R x={x} y={yy} w={w} h={hh} f={BG[bg[i]] ?? '#fff'} c="#cbd5e1" sw={0.7} />{line(r, yy, bg[i] === 'a')}</g>;
      })}
    </g>
  );
};
const HEAD: Cell = ['Uraian', 'Volume', 'Harga', 'Total'];
const Bar = ({ t }: { t: string }) => <g><R x={0} y={0} w={320} h={22} f="#141414" c="#141414" /><T x={10} y={14.5} s={t} c="#fff" a="start" size={9} b /></g>;
const Card = ({ x, y, w, h, t, s, on, f }: { x: number; y: number; w: number; h: number; t: string; s?: string; on?: boolean; f?: string }) => (
  <g><R x={x} y={y} w={w} h={h} rx={6} f={f ?? (on ? '#fff1b0' : '#fff')} c={on ? '#b8860b' : '#94a3b8'} sw={on ? 1.6 : 0.9} /><T x={x + w / 2} y={y + (s ? h / 2 - 2 : h / 2 + 3)} s={t} b size={8.5} />{s && <T x={x + w / 2} y={y + h / 2 + 10} s={s} size={7.5} c="#475569" />}</g>
);
const Meter = ({ x, y, w, v, c }: { x: number; y: number; w: number; v: number; c: string }) => <g><R x={x} y={y} w={w} h={11} f="#e2e8f0" c="#e2e8f0" rx={5} /><R x={x} y={y} w={w * lim(v, 0, 1)} h={11} f={c} c={c} rx={5} /></g>;

const STEPS = ['Proyek', 'Denah', 'Saran RAB', 'Harga', 'Penawaran', 'Belanja'];
const RASIO: S = { luas: 100, on: true };
const WORKS: [string, string][] = [['Pasangan dinding bata ringan', 'Pekerjaan'], ['Instalasi titik lampu', 'Pekerjaan'], ['Pasang dinding Hebel', 'Harga'], ['Mengganti satuan', 'Pustaka'], ['Rumah Contoh', 'Proyek']];
const UKUR: Record<string, [number, number]> = { m2: [11.25, 500000], "m'": [4.5, 1250000], ls: [1, 5625000] };
const HIST: [string, number, string][] = [['Proyek C, 2026', 160000, 'terbaru'], ['Proyek B, 2025', 155000, ''], ['Proyek A, 2023', 115000, '']];
const HL: [string, string][] = [['h', 'Fix'], ['k', 'Perkiraan'], ['r', 'Cek Harga']];
const rekap = (s: S) => { const sub = 500e6; const fee = s.fee ? (sub * N(s.pct)) / 100 : 0; const ppn = s.ppn ? (sub + fee) * 0.11 : 0; return { sub, fee, ppn, all: sub + fee + ppn }; };

export const D7: Record<string, Prak> = {
  'rab-alur': {
    s: { at: 0 },
    v: (s) => <g><Bar t="Satu rumah, dari awal sampai belanja" />{STEPS.map((t, i) => <Hot key={t} id={`l${i}`} do={(p) => (N(p.at) >= i - 1 ? { ...p, at: Math.max(N(p.at), i) } : p)}><Card x={12 + (i % 3) * 101} y={42 + Math.floor(i / 3) * 72} w={92} h={50} t={`${i + 1}. ${t}`} s={i <= N(s.at) ? 'selesai' : 'belum'} on={i <= N(s.at)} /></Hot>)}</g>,
    r: (s) => `Tahap sekarang: ${STEPS[N(s.at)]}`,
    t: [klik('l1', 'Klik Denah: rumahnya digambar dulu.', (s) => s.at >= 1), klik('l2', 'Klik Saran RAB: pekerjaan dan volume masuk ke lembar.', (s) => s.at >= 2), klik('l3', 'Klik Harga: isi harga yang masih kosong.', (s) => s.at >= 3), klik('l4', 'Klik Penawaran: kirim ke klien.', (s) => s.at >= 4)],
  },
  'rab-buat': {
    s: { ...RASIO, dari: 'kosong' }, c: [pick('dari', 'Salin dari RAB Proyek Lain', [['kosong', 'Tidak menyalin'], ['lama', 'Rumah Contoh, 100 m²']]), num('luas', 'Luas tanah proyek baru', 50, 300, 10, 'm²'), tog('on', 'Sesuaikan volume dengan rasio luas tanah')],
    v: (s) => { const k = s.on ? N(s.luas) / 100 : 1; return <g><Bar t="Buat RAB Baru" />{s.dari === 'kosong' ? <T x={160} y={105} s="Lembar masih kosong" c={SOFT} b size={11} /> : <Tbl y={36} head={['Uraian', 'Volume asal', 'Satuan', 'Volume baru']} rows={[['Dinding bata ringan', '300', 'm2', q(300 * k)], ['Plesteran', '600', 'm2', q(600 * k)], ['Titik lampu', '20', 'titik', '20'], ['Pembersihan', '1', 'ls', '1']]} />}</g>; },
    r: (s) => (s.dari === 'kosong' ? 'Isi sendiri atau dari denah' : `Rasio ${s.on ? id2(N(s.luas) / 100) : '1,00'}. Titik dan ls tidak ikut dikali.`),
    t: [pilih('dari', 'lama', 'Pilih Rumah Contoh sebagai sumber salinan.'), isi('luas', 150, 'Isi luas tanah baru: 150.'), nyala('on', 'Matikan rasio dan lihat volumenya kembali seperti asal.', false)],
  },
  'rab-proyek': {
    s: { f: 'SEMUA' }, c: [pick('f', 'Status RAB', [['SEMUA', 'Semua'], ['Belum', 'Belum Ada RAB'], ['Kerja', 'Sedang Dikerjakan'], ['Setuju', 'Disetujui']])],
    v: (s) => { const all: [string, string, string][] = [['Rumah Anggrek', 'Kerja', 'Rp. 850 jt'], ['Villa Melati', 'Setuju', 'Rp. 2,1 M'], ['Kantor Kamboja', 'Belum', '-'], ['Rumah Kenanga', 'Kerja', 'Rp. 620 jt']]; const l = all.filter((a) => s.f === 'SEMUA' || a[1] === s.f); return <g><Bar t="Daftar Proyek" />{l.map((a, i) => <Card key={a[0]} x={14 + (i % 2) * 150} y={36 + Math.floor(i / 2) * 74} w={142} h={62} t={a[0]} s={a[2] === '-' ? 'Belum ada RAB' : a[2]} on={a[1] === 'Setuju'} />)}</g>; },
    t: [pilih('f', 'Kerja', 'Tampilkan yang sedang dikerjakan.'), pilih('f', 'Setuju', 'Tampilkan yang sudah disetujui.'), pilih('f', 'SEMUA', 'Kembalikan ke semua proyek.')],
  },
  'rab-perm2': {
    s: { rab: 600 }, c: [num('rab', 'Subtotal RAB (juta)', 200, 1200, 20, 'jt')],
    v: (s) => { const v = N(s.rab) / 150; const low = v < 4 * 0.8; return <g><Bar t="Luas tanah 150 m², rata-rata proyek lain Rp. 4 jt/m²" />{[['Rata-rata', 4, CON], ['Proyek ini', v, low ? RED : GREEN]].map(([t, a, c], i) => <g key={String(t)}><T x={20} y={62 + i * 46} s={String(t)} a="start" b /><Meter x={86} y={53 + i * 46} w={200} v={N(a) / 8} c={String(c)} /></g>)}{low && <T x={160} y={164} s="Cek pekerjaan terlewat" c={RED} b size={11} />}</g>; },
    r: (s) => `Rp. ${id2(N(s.rab) / 150)} jt per m², ${Math.round((N(s.rab) / 150 / 4) * 100)}% dari rata-rata`,
    t: [isi('rab', 400, 'Ubah subtotal menjadi 400 juta. Peringatan muncul.'), { m: 'ketik', on: 'rab', val: 500, say: 'Naikkan sampai peringatannya hilang.', ok: (s) => N(s.rab) / 150 >= 3.2 }],
  },
  'rab-cari': {
    s: { q: '' }, c: [text('q', 'Cari', 'Coba: dinding')],
    v: (s) => { const w = String(s.q).toLowerCase().split(' ').filter(Boolean); const l = w.length ? WORKS.filter((x) => w.every((a) => x[0].toLowerCase().includes(a))) : []; return <g><Bar t="Cari di seluruh RaB.Ku" />{l.length ? <Tbl y={36} hh={24} rows={l.map((x) => [x[0], '', '', x[1]])} bg={['y']} /> : <T x={160} y={105} s={w.length ? 'Tidak ada yang cocok' : 'Ketik di kolom di bawah'} c={SOFT} b />}</g>; },
    t: [isi('q', 'dinding', 'Ketik: dinding'), isi('q', 'ringan dinding', 'Ketik: ringan dinding. Urutan kata bebas.')],
  },
  'rab-ruangan': {
    s: { w: 4 }, c: [num('w', 'Panjang Kamar Tidur', 3, 6, 0.5, 'm')],
    v: (s) => <g><Room x={24} y={50} w={N(s.w) * 25} h={90} n="Kamar Tidur" on /><Dim x1={24} y1={36} x2={24 + N(s.w) * 25} y2={36} s={`${id2(N(s.w), 1)} m`} /><Tbl x={196} y={50} w={114} rows={[['Lantai', '', '', `${q(N(s.w) * 3.6)} m2`], ['Dinding', '', '', `${q((N(s.w) + 3.6) * 6)} m2`], ['Plint', '', '', `${q((N(s.w) + 3.6) * 2)} m'`]]} bg={['y', 'y', 'y']} /></g>,
    r: (s) => `Denah dan volume berubah bersama: ${id2(N(s.w), 1)} × 3,6 m`,
    t: [isi('w', 5, 'Ubah panjang menjadi 5 m. Denah dan volumenya ikut.')],
  },
  'rab-saran': {
    s: { on: 'AB', in: '' }, c: [btn('pakai', 'Pakai ke lembar RAB', (s) => ({ ...s, in: s.on }))],
    v: (s) => { const G: [string, string, Cell[]][] = [['A', 'Struktur', [['Beton kolom + pembesian', '2,9 m3']]], ['B', 'Dinding', [['Pasangan bata ringan', '302 m2'], ['Plesteran', '493 m2']]], ['C', 'Plafon', [['Rangka & gypsum', '99 m2']]]]; return <g>{G.map(([k, t], i) => <Btn key={k} id={k} x={12 + i * 101} y={10} w={92} t={t} on={has(s.on, k)} do={(p) => ({ ...p, on: flip(p.on, k) })} />)}{s.in ? <Tbl y={42} head={['Lembar RAB', 'Volume']} rows={G.filter((g) => has(s.in, g[0])).flatMap((g) => g[2])} /> : <T x={160} y={110} s="Lembar RAB masih kosong" c={SOFT} b />}</g>; },
    t: [klik('C', 'Klik Plafon supaya ikut dipilih.', (s) => has(s.on, 'C')), tombol('pakai', 'Tekan Pakai ke lembar RAB.', (s) => has(s.in, 'C'))],
  },
  'rab-taksiran': {
    s: { n: 0, up: 0 }, c: [btn('up', 'Update RAB', (s) => ({ ...s, up: s.n }))],
    v: (s) => <g><Hot id="ruang" do={(p) => ({ ...p, n: Math.min(6, N(p.n) + 1) })}><Room x={20} y={24} w={130} h={100} n={N(s.n) ? '' : 'Klik untuk lampu'} />{Array.from({ length: N(s.n) }, (_, i) => <circle key={i} cx={46 + (i % 3) * 38} cy={52 + Math.floor(i / 3) * 42} r={7} fill={YEL} stroke={INK} />)}</Hot><Tbl y={140} rows={[['Instalasi titik lampu', `${N(s.up) || 4} titik`, N(s.up) ? '' : 'taksiran', rp((N(s.up) || 4) * 100000)]]} bg={[N(s.up) ? 'h' : 'k']} hh={24} /><T x={236} y={70} s={N(s.n) ? `${s.n} lampu digambar` : 'Belum ada lampu di denah'} size={8.5} b /></g>,
    t: [klik('ruang', 'Klik ruangan sampai ada 3 lampu.', (s) => s.n >= 3), tombol('up', 'Tekan Update RAB. Tanda taksiran hilang.', (s) => s.up >= 3)],
  },
  'rab-update': {
    s: { w: 4, vol: 24 }, c: [num('w', 'Panjang ruangan di denah', 3, 8, 1, 'm'), btn('up', 'Update RAB', (s) => ({ ...s, vol: N(s.w) * 6 }))],
    v: (s) => <g><Room x={20} y={20} w={N(s.w) * 24} h={90} n="Ruang Tamu" /><Tbl y={130} head={HEAD} rows={[['Pasang keramik lantai', `${q(N(s.vol))} m2`, '210.000', rp(N(s.vol) * 210000)]]} bg={[N(s.vol) === N(s.w) * 6 ? 'h' : 'k']} /></g>,
    r: (s) => (N(s.vol) === N(s.w) * 6 ? 'Volume lembar sesuai denah. Harga tidak berubah.' : `Denah ${N(s.w) * 6} m2, lembar masih ${s.vol} m2`),
    t: [isi('w', 6, 'Ubah denah menjadi 6 m. Lembar belum ikut.'), tombol('up', 'Tekan Update RAB.', (s) => s.vol === 36)],
  },
  'rab-ringkas': {
    s: { on: false }, c: [btn('go', 'Ringkas baris', (s) => ({ ...s, on: true }))],
    v: (s) => <g><Tbl y={14} head={HEAD} rows={s.on ? [['Beton kolom (termasuk besi)', '2 m3', '4.900.000', rp(9.8e6)], ['Bekisting kolom', '20 m2', '140.000', rp(2.8e6)], ['Pengecatan dinding', '100 m2', '70.000', rp(7e6)]] : [['Beton kolom', '2 m3', '3.100.000', rp(6.2e6)], ['Pembesian kolom', '200 kg', '18.000', rp(3.6e6)], ['Bekisting kolom', '20 m2', '140.000', rp(2.8e6)], ['Pengamplasan dinding', '100 m2', '10.000', rp(1e6)], ['Cat alkali', '100 m2', '20.000', rp(2e6)], ['Pengecatan dinding', '100 m2', '40.000', rp(4e6)]]} bg={s.on ? ['y', '', 'y'] : ['', 'k', '', 'k', 'k', '']} /></g>,
    r: () => `Jumlah: ${rp(19.6e6)}`, fig: [['Sebelum', { on: false }], ['Sesudah', { on: true }]],
    t: [tombol('go', 'Tekan Ringkas baris. Enam baris menjadi tiga, jumlahnya tetap.', (s) => s.on === true)],
  },
  'rab-kebutuhan': {
    s: { m: 'Hebel', v: 100 }, c: [pick('m', 'Bahan dinding', ['Hebel', 'Bata merah', 'Batako']), num('v', 'Luas dinding', 10, 500, 10, 'm²')],
    v: (s) => { const [a, b, c] = s.m === 'Hebel' ? [60, 20, '#e5e7eb'] : s.m === 'Batako' ? [40, 20, '#b6bcc4'] : [22, 8, '#c2683f']; const out = []; for (let y = 0; y * b < 140; y++) for (let x = -1; x * a < 280; x++) { const x0 = Math.max(0, x * a + (y % 2 ? a / 2 : 0)); const x1 = Math.min(280, (x + 1) * a + (y % 2 ? a / 2 : 0)); if (x1 > x0) out.push(<R key={`${x}-${y}`} x={20 + x0} y={24 + y * b} w={x1 - x0} h={Math.min(b, 140 - y * b)} f={String(c)} c="#fff" sw={1} />); } return <g>{out}</g>; },
    r: (s) => `${q(Math.ceil(N(s.v) * (s.m === 'Hebel' ? 8.75 : s.m === 'Batako' ? 12.5 : 70)))} buah untuk ${s.v} m²`, fig: 'm',
    t: [pilih('m', 'Bata merah', 'Pilih bata merah dan lihat jumlahnya.'), isi('v', 200, 'Isi luas dinding 200 m².')],
  },
  'rab-lembar': {
    s: { v: 10, h: 100000 }, c: [num('v', 'Volume', 0, 500, 5, 'm2'), num('h', 'Harga satuan', 0, 500000, 5000, 'Rp')],
    v: (s) => <g><Tbl y={26} head={HEAD} rows={[['A. PEKERJAAN DINDING'], ['1. Pasangan bata ringan', `${s.v} m2`, q(N(s.h)), rp(N(s.v) * N(s.h))], ['2. Plesteran', '20 m2', '95.000', rp(1.9e6)], ['Sub.Total A', '', '', rp(N(s.v) * N(s.h) + 1.9e6)]]} bg={['a', 'y', '', 'a']} hh={26} /></g>,
    t: [isi('v', 50, 'Isi volume 50.'), isi('h', 160000, 'Isi harga satuan 160000. Total dan subtotal dihitung sendiri.')],
  },
  'rab-menu-baris': {
    s: { l: 'ABC', open: false },
    v: (s) => { const n: Record<string, string> = { A: 'Galian tanah', B: 'Pondasi batu kali', C: 'Urugan pasir', D: 'Pondasi batu kali (salinan)' }; const l = String(s.l).split(''); return <g><Tbl y={20} w={262} rows={l.map((k, i) => [`${i + 1}. ${n[k]}`])} hh={30} bg={l.map((k) => (k === 'B' && s.open ? 'y' : ''))} /><Btn id="titik" x={278} y={56} w={30} t="⋮" on={!!s.open} do={(p) => ({ ...p, open: !p.open })} />{s.open && <g><Btn id="dup" x={196} y={82} w={112} t="Duplikat baris" do={(p) => ({ ...p, l: String(p.l).replace('B', 'BD'), open: false })} /><Btn id="naik" x={196} y={104} w={112} t="Geser ke atas" do={(p) => ({ ...p, l: String(p.l).replace('AB', 'BA'), open: false })} /></g>}</g>; },
    t: [klik('titik', 'Klik titik tiga di baris Pondasi.', (s) => s.open === true || has(s.l, 'D')), klik('dup', 'Pilih Duplikat baris.', (s) => has(s.l, 'D'))],
  },
  'rab-volume': {
    s: { v: 40, m: 'A', w: 4 }, c: [num('w', 'Panjang dinding di denah', 2, 8, 1, 'm'), num('v', 'Ketik volume sendiri', 0, 200, 5, 'm2'), btn('auto', 'Kembalikan ke otomatis', (s) => ({ ...s, m: 'A', v: N(s.w) * 10 }))],
    v: (s) => { const den = N(s.w) * 10; const man = N(s.v) !== den || s.m === 'M'; const shown = man ? N(s.v) : den; return <g><L d={`M30 60H${30 + N(s.w) * 30}`} w={8} c={INK} /><Dim x1={30} y1={42} x2={30 + N(s.w) * 30} y2={42} s={`${s.w} m`} /><Tbl y={100} head={['Uraian', 'Volume', 'Asal']} rows={[['Plesteran', `${shown} m2`, man ? '✎ manual' : '⚡ otomatis']]} bg={[man ? 'k' : 'h']} hh={26} /></g>; },
    r: (s) => `Hitungan denah: ${N(s.w) * 10} m2`,
    t: [isi('v', 55, 'Ketik volume 55. Tandanya menjadi pensil.'), tombol('auto', 'Kembalikan ke otomatis. Volume mengikuti denah lagi.', (s) => s.m === 'A' && N(s.v) === N(s.w) * 10)],
  },
  'rab-satuan': {
    s: { u: 'm2' }, c: [pick('u', 'Satuan', ['m2', "m'", 'ls'])],
    v: (s) => { const [v, h] = UKUR[s.u]; return <g><R x={60} y={18} w={200} h={76} f="#e4e4e7" /><g>{Array.from({ length: 19 }, (_, i) => <L key={i} d={`M${70 + i * 10} 18V94`} c="#71717a" w={1.6} />)}</g><Dim x1={60} y1={108} x2={260} y2={108} s="4,5 m" /><Dim x1={272} y1={18} x2={272} y2={94} s="2,5 m" /><Tbl y={124} head={HEAD} rows={[['Pagar besi 4,5 × 2,5 m', `${q(v)} ${s.u}`, q(h), rp(v * h)]]} bg={['y']} hh={24} /></g>; },
    r: (s) => (s.u === 'm2' ? '4,5 × 2,5 = 11,25 m2' : s.u === 'ls' ? 'Tidak bisa dihitung dari ukuran: volume 1, jumlah tetap' : '11,25 ÷ 2,5 = 4,5 m\', jumlah tetap'), fig: 'u',
    t: [pilih('u', "m'", "Ganti satuan ke m'."), pilih('u', 'ls', 'Ganti ke ls. Jumlahnya tetap.'), pilih('u', 'm2', 'Kembali ke m2. Volumenya seperti semula.')],
  },
  'rab-detail': {
    s: { on: false },
    v: (s) => <g><Bar t="RAB Detail" /><Hot id="baris" do={(p) => ({ ...p, on: !p.on })}><Tbl y={34} rows={[[`${s.on ? '▾' : '▸'} Beton kolom K1`, '2 m3', '', rp(9.8e6)]]} bg={['y']} hh={28} /></Hot>{s.on ? <Tbl x={26} w={284} y={62} rows={[['Beton K-225', '2 m3'], ['Besi utama Ø12', '142 kg'], ['Begel Ø8', '58 kg']]} bg={['a', 'a', 'a']} hh={24} /> : null}<Tbl y={s.on ? 134 : 62} rows={[['▸ Pengecatan dinding', '100 m2', '', rp(7e6)]]} hh={28} /></g>,
    r: (s) => (s.on ? 'Rincian hanya volume. Harga satuan diisi di lembar RAB.' : 'Klik pekerjaan untuk melihat isinya'),
    t: [klik('baris', 'Klik Beton kolom untuk membuka rinciannya.', (s) => s.on === true), klik('baris', 'Klik sekali lagi untuk menutupnya.', (s) => s.on === false)],
  },
  'rab-tab': {
    s: { n: 1, at: 0 }, c: [btn('add', 'Tambah Tab', (s) => ({ ...s, n: 2, at: 1 }))],
    v: (s) => <g>{Array.from({ length: N(s.n) }, (_, i) => <Btn key={i} id={`t${i}`} x={12 + i * 82} y={10} w={76} t={`Tahap ${i + 1}`} on={s.at === i} do={(p) => ({ ...p, at: i })} />)}<Tbl y={40} head={HEAD} rows={s.at ? [['Kanopi carport', '12 m2', '750.000', rp(9e6)]] : [['Pondasi batu kali', '16 m3', '600.000', rp(9.6e6)], ['Dinding bata ringan', '100 m2', '160.000', rp(1.6e7)]]} hh={24} /><T x={160} y={176} s={`Rekap semua tab: ${rp(N(s.n) > 1 ? 3.46e7 : 2.56e7)}`} b size={10} /></g>,
    t: [tombol('add', 'Tekan Tambah Tab.', (s) => s.n === 2), klik('t0', 'Klik Tahap 1 untuk kembali. Rekapnya tetap menjumlahkan keduanya.', (s) => s.n === 2 && s.at === 0)],
  },
  'rab-stabilo': {
    s: { c: 1 },
    v: (s) => { const [k, t] = HL[N(s.c)]; const col = [GREEN, '#f59e0b', RED][N(s.c)]; return <g><Tbl y={70} x={40} w={270} rows={[['Pasangan bata ringan', '302 m2', '160.000', rp(4.832e7)]]} bg={[k]} hh={40} /><Hot id="titik" do={(p) => ({ ...p, c: (N(p.c) + 1) % 3 })}><circle cx={24} cy={90} r={14} fill="transparent" /><circle cx={24} cy={90} r={8} fill={col} /></Hot><T x={160} y={150} s={t} b size={13} c={col} /></g>; },
    fig: [['Fix', { c: 0 }], ['Perkiraan', { c: 1 }], ['Cek Harga', { c: 2 }]],
    t: [klik('titik', 'Klik titik warna sampai menjadi merah, Cek Harga.', (s) => s.c === 2), klik('titik', 'Klik lagi setelah harganya diperiksa. Warnanya hijau.', (s) => s.c === 0)],
  },
  'rab-fase': {
    s: { in: false }, c: [btn('masuk', 'Masukkan ke RAB', (s) => ({ ...s, in: true }))],
    v: (s) => <g><Bar t="Co-Pilot Checklist: Fase Pondasi" />{[['Galian tanah', true], ['Pondasi batu kali', true], ['Urugan pasir', s.in]].map(([t, ok], i) => <g key={String(t)}><R x={16} y={38 + i * 46} w={288} h={36} rx={6} f={ok ? '#dcfce7' : '#fef9c3'} c={ok ? GREEN : '#ca8a04'} /><T x={30} y={60 + i * 46} s={String(t)} a="start" b size={9.5} /><T x={292} y={60 + i * 46} s={ok ? 'Dianggarkan' : 'Belum ada di RAB'} a="end" size={8.5} /></g>)}</g>,
    t: [tombol('masuk', 'Urugan pasir belum dianggarkan. Tekan Masukkan ke RAB.', (s) => s.in === true)],
  },
  'rab-isi-lama': {
    s: { on: 'AB', ok: '' }, c: [btn('isi', 'Isi harga', (s) => ({ ...s, ok: s.on }))],
    v: (s) => { const D: [string, string, number, string][] = [['A', 'Plafon gypsum', 105000, 'Proyek C, 2026'], ['B', 'Kloset duduk', 300000, 'ongkos pasang saja']]; return <g><Bar t="Isi harga dari RAB lama" />{D.map(([k, n, h, f], i) => <Hot key={k} id={k} do={(p) => ({ ...p, on: flip(p.on, k) })}><R x={12} y={32 + i * 34} w={296} h={29} rx={5} f={has(s.on, k) ? '#fff' : '#f1f5f9'} c="#94a3b8" /><R x={20} y={40 + i * 34} w={12} h={12} rx={3} f={has(s.on, k) ? BLUE : '#fff'} c={BLUE} />{has(s.on, k) && <L d={`M22.500 ${46 + i * 34}l3 3 5-6`} c="#fff" w={1.8} />}<T x={40} y={50 + i * 34} s={n} a="start" b size={9} /><T x={300} y={44 + i * 34} s={rp(h)} a="end" b size={8.5} /><T x={300} y={55 + i * 34} s={f} a="end" size={7.2} c="#64748b" /></Hot>)}<Tbl y={112} head={['Lembar RAB', '', 'Harga', '']} rows={[['Dinding bata ringan', '', '160.000', 'tetap'], ...D.map(([k, n, h]): Cell => [n, '', has(s.ok, k) ? q(h) : '0', has(s.ok, k) ? 'Cek Harga' : ''])]} bg={['', has(s.ok, 'A') ? 'r' : 'k', has(s.ok, 'B') ? 'r' : 'k']} /></g>; },
    t: [klik('B', 'Kloset hanya ongkos pasang. Klik untuk melepas centangnya.', (s) => !has(s.on, 'B') || !!s.ok), tombol('isi', 'Tekan Isi harga.', (s) => !!s.ok)],
  },
  'rab-riwayat': {
    s: { open: false, p: 1 },
    v: (s) => <g><Tbl y={14} head={HEAD} rows={[['Dinding bata ringan', '100 m2', '', rp(HIST[N(s.p)][1] * 100)]]} bg={['']} hh={24} /><Hot id="harga" do={(p) => ({ ...p, open: !p.open })}><R x={174} y={40} w={56} h={20} rx={4} c={s.open ? '#b8860b' : '#94a3b8'} sw={s.open ? 2 : 1} /><T x={226} y={53.5} s={q(HIST[N(s.p)][1])} a="end" size={8} b /></Hot>{s.open && HIST.map(([t, h, n], i) => <Hot key={t} id={`h${i}`} do={(p) => ({ ...p, p: i, open: false })}><R x={90} y={68 + i * 38} w={200} h={35} rx={5} f={s.p === i ? '#d1fae5' : '#fff'} c={s.p === i ? GREEN : '#cbd5e1'} sw={s.p === i ? 1.6 : 1} /><T x={100} y={83 + i * 38} s={`${rp(h)} /m2`} a="start" b size={9} /><T x={100} y={96 + i * 38} s={t} a="start" size={7.6} c="#475569" /><T x={282} y={90 + i * 38} s={s.p === i ? '✓ Dipakai' : n} a="end" b size={8} c={s.p === i ? GREEN : '#64748b'} /></Hot>)}</g>,
    t: [klik('harga', 'Klik harga satuannya.', (s) => s.open === true), klik('h0', 'Pilih harga terbaru.', (s) => s.p === 0), klik('harga', 'Buka lagi. Yang dipakai sekarang disorot.', (s) => s.p === 0 && s.open === true)],
  },
  'rab-impor': {
    s: { f: '', ok: false }, c: [pick('f', 'File', [['', 'Belum dipilih'], ['1', 'Satu proyek'], ['3', 'Ada kolom Proyek']]), btn('simpan', 'Simpan', (s) => (s.f ? { ...s, ok: true } : s))],
    v: (s) => { const l: Cell[] = s.f === '1' ? [['Rumah Lama', '', '2025', '110 harga']] : [['Rumah A', '', 'Jun 2023', '91 harga'], ['Villa B', '', 'Okt 2024', '135 harga'], ['Kantor C', '', 'Jan 2026', '89 harga']]; return <g><Bar t="Impor Excel RAB Lama" />{s.f ? <Tbl y={40} rows={l} hh={30} bg={l.map(() => (s.ok ? 'h' : ''))} /> : <T x={160} y={105} s="Pilih file di bawah" c={SOFT} b />}{s.ok && <T x={160} y={168} s="Masuk ke Pustaka Harga" c={GREEN} b size={11} />}</g>; },
    t: [pilih('f', '3', 'Pilih file yang punya kolom Proyek. Tiap proyek terbaca sendiri.'), tombol('simpan', 'Tekan Simpan.', (s) => s.ok === true)],
  },
  'rab-pustaka-harga': {
    s: { simpan: false, q: '' }, c: [btn('save', 'Simpan RAB', (s) => ({ ...s, simpan: true })), text('q', 'Cari harga', 'Coba: cat')],
    v: (s) => { const l = ([['Dinding bata ringan', '', '2025', '160.000'], ['Pengecatan plafon', '', '2024', '60.000'], ...(s.simpan ? [['Pengecatan dinding', '', 'baru', '65.000']] : [])] as Cell[]).filter((r) => r[0].toLowerCase().includes(String(s.q).toLowerCase())); return <g><Bar t={`Pustaka Harga: ${s.simpan ? 3 : 2} harga`} /><Tbl y={38} rows={l} hh={32} bg={l.map((r) => (r[2] === 'baru' ? 'y' : ''))} /></g>; },
    t: [tombol('save', 'Tekan Simpan RAB. Harganya masuk ke sini.', (s) => s.simpan === true), isi('q', 'cat', 'Cari: cat')],
  },
  'rab-alat-harga': {
    s: { p: 0, b: 1 }, c: [num('p', 'Markup', 0, 100, 5, '%'), pick('b', 'Bulatkan ke atas', [[1, 'Tidak'], [1000, '1.000'], [5000, '5.000']])],
    v: (s) => { const f = (m: number) => Math.ceil((m * (1 + N(s.p) / 100)) / N(s.b)) * N(s.b); return <Tbl y={30} head={['Uraian', 'Modal', '', 'Harga jual']} rows={[143250, 68400, 101750].map((m, i) => [['Bata ringan', 'Plesteran', 'Plafon'][i], q(m), '', q(f(m))])} hh={34} bg={['y', 'y', 'y']} />; },
    t: [isi('p', 25, 'Isi markup 25%.'), pilih('b', 1000, 'Bulatkan ke atas kelipatan 1.000.')],
  },
  'rab-modal': {
    s: { m: 130000 }, c: [num('m', 'Harga modal per m2', 80000, 220000, 5000, 'Rp')],
    v: (s) => { const k = N(s.m) / 160000; const c = k > 1 ? RED : k > 0.9 ? '#f59e0b' : GREEN; return <g><T x={20} y={36} s="Harga jual Rp. 160.000" a="start" b size={10} /><R x={20} y={46} w={240} h={26} f={CON} /><T x={20} y={100} s={`Modal ${rp(N(s.m))}`} a="start" b size={10} /><R x={20} y={110} w={240 * k} h={26} f={c} /><T x={20} y={166} s={`Margin ${rp((160000 - N(s.m)) * 100)} untuk 100 m2`} a="start" b size={11} c={c} /></g>; },
    r: (s) => `Margin ${id2(((160000 - N(s.m)) / 160000) * 100, 1)}%`,
    t: [isi('m', 120000, 'Isi modal 120000. Marginnya naik.'), isi('m', 200000, 'Isi modal 200000. Sekarang rugi.')],
  },
  'rab-lihat-saran': {
    s: { v: 10, ok: false }, c: [num('v', 'Volume plesteran', 10, 200, 10, 'm2'), btn('semua', 'Pakai semua', (s) => ({ ...s, ok: true }))],
    v: (s) => <g><Bar t="Saran material, alat & upah" /><Tbl y={34} head={['Bahan', 'Koefisien', '', 'Kebutuhan']} rows={[['Semen', '6,24 kg', '', `${q(6.24 * N(s.v))} kg`], ['Pasir pasang', '0,024 m3', '', `${q(0.024 * N(s.v))} m3`], ['Tukang', '0,15 OH', '', `${q(0.15 * N(s.v))} OH`]]} hh={30} bg={s.ok ? ['h', 'h', 'h'] : []} /></g>,
    r: () => 'Kebutuhan = koefisien × volume. Angka koefisien di sini hanya contoh.',
    t: [isi('v', 100, 'Isi volume 100. Kebutuhannya ikut naik.'), tombol('semua', 'Tekan Pakai semua.', (s) => s.ok === true)],
  },
  'rab-aturan': {
    s: { q: '' }, c: [text('q', 'Uraian pekerjaan', 'Coba: pasang keramik')],
    v: (s) => { const on = /keramik/i.test(String(s.q)); return <g><Card x={20} y={24} w={280} h={36} t="Aturan: Keramik → Nat keramik" /><Tbl y={78} rows={[[String(s.q) || 'Uraian masih kosong']]} hh={30} />{on && <Card x={60} y={126} w={200} h={44} t="Jangan lupa: Nat keramik" s="Tekan untuk menambahkan" on />}</g>; },
    t: [{ m: 'ketik', on: 'q', val: 'pasang keramik', say: 'Ketik: pasang keramik', ok: (s) => /keramik/i.test(String(s.q)) }],
  },
  'rab-rekap': {
    s: { fee: false, ppn: false, pct: 10 }, c: [tog('fee', 'Jasa Kontraktor / Management Fee'), num('pct', 'Persen fee', 0, 20, 1, '%'), tog('ppn', 'PPN 11%')],
    v: (s) => { const t = rekap(s); return <Tbl y={24} rows={[['Subtotal', '', '', rp(t.sub)], [`Fee ${s.pct}%`, '', '', s.fee ? rp(t.fee) : '-'], ['PPN 11%', '', '', s.ppn ? rp(t.ppn) : '-'], ['GRAND TOTAL', '', '', rp(t.all)]]} hh={36} bg={['', s.fee ? 'y' : '', s.ppn ? 'y' : '', 'a']} />; },
    r: (s) => (s.ppn ? `PPN dihitung dari ${rp(rekap(s).sub + rekap(s).fee)}` : 'PPN belum dinyalakan'),
    t: [nyala('fee', 'Nyalakan fee.'), nyala('ppn', 'Nyalakan PPN. Dihitung dari subtotal ditambah fee.')],
  },
  'rab-nego': {
    s: { cut: 0, m: 'A' }, c: [pick('m', 'Cara', [['A', 'Cara A: harga item'], ['B', 'Cara B: satu baris']]), num('cut', 'Potongan', 0, 30, 5, 'jt')],
    v: (s) => { const c = N(s.cut); const a = s.m === 'A'; return <Tbl y={26} head={['Uraian', 'Modal', 'Harga', '']} rows={[['Dinding (margin besar)', '100 jt', `${a ? 140 - c : 140} jt`, a && c ? 'dipotong' : ''], ['Beton (margin tipis)', '95 jt', '100 jt', 'dikunci'], ...(a ? [] : [['Potongan khusus', '', `-${c} jt`, ''] as Cell]), ['Total', '195 jt', `${240 - c} jt`, '']]} hh={30} bg={a ? [c ? 'y' : '', 'r', 'a'] : ['', '', 'y', 'a']} />; },
    r: (s) => `Sisa margin ${45 - N(s.cut)} juta`, fig: 'm',
    t: [isi('cut', 20, 'Isi potongan 20 juta. Yang turun hanya item bermargin besar.'), pilih('m', 'B', 'Pilih Cara B. Harga item tetap, potongannya satu baris.')],
  },
  'rab-versi': {
    s: { n: 1, at: 0, h: 500, ok: false }, c: [btn('add', 'Tambah versi', (s) => ({ ...s, n: 2, at: 1 })), btn('ok', 'Setujui versi ini', (s) => ({ ...s, ok: s.at === 1 }))],
    v: (s) => <g>{Array.from({ length: N(s.n) }, (_, i) => <Hot key={i} id={`v${i}`} do={(p) => ({ ...p, at: i })}><Card x={24 + i * 142} y={40} w={128} h={84} t={i ? 'Setelah Nego' : 'Draf Awal'} s={i ? 'Rp. 480 jt' : 'Rp. 500 jt'} on={s.at === i} />{i === 1 && s.ok && <T x={230} y={114} s="✓ Disetujui" c={GREEN} b />}</Hot>)}<T x={160} y={164} s={`Daftar Proyek menampilkan: ${s.ok ? 'Setelah Nego' : s.at ? 'versi yang dikerjakan' : 'Draf Awal'}`} b size={9} /></g>,
    t: [tombol('add', 'Tambah versi. Isinya salinan dari versi yang dibuka.', (s) => s.n === 2), tombol('ok', 'Setujui versi baru. Setelah itu hanya bisa dibaca.', (s) => s.ok === true)],
  },
  'rab-banding': {
    s: { by: 'semua' }, c: [pick('by', 'Tampilkan', [['semua', 'Semua'], ['v', 'Volume'], ['h', 'Harga'], ['b', 'Baris baru']])],
    v: (s) => { const D: [string, Cell][] = [['v', ['Dinding bata ringan', '300', '320', '+ 3,2 jt']], ['h', ['Pengecatan', '55.000', '60.000', '+ 2,5 jt']], ['b', ['Kanopi carport', '-', 'baru', '+ 9 jt']]]; const l = D.filter((d) => s.by === 'semua' || d[0] === s.by); return <Tbl y={30} head={['Uraian', 'Lama', 'Baru', 'Selisih']} rows={l.map((d) => d[1])} hh={34} bg={l.map(() => 'r')} />; },
    t: [pilih('by', 'h', 'Lihat hanya yang harganya berubah.'), pilih('by', 'b', 'Lihat pekerjaan yang baru ada di versi baru.')],
  },
  'rab-unduh': {
    s: { k: 'tim' }, c: [pick('k', 'Dilihat oleh', [['tim', 'Tim (di aplikasi)'], ['klien', 'Klien (file unduhan)']])],
    v: (s) => <Tbl y={36} head={s.k === 'tim' ? ['Uraian', 'Harga', 'Modal', 'Margin'] : ['Uraian', 'Volume', 'Harga', 'Total']} rows={s.k === 'tim' ? [['Bata ringan', '160.000', '128.000', '20%'], ['Plafon gypsum', '105.000', '84.000', '20%']] : [['Bata ringan', '302 m2', '160.000', rp(4.832e7)], ['Plafon gypsum', '99 m2', '105.000', rp(1.0395e7)]]} hh={36} bg={s.k === 'tim' ? ['k', 'k'] : ['', '']} />,
    r: (s) => (s.k === 'tim' ? 'Modal dan margin hanya terlihat di dalam aplikasi' : 'File untuk klien tidak memuat modal dan margin'), fig: 'k',
    t: [pilih('k', 'klien', 'Lihat isi file yang diterima klien.')],
  },
  'rab-penawaran': {
    s: { a: 30, b: 40, c: 20 }, c: [num('a', 'Termin 1', 0, 100, 5, '%'), num('b', 'Termin 2', 0, 100, 5, '%'), num('c', 'Termin 3', 0, 100, 5, '%')],
    v: (s) => { const l = [N(s.a), N(s.b), N(s.c)]; const all = l[0] + l[1] + l[2]; let x = 20; return <g><T x={160} y={34} s="Termin pembayaran" b size={11} />{l.map((v, i) => { const x0 = x; x += v * 2.2; return <g key={i}><R x={x0} y={60} w={v * 2.2} h={40} f={['#fde68a', '#bfdbfe', '#bbf7d0'][i]} />{v > 8 && <T x={x0 + v * 1.1} y={84} s={`${v}%`} b />}</g>; })}<L d="M240 50V110" c={RED} dash="4 3" w={1.4} /><T x={240} y={124} s="100%" c={RED} b /><T x={160} y={160} s={all === 100 ? 'PDF bisa dibuat' : `Jumlah ${all}%, belum 100%`} c={all === 100 ? GREEN : RED} b size={11} /></g>; },
    t: [{ m: 'ketik', on: 'c', val: 30, say: 'Ubah termin 3 supaya jumlahnya tepat 100%.', ok: (s) => N(s.a) + N(s.b) + N(s.c) === 100 }],
  },
  'rab-tautan': {
    s: { a: 'Public' }, c: [pick('a', 'Izin tautan', ['Public', 'Limited', 'Restricted'])],
    v: (s) => { const ok = [s.a !== 'Restricted', s.a === 'Public']; return <g><Card x={110} y={20} w={100} h={46} t="Rumah 3D" s="tanpa harga" on />{['Klien yang diundang', 'Orang lain'].map((t, i) => <g key={t}><L d={`M160 66L${84 + i * 152} 118`} c={ok[i] ? GREEN : RED} w={2} dash={ok[i] ? undefined : '4 4'} /><Card x={22 + i * 152} y={118} w={124} h={48} t={t} s={ok[i] ? 'bisa membuka' : 'tertutup'} f={ok[i] ? '#dcfce7' : '#fee2e2'} /></g>)}</g>; },
    fig: 'a', t: [pilih('a', 'Limited', 'Pilih Limited. Hanya yang diundang bisa membuka.'), pilih('a', 'Restricted', 'Pilih Restricted. Semua tautan tertutup.')],
  },
  'rab-belanja': {
    s: { n: 100, c: 10 }, c: [num('n', 'Kebutuhan kabel', 10, 300, 10, 'm'), num('c', 'Cadangan', 0, 20, 5, '%')],
    v: (s) => { const k = Math.ceil(Number(((N(s.n) * (1 + N(s.c) / 100)) / 50).toFixed(6))); return <g><T x={160} y={34} s="Kabel NYM, 1 rol = 50 m" b size={11} />{Array.from({ length: k }, (_, i) => <g key={i}><circle cx={44 + (i % 6) * 46} cy={78 + Math.floor(i / 6) * 48} r={19} fill="#fde68a" stroke={INK} /><circle cx={44 + (i % 6) * 46} cy={78 + Math.floor(i / 6) * 48} r={7} fill="#fff" stroke={INK} /></g>)}</g>; },
    r: (s) => `${s.n} m + ${s.c}% = ${q(N(s.n) * (1 + N(s.c) / 100))} m, beli ${Math.ceil(Number(((N(s.n) * (1 + N(s.c) / 100)) / 50).toFixed(6)))} rol`,
    t: [isi('n', 200, 'Isi kebutuhan 200 m.'), isi('c', 0, 'Isi cadangan 0% dan lihat jumlah rolnya turun.')],
  },
  'rab-jadwal': {
    s: { l: 7, st: 0 }, c: [num('l', 'Lama pesan', 1, 21, 1, 'hari'), num('st', 'Stok gudang', 0, 40, 5, 'dus')],
    v: (s) => { const x = (d: number) => 24 + d * 9.4; return <g><L d="M24 80H306" w={2} />{[0, 10, 20, 28].map((d) => <g key={d}><L d={`M${x(d)} 76V84`} /><T x={x(d)} y={96} s={`${d + 1}`} size={7.5} /></g>)}<R x={x(21)} y={58} w={65} h={18} f="#bfdbfe" /><T x={x(24.5)} y={50} s="Fase Keramik" size={8} b /><L d={`M${x(21 - N(s.l))} 50V84`} c={RED} w={2} /><T x={x(21 - N(s.l))} y={42} s="Batas pesan" c={RED} b size={8.5} /><Tbl y={124} rows={[['Keramik 60x60', 'butuh 40 dus', '', `beli ${40 - N(s.st)} dus`]]} hh={30} bg={['y']} /></g>; },
    r: (s) => `Fase mulai tanggal 22, pesan paling lambat tanggal ${22 - N(s.l)}`,
    t: [isi('l', 14, 'Isi lama pesan 14 hari. Batasnya maju.'), isi('st', 15, 'Isi stok 15 dus. Yang dibeli berkurang.')],
  },
  'rab-budget': {
    s: { p: 50 }, c: [num('p', 'Material terpakai', 0, 130, 5, 'jt')],
    v: (s) => { const k = N(s.p) / 100; const [t, c] = k > 1 ? ['Lewat', RED] : k >= 0.8 ? ['Waspada', '#f59e0b'] : ['Aman', GREEN]; return <g><T x={20} y={44} s="Fase Dinding, modal Rp. 100 jt" a="start" b size={10} /><Meter x={20} y={64} w={280} v={k} c={c} /><L d="M244 56V84" c="#64748b" dash="3 3" /><T x={244} y={98} s="80%" size={8} /><T x={160} y={142} s={t} c={c} b size={18} /></g>; },
    r: (s) => `Terpakai ${s.p}% dari modal`, fig: [['Aman', { p: 50 }], ['Waspada', { p: 85 }], ['Lewat', { p: 110 }]],
    t: [isi('p', 85, 'Isi pemakaian 85 juta. Statusnya Waspada.'), isi('p', 110, 'Isi 110 juta. Statusnya Lewat.')],
  },
  'rab-addendum': {
    s: { t: 0, k: 0 }, c: [num('t', 'Pekerjaan tambah', 0, 50, 5, 'jt'), num('k', 'Pekerjaan kurang', 0, 50, 5, 'jt')],
    v: (s) => <Tbl y={26} rows={[['Kontrak awal', '', '', 'Rp. 500 jt'], ['Tambah: kanopi', '', '', `+ ${s.t} jt`], ['Kurang: pagar', '', '', `- ${s.k} jt`], ['Nilai kontrak baru', '', '', `Rp. ${500 + N(s.t) - N(s.k)} jt`]]} hh={36} bg={['', N(s.t) ? 'h' : '', N(s.k) ? 'r' : '', 'a']} />,
    r: () => 'Kontrak awal tidak pernah berubah',
    t: [isi('t', 25, 'Isi pekerjaan tambah 25 juta.'), isi('k', 10, 'Isi pekerjaan kurang 10 juta.')],
  },
  'rab-bagikan': {
    s: { i: 'lihat', x: 90, y: 90 }, c: [pick('i', 'Izin teman', [['lihat', 'Hanya lihat'], ['edit', 'Bisa edit']])],
    v: (s) => { const can = s.i === 'edit'; return <g><Room x={150} y={40} w={130} h={110} n="" /><T x={215} y={140} s="Ruang Tamu" size={9} b /><WinP x={190} y={40} w={46} /><Grab id="meja" x={N(s.x)} y={N(s.y)} at={(x, y, p) => (p.i === 'edit' ? { ...p, x: lim(x, 20, 290), y: lim(y, 30, 170) } : p)}><R x={N(s.x) - 16} y={N(s.y) - 10} w={32} h={20} f="#d6b48a" /><L d={`M${N(s.x) + 10} ${N(s.y) + 6}l12 5-5 2-2 5z`} c={BLUE} w={2} /><T x={N(s.x) + 34} y={N(s.y) + 24} s="Teman" c={BLUE} b /></Grab><T x={64} y={34} s={can ? 'Meja bisa digeser' : 'Meja tidak bisa digeser'} b size={8.5} c={can ? GREEN : RED} /></g>; },
    t: [pilih('i', 'edit', 'Ubah izin teman menjadi Bisa edit.'), seret('meja', [110, 10], 'Seret meja ke Ruang Tamu. Semua orang melihatnya langsung.', (s) => s.i === 'edit' && s.x > 155 && s.x < 275 && s.y > 45 && s.y < 145)],
  },
  'rab-akses': {
    s: { p: 'Public', o: 'Public' }, c: [pick('p', 'Akses proyek', ['Public', 'Limited', 'Restricted']), pick('o', 'Akses Pemilik Rumah', ['Public', 'Limited', 'Restricted'])],
    v: (s) => { const L3 = ['Public', 'Limited', 'Restricted']; const m = Math.max(L3.indexOf(s.p), L3.indexOf(s.o)); return <g><T x={160} y={36} s={`Yang berlaku: ${L3[m]}`} b size={12} />{[['Admin', true], ['Staff diundang', m < 2], ['Staff lain', m < 1]].map(([t, ok], i) => <Card key={String(t)} x={14 + i * 99} y={64} w={92} h={76} t={String(t)} s={ok ? 'bisa membuka' : 'tidak terlihat'} f={ok ? '#dcfce7' : '#fee2e2'} />)}</g>; },
    t: [pilih('o', 'Limited', 'Ubah akses Pemilik Rumah menjadi Limited. Yang paling ketat berlaku.'), pilih('p', 'Restricted', 'Ubah akses proyek menjadi Restricted.')],
  },
  'rab-role': {
    s: { r: 'Admin' }, c: [pick('r', 'Akun', ['Admin', 'Staff RaB.Ku', 'Staff KasKu', 'Mandor'])],
    v: (s) => { const M: Record<string, string> = { Admin: 'RGK', 'Staff RaB.Ku': 'R', 'Staff KasKu': 'K', Mandor: 'G' }; return <g>{[['R', 'RaB.Ku'], ['G', 'GudanKu'], ['K', 'KasKu']].map(([k, t], i) => <Card key={k} x={14 + i * 99} y={54} w={92} h={86} t={t} s={has(M[s.r], k) ? 'terbuka' : 'tertutup'} f={has(M[s.r], k) ? '#dcfce7' : '#f1f5f9'} />)}</g>; },
    t: [pilih('r', 'Staff RaB.Ku', 'Pilih Staff RaB.Ku. Hanya RaB.Ku yang terbuka.'), pilih('r', 'Mandor', 'Pilih Mandor.')],
  },
  'rab-tampilan': {
    s: { d: false, z: 100 }, c: [tog('d', 'Mode malam'), num('z', 'Skala UI', 75, 100, 5, '%')],
    v: (s) => { const k = N(s.z) / 100; const [bg, fg, cd] = s.d ? ['#18181b', '#fafafa', '#27272a'] : ['#f8fafc', '#18181b', '#fff']; return <g><R x={20} y={16} w={280} h={164} f={bg} rx={6} /><R x={20} y={16} w={38 * k} h={164} f="#141414" rx={6} />{[0, 1, 2, 3].map((i) => <g key={i}><R x={20 + 50 * k} y={28 + i * 40 * k} w={270 - 50 * k} h={32 * k} f={cd} c="#94a3b8" rx={4} /><T x={20 + 60 * k} y={28 + i * 40 * k + 20 * k} s="Pekerjaan dinding" size={10 * k} c={fg} a="start" b /></g>)}</g>; },
    fig: [['Siang', { d: false }], ['Malam', { d: true }]],
    t: [nyala('d', 'Nyalakan mode malam.'), isi('z', 80, 'Isi skala UI 80%. Lebih banyak isi yang muat.')],
  },
  'rab-master': {
    s: { k: 20 }, c: [num('k', 'Ukuran kolom K1 di Master', 15, 40, 5, 'cm')],
    v: (s) => { const w = N(s.k) * 0.7; return <g>{['Rumah A', 'Rumah B'].map((t, i) => <g key={t}><Room x={28 + i * 148} y={46} w={112} h={94} n={t} />{[[0, 0], [112, 0], [0, 94], [112, 94]].map(([a, b], j) => <R key={j} x={28 + i * 148 + a - w / 2} y={46 + b - w / 2} w={w} h={w} f={CON} />)}</g>)}</g>; },
    r: (s) => `K1 = ${s.k} × ${s.k} cm saat templatenya dipakai di denah`,
    t: [isi('k', 30, 'Ubah ukuran K1 menjadi 30 cm.')],
  },
  'rab-offline': {
    s: { on: true, n: 0, sent: 0 }, c: [tog('on', 'Internet')],
    v: (s) => <g><Card x={24} y={56} w={110} h={76} t="Perangkat Anda" s={`${s.n} perubahan`} on /><Card x={186} y={56} w={110} h={76} t="Server" s={`${s.on ? s.n : s.sent} perubahan`} f={s.on ? '#dcfce7' : '#f1f5f9'} /><L d="M136 94H184" c={s.on ? GREEN : RED} w={3} dash={s.on ? undefined : '5 5'} /><Btn id="ubah" x={34} y={146} w={90} t="Ubah volume" do={(p) => ({ ...p, n: N(p.n) + 1, sent: p.on ? N(p.n) + 1 : p.sent })} /></g>,
    r: (s) => (s.on ? 'Online: semua perubahan terkirim' : `Offline: ${N(s.n) - N(s.sent)} perubahan menunggu di perangkat`),
    t: [nyala('on', 'Matikan internet.', false), klik('ubah', 'Klik Ubah volume dua kali.', (s) => !s.on && N(s.n) - N(s.sent) >= 2), nyala('on', 'Nyalakan internet. Perubahannya terkirim.')],
  },
};
