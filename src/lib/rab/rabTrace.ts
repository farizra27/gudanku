/**
 * Foto / PDF denah → dinding, pintu & jendela (24 Des 2026), dihitung di perangkat sendiri (gambar tidak dikirim ke mana pun).
 *
 * Alur: luruskan (4 sudut) → hitam-putih yang tahan bayangan → skala dari 2 titik → bidang dinding (garis tebal, garis
 * ganda, atau garis tunggal) → celah dinding ditutup (pintu / jendela) → daerah kosong tertutup = ruangan → DxfData,
 * lalu memakai pencari ruangan & layar tinjau Import DXF yang sudah ada (rabDxfImport.ts).
 *
 * Koordinat di sini: piksel gambar kerja (y ke bawah). px = piksel per meter.
 */
import type { DxfData, DxfSeg, DxfText } from './rabDxfImport';
import type { Pt } from './rabGeom';

export interface Gray {
  w: number;
  h: number;
  d: Uint8Array;
}
export interface TraceOpening {
  a: Pt;
  b: Pt;
  kind: 'PINTU' | 'JENDELA';
}
/** Garis buatan pengguna: menutup celah / menambah dinding, atau menghapus dinding yang salah baca. */
export interface TraceFix {
  id: string;
  kind: 'TAMBAH' | 'HAPUS';
  a: Pt;
  b: Pt;
}
export type WallStyle = 'AUTO' | 'TEBAL' | 'GANDA' | 'TUNGGAL';
export interface WallMask {
  w: number;
  h: number;
  /** 1 = dinding. */
  m: Uint8Array;
  /** Tebal dinding yang paling umum (piksel). */
  t: number;
  style: Exclude<WallStyle, 'AUTO'>;
  /** Garis tipis lain (jiplakan). */
  thin: [number, number, number, number][];
  /** Jendela yang tergambar sebagai garis kaca di antara dua muka dinding. */
  glass: TraceOpening[];
}
export interface TraceResult {
  /** Poligon ruangan di as dinding (piksel). */
  rooms: Pt[][];
  openings: TraceOpening[];
}

// ---------- Gambar ----------

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const d = new Uint8Array(w * h);
  for (let i = 0, k = 0; i < d.length; i++, k += 4) {
    const a = rgba[k + 3] / 255;
    d[i] = (0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2]) * a + 255 * (1 - a);
  }
  return { w, h, d };
}

/** Matriks 3×3 yang memetakan kotak w × h ke segi empat q (kiri-atas, kanan-atas, kanan-bawah, kiri-bawah). */
export function quadMap(w: number, h: number, q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const sx = p0[0] - p1[0] + p2[0] - p3[0];
  const sy = p0[1] - p1[1] + p2[1] - p3[1];
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  return [(p1[0] - p0[0] + g * p1[0]) / w, (p3[0] - p0[0] + k * p3[0]) / h, p0[0], (p1[1] - p0[1] + g * p1[1]) / w, (p3[1] - p0[1] + k * p3[1]) / h, p0[1], g / w, k / h, 1];
}

/** Tarik isi segi empat q jadi kotak w × h (bilinear). ch = 1 (abu-abu) atau 4 (RGBA). */
export function warp<T extends Uint8Array | Uint8ClampedArray>(src: T, sw: number, sh: number, ch: 1 | 4, q: Pt[], w: number, h: number): T {
  const m = quadMap(w, h, q);
  const out = new (src.constructor as new (n: number) => T)(w * h * ch);
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o += ch) {
      const z = m[6] * (x + 0.5) + m[7] * (y + 0.5) + 1;
      const u = Math.min(sw - 1.001, Math.max(0, (m[0] * (x + 0.5) + m[1] * (y + 0.5) + m[2]) / z - 0.5));
      const v = Math.min(sh - 1.001, Math.max(0, (m[3] * (x + 0.5) + m[4] * (y + 0.5) + m[5]) / z - 0.5));
      const x0 = u | 0;
      const y0 = v | 0;
      const fx = u - x0;
      const fy = v - y0;
      const i = (y0 * sw + x0) * ch;
      const j = i + sw * ch;
      for (let c = 0; c < ch; c++) out[o + c] = (src[i + c] * (1 - fx) + src[i + ch + c] * fx) * (1 - fy) + (src[j + c] * (1 - fx) + src[j + ch + c] * fx) * fy;
    }
  return out;
}

/** Hitam-putih: gelap dibanding sekitarnya, jadi bayangan & kertas kekuningan tidak ikut terbaca. 1 = tinta. */
export function binarize(g: Gray): Uint8Array {
  const { w, h, d } = g;
  const R = Math.max(20, Math.round(Math.min(w, h) / 14));
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += d[y * w + x];
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(w, x + R + 1);
      const mean = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = d[y * w + x];
      if (v < mean * 0.84 && mean - v > 14) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Kemiringan gambar (derajat, −4…4): putaran yang membuat tinta paling berkumpul di baris & kolom. */
export function skewAngle(bin: Uint8Array, w: number, h: number): number {
  const xs: number[] = [];
  const ys: number[] = [];
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 400000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (bin[y * w + x]) xs.push(x - w / 2), ys.push(y - h / 2);
  if (xs.length < 200) return 0;
  const D = Math.ceil(Math.hypot(w, h)) + 4;
  const score = (deg: number) => {
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    const A = new Float64Array(D);
    const B = new Float64Array(D);
    for (let i = 0; i < xs.length; i++) {
      A[(ys[i] * c - xs[i] * s + D / 2) | 0]++;
      B[(xs[i] * c + ys[i] * s + D / 2) | 0]++;
    }
    let v = 0;
    for (let i = 0; i < D; i++) v += A[i] * A[i] + B[i] * B[i];
    return v;
  };
  let best = 0;
  let bv = score(0) * 1.002;
  for (const [span, st] of [[4, 0.5], [0.4, 0.1]] as const) {
    const mid = best;
    for (let a = mid - span; a <= mid + span + 1e-9; a += st) {
      const v = score(a);
      if (v > bv) {
        bv = v;
        best = a;
      }
    }
  }
  return Math.round(best * 100) / 100;
}

// ---------- Garis ----------

interface Bar {
  /** Tengah garis (y untuk mendatar, x untuk tegak). */
  c: number;
  a: number;
  b: number;
  t: number;
}

/** Garis mendatar (tebal berapa pun) sepanjang ≥ minLen. Untuk garis tegak, kirim gambar yang sudah ditukar sumbunya. */
function bars(bin: Uint8Array, w: number, h: number, minLen: number): Bar[] {
  const M = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = -1;
    let last = -9;
    const end = () => {
      if (s >= 0 && last - s + 1 >= minLen) M.fill(1, y * w + s, y * w + last + 1);
      s = -1;
    };
    for (let x = 0; x < w; x++)
      if (bin[y * w + x]) {
        if (x - last > 2) {
          end();
          s = x;
        }
        last = x;
      }
    end();
  }
  type Ch = { x0: number; x1: number; c: number; t: number; cs: number; ts: number[] };
  let act: Ch[] = [];
  const done: Ch[] = [];
  for (let x = 0; x < w; x++) {
    const runs: [number, number][] = [];
    for (let y = 0; y < h; y++)
      if (M[y * w + x]) {
        const y0 = y;
        while (y < h && M[y * w + x]) y++;
        runs.push([y0, y]);
      }
    const next: Ch[] = [];
    const used = new Set<Ch>();
    for (const [y0, y1] of runs) {
      const t = y1 - y0;
      const c = (y0 + y1) / 2;
      const hit = act.find((q) => !used.has(q) && Math.abs(q.c - c) <= 1.6 && Math.abs(q.t - t) <= Math.max(2, 0.35 * q.t));
      if (hit) {
        used.add(hit);
        hit.x1 = x + 1;
        hit.c = c;
        hit.t = hit.t * 0.8 + t * 0.2;
        hit.cs += c;
        hit.ts.push(t);
        next.push(hit);
      } else next.push({ x0: x, x1: x + 1, c, t, cs: c, ts: [t] });
    }
    for (const q of act) if (!used.has(q)) done.push(q);
    act = next;
  }
  done.push(...act);
  const out = done
    .filter((q) => q.x1 - q.x0 >= Math.max(4, minLen * 0.3))
    .map((q): Bar => ({ c: q.cs / q.ts.length, a: q.x0, b: q.x1, t: q.ts.sort((m, n) => m - n)[q.ts.length >> 1] }));
  // Sambung potongan segaris (persilangan, huruf yang menempel).
  out.sort((p, q) => p.a - q.a);
  const join: Bar[] = [];
  for (const q of out) {
    const p = join.find((k) => Math.abs(k.c - q.c) <= 2 && q.a - k.b <= minLen * 0.35 && q.a >= k.b - 2 && Math.abs(k.t - q.t) <= Math.max(2, 0.4 * k.t));
    if (p) {
      const lp = p.b - p.a;
      const lq = q.b - q.a;
      p.c = (p.c * lp + q.c * lq) / (lp + lq);
      p.t = (p.t * lp + q.t * lq) / (lp + lq);
      p.b = Math.max(p.b, q.b);
    } else join.push({ ...q });
  }
  return join.filter((q) => q.b - q.a >= minLen * 0.6);
}

function transpose(bin: Uint8Array, w: number, h: number): Uint8Array {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = bin[y * w + x];
  return o;
}

const over = (p: Pick<Bar, 'a' | 'b'>, q: Pick<Bar, 'a' | 'b'>) => Math.min(p.b, q.b) - Math.max(p.a, q.a);

/** Pasangan garis tipis sejauh tebal dinding = dinding garis ganda. Deret garis berjarak sama (anak tangga, keramik) dibuang. */
function pairs(thin: Bar[], px: number): Bar[] {
  const s = [...thin].sort((p, q) => p.c - q.c);
  const near = s.map((p, i) => {
    for (let j = i + 1; j < s.length; j++) {
      const d = s[j].c - p.c;
      if (d > 0.4 * px) return null;
      if (d > 0.03 * px && over(p, s[j]) >= 0.6 * Math.min(p.b - p.a, s[j].b - s[j].a)) return { j, d };
    }
    return null;
  });
  const series = new Set<number>();
  for (let i = 0; i < s.length; i++) {
    const chain = [i];
    let k = near[i];
    const d0 = k?.d ?? 0;
    if (d0 < 0.16 * px) continue;
    while (k && Math.abs(k.d - d0) <= 0.18 * d0) {
      chain.push(k.j);
      k = near[k.j];
    }
    if (chain.length >= 4) chain.forEach((q) => series.add(q));
  }
  // Jarak pasangan yang paling umum = tebal dinding; garis ukuran di luar dinding lebih jauh, jadi tidak ikut.
  const hist = new Map<number, number>();
  const bin = Math.max(1, 0.01 * px);
  for (let i = 0; i < s.length; i++) {
    if (series.has(i)) continue;
    for (let j = i + 1; j < s.length && s[j].c - s[i].c <= 0.32 * px; j++) {
      const d = s[j].c - s[i].c;
      const o = over(s[i], s[j]);
      if (d < 0.07 * px || series.has(j) || o < 0.25 * px) continue;
      for (const e of [-1, 0, 1]) hist.set(Math.round(d / bin) + e, (hist.get(Math.round(d / bin) + e) ?? 0) + o * (e ? 0.5 : 1));
    }
  }
  const mode = [...hist.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  const cap = mode ? Math.min(0.32 * px, 1.6 * mode[0] * bin) : 0;
  const out: Bar[] = [];
  for (let i = 0; i < s.length; i++) {
    if (series.has(i)) continue;
    // Muka seberang = garis terjauh yang masih setebal dinding (garis di antaranya = kaca jendela).
    let free: [number, number][] = [[s[i].a, s[i].b]];
    const cand = [];
    for (let j = i + 1; j < s.length; j++) {
      const d = s[j].c - s[i].c;
      if (d > cap) break;
      if (d >= 0.07 * px && !series.has(j) && over(s[i], s[j]) >= 0.25 * px) cand.push(j);
    }
    for (const j of cand.reverse()) {
      const nf: [number, number][] = [];
      for (const [a, b] of free) {
        const p = Math.max(a, s[j].a);
        const q = Math.min(b, s[j].b);
        if (q - p >= 0.25 * px) {
          out.push({ c: (s[i].c + s[j].c) / 2, a: p, b: q, t: s[j].c - s[i].c });
          if (p - a > 2) nf.push([a, p]);
          if (b - q > 2) nf.push([q, b]);
        } else nf.push([a, b]);
      }
      free = nf;
    }
  }
  // Garis tengah kaca juga berpasangan dengan muka dinding: buang yang di dalam pasangan yang lebih tebal.
  return out.filter((p) => !out.some((q) => q !== p && q.t > p.t + 1 && Math.abs(q.c - p.c) < q.t / 2 && over(p, q) >= 0.8 * (p.b - p.a)));
}

// ---------- Bidang dinding ----------

/** Buka (erosi lalu dilasi) dengan persegi k×k: garis lebih tipis dari k hilang. */
function open(bin: Uint8Array, w: number, h: number, k: number): Uint8Array {
  const D = new Uint16Array(w * h);
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      D[i] = bin[i] ? 1 + Math.min(x ? D[i - 1] : 0, y ? D[i - w] : 0, x && y ? D[i - w - 1] : 0) : 0;
    }
  // D ≥ k di (x, y) = persegi k×k berujung di sini seluruhnya tinta → tandai persegi itu (lewat jumlah kumulatif).
  const S = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (D[y * w + x] >= k) {
        S[(y - k + 1) * (w + 1) + x - k + 1]++;
        S[(y - k + 1) * (w + 1) + x + 1]--;
        S[(y + 1) * (w + 1) + x - k + 1]--;
        S[(y + 1) * (w + 1) + x + 1]++;
      }
  for (let y = 0; y <= h; y++) for (let x = 1; x <= w; x++) S[y * (w + 1) + x] += S[y * (w + 1) + x - 1];
  for (let y = 1; y <= h; y++) for (let x = 0; x <= w; x++) S[y * (w + 1) + x] += S[(y - 1) * (w + 1) + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (S[y * (w + 1) + x] > 0) o[y * w + x] = 1;
  return o;
}

/** Beri nomor tiap gumpalan (4 arah) bernilai v; kembalikan nomor per piksel & ukuran tiap gumpalan. */
function label(m: Uint8Array, w: number, h: number, v: 0 | 1) {
  const id = new Int32Array(w * h);
  const box: { n: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  const st = new Int32Array(w * h);
  for (let i0 = 0; i0 < m.length; i0++) {
    if (id[i0] || m[i0] !== v) continue;
    const k = box.length + 1;
    const b = { n: 0, x0: w, y0: h, x1: 0, y1: 0 };
    let top = 0;
    st[top++] = i0;
    id[i0] = k;
    while (top) {
      const i = st[--top];
      const x = i % w;
      const y = (i / w) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      if (x && !id[i - 1] && m[i - 1] === v) (id[i - 1] = k), (st[top++] = i - 1);
      if (x < w - 1 && !id[i + 1] && m[i + 1] === v) (id[i + 1] = k), (st[top++] = i + 1);
      if (y && !id[i - w] && m[i - w] === v) (id[i - w] = k), (st[top++] = i - w);
      if (y < h - 1 && !id[i + w] && m[i + w] === v) (id[i + w] = k), (st[top++] = i + w);
    }
    box.push(b);
  }
  return { id, box };
}

export function wallMask(bin: Uint8Array, w: number, h: number, px: number, style: WallStyle = 'AUTO'): WallMask {
  const minLen = Math.max(8, 0.32 * px);
  const H = bars(bin, w, h, minLen);
  const V = bars(transpose(bin, w, h), h, w, minLen);
  const thickMin = Math.max(0.07 * px, 4);
  const thick = (l: Bar[]) => l.filter((q) => q.t >= thickMin && q.t <= 0.6 * px);
  const thin = (l: Bar[]) => l.filter((q) => q.t < thickMin);
  const sum = (l: Bar[]) => l.reduce((a, q) => a + q.b - q.a, 0);
  const PH = pairs(thin(H), px);
  const PV = pairs(thin(V), px);
  const lt = sum(thick(H)) + sum(thick(V));
  const lp = sum(PH) + sum(PV);
  const use: Exclude<WallStyle, 'AUTO'> = style !== 'AUTO' ? style : lt >= 0.6 * lp && lt > 5 * px ? 'TEBAL' : lp > 6 * px ? 'GANDA' : 'TUNGGAL';
  let m: Uint8Array;
  let ts: Bar[];
  const box = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, Math.round(y1)); y++) m.fill(1, y * w + Math.max(0, Math.round(x0)), y * w + Math.min(w, Math.round(x1)));
  };
  if (use === 'TUNGGAL') {
    m = new Uint8Array(w * h);
    const long = (l: Bar[]) => l.filter((q) => q.b - q.a >= 0.7 * px);
    for (const q of long(H)) box(q.a, q.b, q.c - Math.max(3, 0.05 * px, q.t / 2), q.c + Math.max(3, 0.05 * px, q.t / 2));
    for (const q of long(V)) box(q.c - Math.max(3, 0.05 * px, q.t / 2), q.c + Math.max(3, 0.05 * px, q.t / 2), q.a, q.b);
    ts = [...long(H), ...long(V)];
  } else {
    m = open(bin, w, h, Math.max(3, Math.round(thickMin * 0.8)));
    ts = [...thick(H), ...thick(V)];
    if (use === 'GANDA') {
      for (const q of PH) box(q.a - 1, q.b + 1, q.c - q.t / 2 - 1, q.c + q.t / 2 + 1);
      for (const q of PV) box(q.c - q.t / 2 - 1, q.c + q.t / 2 + 1, q.a - 1, q.b + 1);
      ts = [...PH, ...PV];
    }
  }
  const glass: TraceOpening[] = [];
  if (use === 'GANDA')
    for (const [P, T, v] of [[PH, thin(H), false], [PV, thin(V), true]] as const)
      for (const g of T) {
        const L = g.b - g.a;
        if (L < 0.35 * px || L > 3.2 * px) continue;
        if (!P.some((q) => Math.abs(q.c - g.c) < 0.3 * q.t && over(q, g) >= 0.8 * L)) continue;
        if (glass.some((o) => (v ? Math.abs(o.a[0] - g.c) : Math.abs(o.a[1] - g.c)) < 0.3 * px && over({ a: v ? o.a[1] : o.a[0], b: v ? o.b[1] : o.b[0] }, g) > 0.3 * L && Math.abs(o.b[1] - o.a[1]) > Math.abs(o.b[0] - o.a[0]) === v)) continue;
        glass.push(v ? { a: [g.c, g.a], b: [g.c, g.b], kind: 'JENDELA' } : { a: [g.a, g.c], b: [g.b, g.c], kind: 'JENDELA' });
      }
  // Huruf tebal, panah & simbol kecil bukan dinding.
  const L = label(m, w, h, 1);
  const tt = ts.map((q) => q.t).sort((a, b) => a - b);
  const edge = new Float64Array(L.box.length);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (m[i] && (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w])) edge[L.id[i] - 1]++;
    }
  const small = L.box.map((b, k) => {
    const bw = b.x1 - b.x0 + 1;
    const bh = b.y1 - b.y0 + 1;
    // Tiang / potongan dinding di antara dua bukaan: kotak padat setebal dinding.
    const pier = Math.max(bw, bh) >= 0.15 * px && b.n >= 0.82 * bw * bh && Math.min(bw, bh) >= 0.7 * (tt[tt.length >> 1] ?? thickMin);
    if (Math.max(bw, bh) < px) return !pier;
    // Tulisan yang hurufnya menyatu: panjang, tetapi goresannya tipis.
    return Math.max(bw, bh) < 3.5 * px && b.n < 0.8 * bw * bh && (2 * b.n) / (edge[k] || 1) < 1.8 * thickMin;
  });
  for (let i = 0; i < m.length; i++) if (L.id[i] && small[L.id[i] - 1]) m[i] = 0;
  return { w, h, m, t: tt[tt.length >> 1] ?? 0.12 * px, style: use, glass, thin: [...thin(H).map((q): [number, number, number, number] => [q.a, q.c, q.b, q.c]), ...thin(V).map((q): [number, number, number, number] => [q.c, q.a, q.c, q.b])] };
}

// ---------- Celah → bukaan ----------

interface Gap {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Celah mendatar di dinding mendatar: baris-baris kosong yang diapit dinding dengan kedua tepi yang sama, setebal dinding. */
function gapsH(m: Uint8Array, w: number, h: number, px: number, minT: number): Gap[] {
  const max = 3.2 * px;
  const min = 2;
  type A = { x0: number; x1: number; y0: number; y1: number; sx: number; ex: number; n: number };
  let act: A[] = [];
  const done: A[] = [];
  for (let y = 0; y < h; y++) {
    const next: A[] = [];
    let last = -1;
    for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      const L = x - last - 1;
      if (last >= 0 && L >= min && L <= max) {
        const x0 = last + 1;
        const p = act.find((q) => Math.abs(q.x0 - x0) <= 2 && Math.abs(q.x1 - x) <= 2);
        if (p) {
          act.splice(act.indexOf(p), 1);
          next.push({ x0, x1: x, y0: p.y0, y1: y + 1, sx: p.sx + x0, ex: p.ex + x, n: p.n + 1 });
        } else next.push({ x0, x1: x, y0: y, y1: y + 1, sx: x0, ex: x, n: 1 });
      }
      last = x;
    }
    done.push(...act);
    act = next;
  }
  done.push(...act);
  const cover = (y: number, x0: number, x1: number) => {
    if (y < 0 || y >= h) return 0;
    let n = 0;
    for (let x = x0; x < x1; x++) n += m[y * w + x];
    return n / (x1 - x0);
  };
  /** Panjang dinding searah celah, mulai dari tepinya. */
  const arm = (x: number, d: 1 | -1, y: number, T: number) => {
    let n = 0;
    const x0 = x;
    while (x >= 0 && x < w && m[y * w + x]) (n++, (x += d));
    if (n < 0.22 * px) return 0;
    // Setebal dinding di situ (bukan bidang padat).
    const k = Math.round(x0 + d * Math.min(0.14 * px, n / 2));
    let up = y;
    let dn = y;
    while (up >= 0 && m[up * w + k]) up--;
    while (dn < h && m[dn * w + k]) dn++;
    return dn - up - 1 <= Math.max(0.12 * px, 2.2 * T) ? n : 0;
  };
  return done
    .filter((q) => q.n >= Math.max(3, minT) && q.n <= 0.62 * px)
    .map((q) => ({ x0: Math.round(q.sx / q.n), x1: Math.round(q.ex / q.n), y0: q.y0, y1: q.y1 }))
    .filter((g) => {
      // Celah sejati terbuka ke dua ruang di atas & bawahnya, dan sedikitnya satu tepinya ujung dinding (bukan panah / tonjolan).
      const pad = Math.max(2, Math.round(0.05 * px));
      if (cover(g.y0 - pad, g.x0, g.x1) > 0.4 || cover(g.y1 + pad - 1, g.x0, g.x1) > 0.4) return false;
      const y = (g.y0 + g.y1) >> 1;
      return arm(g.x0 - 1, -1, y, g.y1 - g.y0) + arm(g.x1, 1, y, g.y1 - g.y0) > 0;
    });
}

/** Ada busur ayunan daun (seperempat lingkaran berpusat di salah satu tepi celah)? Tetap pintu walau dilintasi garis lain. */
function swing(bin: Uint8Array, w: number, h: number, g: Gap): boolean {
  const L = g.x1 - g.x0;
  const ink = (x: number, y: number) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && x + i < w && y + j >= 0 && y + j < h && bin[(y + j) * w + x + i]) return true;
    return false;
  };
  for (const cy of [g.y0, (g.y0 + g.y1) / 2, g.y1])
    for (const left of [true, false])
      for (const up of [-1, 1])
        for (let r = L * 0.86; r <= L * 1.1; r += 1) {
          let n = 0;
          for (let k = 0; k < 24; k++) {
            const t = ((15 + k * 2.6) * Math.PI) / 180;
            if (ink(Math.round(left ? g.x0 + r * Math.cos(t) : g.x1 - r * Math.cos(t)), Math.round(cy + up * r * Math.sin(t)))) n++;
          }
          if (n >= 20) return true;
        }
  return false;
}

/** Jenis celah: garis menerus searah dinding = jendela; daun / busur di sampingnya = pintu; null = lubang terbuka. */
function judge(bin: Uint8Array, w: number, h: number, g: Gap, px: number): 'PINTU' | 'JENDELA' | null {
  const L = g.x1 - g.x0;
  const pad = Math.max(2, 0.04 * px);
  const row = (y: number) => {
    let n = 0;
    let k = 0;
    for (let x = g.x0 + (L * 0.08 | 0); x < g.x1 - L * 0.08; x++, k++) if ((y > 0 && bin[(y - 1) * w + x]) || bin[y * w + x] || (y < h - 1 && bin[(y + 1) * w + x])) n++;
    return k ? n / k : 0;
  };
  if (L >= 0.5 * px && L <= 1.4 * px && swing(bin, w, h, g)) return 'PINTU';
  for (let y = Math.max(0, Math.floor(g.y0 - pad)); y < Math.min(h, g.y1 + pad); y++) if (row(y) >= 0.86) return 'JENDELA';
  if (L < 0.5 * px || L > 1.9 * px) return null;
  let side = 0;
  for (const up of [true, false]) {
    let n = 0;
    for (let s = pad + 1; s < L * 0.95; s++) {
      const y = Math.round(up ? g.y0 - s : g.y1 + s);
      if (y < 0 || y >= h) break;
      for (let x = g.x0; x < g.x1; x++) n += bin[y * w + x];
    }
    side = Math.max(side, n / L);
  }
  return side >= 0.9 || L <= 1.1 * px ? 'PINTU' : null;
}

function line(m: Uint8Array, w: number, h: number, a: Pt, b: Pt, t: number, v: 0 | 1) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const r = Math.max(1, t / 2);
  for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r)); y <= Math.min(h - 1, Math.max(a[1], b[1]) + r); y++)
    for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r)); x <= Math.min(w - 1, Math.max(a[0], b[0]) + r); x++) {
      const s = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L;
      if (s < -r || s > L + r) continue;
      if (Math.abs((y - a[1]) * (b[0] - a[0]) - (x - a[0]) * (b[1] - a[1])) / L <= r) m[y * w + x] = v;
    }
}

// ---------- Ruangan ----------

/** Tepi gumpalan nomor k sebagai poligon (searah jarum jam di layar), di sudut piksel. */
function outline(id: Int32Array, w: number, h: number, k: number, x0: number, y0: number): Pt[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && id[y * w + x] === k;
  let sx = x0;
  while (!at(sx, y0)) sx++;
  const P: Pt[] = [];
  let x = sx;
  let y = y0;
  let d = 0; // 0 kanan, 1 bawah, 2 kiri, 3 atas; isi di sebelah kanan arah jalan
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  let guard = 4 * w * h;
  do {
    P.push([x, y]);
    x += DX[d];
    y += DY[d];
    const R = [at(x, y), at(x - 1, y), at(x - 1, y - 1), at(x, y - 1)]; // kanan-bawah, kiri-bawah, kiri-atas, kanan-atas
    // sel di kanan depan & kiri depan menurut arah d
    const fr = [R[0], R[1], R[2], R[3]][d];
    const fl = [R[3], R[0], R[1], R[2]][d];
    if (fl) d = (d + 3) % 4;
    else if (!fr) d = (d + 1) % 4;
  } while ((x !== sx || y !== y0) && guard-- > 0);
  return P;
}

/** Tepi daerah k setelah tonjolan sempit (kepala panah, sekat tipis) di dalamnya diisi. */
function regionOutline(id: Int32Array, w: number, h: number, k: number, b: { x0: number; y0: number; x1: number; y1: number }, r: number): Pt[] {
  const p = r + 2;
  const cw = b.x1 - b.x0 + 1 + 2 * p;
  const ch = b.y1 - b.y0 + 1 + 2 * p;
  const inv = new Uint8Array(cw * ch).fill(1);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (id[y * w + x] === k) inv[(y - b.y0 + p) * cw + x - b.x0 + p] = 0;
  const o = open(inv, cw, ch, r);
  for (let i = 0; i < o.length; i++) o[i] ^= 1;
  // Gumpalan terbesar saja.
  const L = label(o, cw, ch, 1);
  let j = 0;
  L.box.forEach((q, i) => {
    if (q.n > L.box[j].n) j = i;
  });
  return outline(L.id, cw, ch, j + 1, L.box[j].x0, L.box[j].y0).map(([x, y]): Pt => [x + b.x0 - p, y + b.y0 - p]);
}

function dp(p: Pt[], eps: number): number[] {
  const keep = new Set([0, p.length - 1]);
  const st: [number, number][] = [[0, p.length - 1]];
  while (st.length) {
    const [i, j] = st.pop()!;
    let bd = 0;
    let bk = -1;
    const L = Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
    for (let k = i + 1; k < j; k++) {
      const d = L < 1e-6 ? Math.hypot(p[k][0] - p[i][0], p[k][1] - p[i][1]) : Math.abs((p[k][1] - p[i][1]) * (p[j][0] - p[i][0]) - (p[k][0] - p[i][0]) * (p[j][1] - p[i][1])) / L;
      if (d > bd) {
        bd = d;
        bk = k;
      }
    }
    if (bd > eps) {
      keep.add(bk);
      st.push([i, bk], [bk, j]);
    }
  }
  return [...keep].sort((a, b) => a - b);
}

/** Sisi ruangan: 'H' (y = c), 'V' (x = c), atau 'D' miring (titik p + arah u). */
interface Edge {
  k: 'H' | 'V' | 'D';
  /** Titik awal sisi di gambar. */
  s: Pt;
  c: number;
  p: Pt;
  u: Pt;
  len: number;
  lo: number;
  hi: number;
}

function edgesOf(P: Pt[], px: number): Edge[] {
  // Mulai dari titik terjauh dari pusat (pasti sudut), supaya awal poligon tidak di tengah sisi.
  const cx = P.reduce((a, p) => a + p[0], 0) / P.length;
  const cy = P.reduce((a, p) => a + p[1], 0) / P.length;
  let s = 0;
  P.forEach((p, i) => {
    if (Math.hypot(p[0] - cx, p[1] - cy) > Math.hypot(P[s][0] - cx, P[s][1] - cy)) s = i;
  });
  const Q = [...P.slice(s), ...P.slice(0, s)];
  Q.push(Q[0]);
  const ix = dp(Q, Math.max(2, 0.1 * px));
  const out: Edge[] = [];
  for (let i = 0; i + 1 < ix.length; i++) {
    const a = Q[ix[i]];
    const b = Q[ix[i + 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = Math.abs(b[0] - a[0]);
    const dy = Math.abs(b[1] - a[1]);
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const k = dy <= Math.max(0.12 * dx, dx > 0.4 * px ? 0.07 * px : Math.min(0.045 * px, dx * 0.5)) ? 'H' : dx <= Math.max(0.12 * dy, dy > 0.4 * px ? 0.07 * px : Math.min(0.045 * px, dy * 0.5)) ? 'V' : 'D';
    const mid = Q.slice(ix[i], ix[i + 1] + 1);
    const med = (v: number[]) => v.sort((m, n) => m - n)[v.length >> 1];
    const c = k === 'H' ? med(mid.map((p) => p[1])) : k === 'V' ? med(mid.map((p) => p[0])) : 0;
    const ax = k === 'V' ? 1 : 0;
    out.push({ k, s: a, c, p: k === 'D' ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a, u, len: L, lo: Math.min(a[ax], b[ax]), hi: Math.max(a[ax], b[ax]) });
  }
  // Sisi pendek di antara dua sisi sejajar yang nyaris segaris = tonjolan kecil → lebur.
  for (let pass = 0; pass < 6; pass++) {
    let hit = false;
    for (let i = 0; i < out.length && out.length > 4; i++) {
      const p = out[(i - 1 + out.length) % out.length];
      const e = out[i];
      const n = out[(i + 1) % out.length];
      if (p === n) break;
      if (p.k === n.k && p.k !== 'D' && Math.abs(p.c - n.c) <= 0.12 * px && e.len <= 0.35 * px && p.u[0] * n.u[0] + p.u[1] * n.u[1] > 0) {
        p.c = (p.c * p.len + n.c * n.len) / (p.len + n.len);
        p.len += n.len;
        p.lo = Math.min(p.lo, n.lo);
        p.hi = Math.max(p.hi, n.hi);
        out.splice(i, 1);
        out.splice(out.indexOf(n), 1);
        hit = true;
        break;
      }
      if (e.k === n.k && e.k !== 'D') {
        const w = e.len >= n.len ? e : n;
        w.lo = Math.min(e.lo, n.lo);
        w.hi = Math.max(e.hi, n.hi);
        out.splice(out.indexOf(w === e ? n : e), 1);
        hit = true;
        break;
      }
    }
    if (!hit) break;
  }
  // Sisi miring sangat pendek = sudut yang tumpul karena gambar kabur.
  if (out.length <= 4) return out;
  return out.filter((e, i) => {
    const p = out[(i - 1 + out.length) % out.length];
    const n = out[(i + 1) % out.length];
    return e.k !== 'D' || e.len >= 0.3 * px || p.k === 'D' || n.k === 'D' || p.k === n.k;
  });
}

function corners(E: Edge[], far: number): Pt[] {
  const P: Pt[] = [];
  const base = (e: Edge): [Pt, Pt] => (e.k === 'H' ? [[0, e.c], [1, 0]] : e.k === 'V' ? [[e.c, 0], [0, 1]] : [e.p, e.u]);
  for (let i = 0; i < E.length; i++) {
    const a = E[(i - 1 + E.length) % E.length];
    const b = E[i];
    const [p, u] = base(a);
    const [q, v] = base(b);
    const den = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(den) < 0.08) {
      if (a.k === 'D' || a.k !== b.k) P.push(b.s);
      else if (a.k === 'H') P.push([b.s[0], a.c], [b.s[0], b.c]);
      else P.push([a.c, b.s[1]], [b.c, b.s[1]]);
      continue;
    }
    const s = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den;
    const x: Pt = [p[0] + u[0] * s, p[1] + u[1] * s];
    // Dua sisi hampir searah bertemu jauh dari sudut aslinya: pakai sudut aslinya.
    P.push(Math.hypot(x[0] - b.s[0], x[1] - b.s[1]) > far ? b.s : x);
  }
  return P;
}

const area = (P: Pt[]) => Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) / 2);

/** round = pembulatan letak as (m). fixes = garis tambahan / hapusan pengguna. */
export function traceRooms(W: WallMask, bin: Uint8Array, px: number, fixes: TraceFix[] = [], round = 0.05): TraceResult {
  const { w, h } = W;
  const m = W.m.slice();
  for (const f of fixes) if (f.kind === 'HAPUS') line(m, w, h, f.a, f.b, Math.max(W.t * 1.7, 0.2 * px), 0);
  for (const f of fixes) if (f.kind === 'TAMBAH') line(m, w, h, f.a, f.b, Math.max(3, W.t), 1);
  const minT = W.style === 'TUNGGAL' ? 2 : 0.055 * px;
  const openings: TraceOpening[] = W.glass.filter((g) => !fixes.some((f) => f.kind === 'HAPUS' && Math.hypot((f.a[0] + f.b[0] - g.a[0] - g.b[0]) / 2, (f.a[1] + f.b[1] - g.a[1] - g.b[1]) / 2) < 0.4 * px));
  const seal: Gap[] = [];
  const flip = (g: Gap): Gap => ({ x0: g.y0, x1: g.y1, y0: g.x0, y1: g.x1 });
  const binT = transpose(bin, w, h);
  const wipe = fixes.filter((f) => f.kind === 'HAPUS');
  for (const vert of [false, true])
    for (const g of vert ? gapsH(transpose(m, w, h), h, w, px, minT) : gapsH(m, w, h, px, minT)) {
      const L = g.x1 - g.x0;
      const kind = L < 0.35 * px ? null : vert ? judge(binT, h, w, g, px) : judge(bin, w, h, g, px);
      if (!kind && L > 1.9 * px) continue;
      const c = (g.y0 + g.y1) / 2;
      const a: Pt = vert ? [c, g.x0] : [g.x0, c];
      const b: Pt = vert ? [c, g.x1] : [g.x1, c];
      // Bagian yang sengaja dihapus pengguna tidak ditutup lagi.
      if (wipe.some((f) => Math.hypot((f.a[0] + f.b[0] - a[0] - b[0]) / 2, (f.a[1] + f.b[1] - a[1] - b[1]) / 2) < 0.3 * L + 0.1 * px)) continue;
      seal.push(vert ? flip(g) : g);
      if (!kind) continue;
      // Satu bukaan di dinding tebal bisa terbaca beberapa lapis: pakai yang terlebar.
      const same = openings.findIndex((o) => {
        const mx = Math.abs(o.a[0] + o.b[0] - a[0] - b[0]) / 2;
        const my = Math.abs(o.a[1] + o.b[1] - a[1] - b[1]) / 2;
        const v = Math.abs(o.b[1] - o.a[1]) > Math.abs(o.b[0] - o.a[0]);
        return v === vert && (vert ? mx : my) < 0.5 * px && (vert ? my : mx) < 0.4 * L;
      });
      if (same < 0) openings.push({ a, b, kind });
      else openings[same] = { a, b, kind: kind === 'JENDELA' ? kind : openings[same].kind };
    }
  for (const g of seal) for (let y = g.y0; y < g.y1; y++) m.fill(1, y * w + g.x0, y * w + g.x1);

  const L = label(m, w, h, 0);
  const all: Edge[][] = [];
  L.box.forEach((b, i) => {
    if (b.x0 <= 1 || b.y0 <= 1 || b.x1 >= w - 2 || b.y1 >= h - 2) return; // luar bangunan
    if (b.n < 0.8 * px * px || Math.min(b.x1 - b.x0, b.y1 - b.y0) < 0.55 * px) return;
    const E = edgesOf(regionOutline(L.id, w, h, i + 1, b, Math.max(3, Math.round(0.24 * px))), px);
    if (E.length < 3) return;
    // Geser tiap sisi keluar setengah tebal dinding di situ (P × L RaB.Ku diukur di as dinding).
    for (const e of E) {
      const nx = e.k === 'H' ? 0 : e.k === 'V' ? Math.sign(e.u[1]) : e.u[1];
      const ny = e.k === 'H' ? -Math.sign(e.u[0]) : e.k === 'V' ? 0 : -e.u[0];
      const ts: number[] = [];
      for (let s = 0.1; s < 0.95; s += 0.1) {
        const at: Pt = e.k === 'H' ? [e.lo + (e.hi - e.lo) * s, e.c] : e.k === 'V' ? [e.c, e.lo + (e.hi - e.lo) * s] : [e.p[0] + e.u[0] * e.len * (s - 0.5), e.p[1] + e.u[1] * e.len * (s - 0.5)];
        let t = 1.5;
        for (; t < 0.7 * px; t++) {
          const x = Math.round(at[0] + nx * t - 0.5);
          const y = Math.round(at[1] + ny * t - 0.5);
          if (x < 0 || y < 0 || x >= w || y >= h || !m[y * w + x]) break;
        }
        if (t < 0.7 * px) ts.push(t);
      }
      const t = ts.length ? ts.sort((p, q) => p - q)[ts.length >> 1] : W.t;
      const o = t / 2;
      if (e.k === 'H') e.c += ny * o;
      else if (e.k === 'V') e.c += nx * o;
      else e.p = [e.p[0] + nx * o, e.p[1] + ny * o];
    }
    all.push(E);
  });

  // As yang sama di ruangan bersebelahan disamakan, lalu dibulatkan.
  for (const k of ['H', 'V'] as const) {
    const es = all.flat().filter((e) => e.k === k).sort((a, b) => b.len - a.len);
    const G: { c: number; w: number; c0: number; it: Edge[] }[] = [];
    for (const e of es) {
      const g = G.filter((q) => Math.abs(q.c0 - e.c) <= Math.max(0.09 * px, W.t * 0.3)).sort((p, q) => Math.abs(p.c0 - e.c) - Math.abs(q.c0 - e.c))[0];
      if (g) {
        g.c = (g.c * g.w + e.c * e.len) / (g.w + e.len);
        g.w += e.len;
        g.it.push(e);
      } else G.push({ c: e.c, c0: e.c, w: e.len, it: [e] });
    }
    const z = Math.min(...G.map((g) => g.c));
    for (const g of G) for (const e of g.it) e.c = round ? z + Math.round((g.c - z) / px / round) * round * px : g.c;
  }
  const rooms = all.map((E) => corners(E.filter((e, i) => e.k === 'D' || E[(i + 1) % E.length].k !== e.k || Math.abs(E[(i + 1) % E.length].c - e.c) > 0.5), 0.75 * px)).filter((P) => P.length >= 3 && area(P) >= 0.8 * px * px);
  return { rooms, openings };
}

// ---------- Ke alur Import DXF ----------

/** Ruangan & bukaan → DxfData (meter, y ke atas). */
export function traceToDxf(o: TraceResult & { thin: [number, number, number, number][]; texts?: { x: number; y: number; text: string; h: number }[]; px: number }): DxfData {
  const { px } = o;
  const segs: DxfSeg[] = [];
  const add = (a: Pt, b: Pt, layer: string) => {
    const s = { x1: a[0] / px, y1: -a[1] / px, x2: b[0] / px, y2: -b[1] / px, layer };
    if (Math.hypot(s.x1 - s.x2, s.y1 - s.y2) > 0.03) segs.push(s);
  };
  for (const P of o.rooms) P.forEach((p, i) => add(p, P[(i + 1) % P.length], 'DINDING'));
  for (const q of o.openings) add(q.a, q.b, q.kind);
  for (const [a, b, c, d] of o.thin) add([a, b], [c, d], 'GARIS');
  const texts: DxfText[] = (o.texts ?? []).map((t) => ({ x: t.x / px, y: -t.y / px, text: t.text, h: t.h / px, layer: 'TEKS' }));
  return { segs, arcs: [], texts, layers: Array.from(new Set(segs.map((s) => s.layer))).sort(), insunits: 6 };
}
