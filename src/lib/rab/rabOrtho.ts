/**
 * Batch 20 (lembar gambar kerja): proyeksi tegak lurus dari model 3D menjadi garis vektor.
 * Tampak = garis tepi benda yang terlihat saja (garis tersembunyi dibuang memakai peta kedalaman).
 * Potongan = sama, tetapi benda di depan bidang potong dibuang dan penampang yang terpotong diisi arsir.
 * Tidak memakai kartu grafis, jadi hasilnya sama di semua perangkat.
 */
export type V3 = [number, number, number];
export type OrthoView = 'S' | 'U' | 'T' | 'B';
/** Kelompok penampang: beton, pasangan dinding, kusen & kaca, lainnya. */
export type CutClass = 1 | 2 | 3 | 4;

export interface OrthoItem {
  /** Segitiga (x, y denah; z tinggi), 9 angka per segitiga. */
  tri: ArrayLike<number>;
  /** Garis tepi yang boleh digambar. */
  edges: [V3, V3][];
  /** Warna muka (0..255). null = tidak diarsir warna. */
  rgb: [number, number, number];
  cut: CutClass;
  /** Benda tertutup rapat → boleh diisi saat terpotong. */
  solid: boolean;
  /** Geser bidang potong sedikit (m): bentuk bulat yang terpotong tepat di titik sudutnya tetap tertutup. */
  eps?: number;
  /** Garis tipis (motif atap). */
  thin?: boolean;
  /** Kaca: terlihat garisnya, tidak menutupi benda di belakangnya. */
  glass?: boolean;
}
export interface OrthoLine {
  a: [number, number];
  b: [number, number];
  /** CUT = garis penampang (tebal), EDGE = garis tampak, THIN = motif. */
  k: 'CUT' | 'EDGE' | 'THIN';
}
export interface OrthoResult {
  /** Batas gambar: h mendatar, z tinggi (m). */
  h0: number;
  h1: number;
  z0: number;
  z1: number;
  lines: OrthoLine[];
  /** Penampang terpotong (lubang mengikuti aturan genap-ganjil). */
  fills: { cut: CutClass; loops: [number, number][][] }[];
  /** Warna muka per piksel (RGB, baris atas dulu). */
  img: { w: number; h: number; data: Uint8Array };
  /** Peta kedalaman per piksel 1 cm (baris bawah dulu, besar = dekat penonton) untuk menguji benda mana yang terlihat. */
  depth: Float32Array;
}

/** Arah mendatar gambar & arah ke penonton di denah (y denah ke bawah = selatan). */
export const VIEW_AXES: Record<OrthoView, { u: [number, number]; d: [number, number] }> = {
  S: { u: [1, 0], d: [0, 1] },
  U: { u: [-1, 0], d: [0, -1] },
  T: { u: [0, -1], d: [1, 0] },
  B: { u: [0, 1], d: [-1, 0] },
};

const RES = 0.01;
const BIAS = 0.012;

type Q = [number, number, number]; // h, z, kedalaman (besar = dekat)

/** Potong poligon dengan setengah ruang kedalaman ≤ c. */
function clipDepth(p: Q[], c: number): Q[] {
  if (p.every((q) => q[2] <= c)) return p;
  const out: Q[] = [];
  p.forEach((A, i) => {
    const B = p[(i + 1) % p.length];
    if (A[2] <= c) out.push(A);
    if (A[2] <= c !== B[2] <= c) {
      const t = (c - A[2]) / (B[2] - A[2]);
      out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, c]);
    }
  });
  return out;
}

/** Sambung ruas potongan menjadi lingkar tertutup. */
function chain(segs: [number, number, number, number][]): [number, number][][] {
  const key = (x: number, y: number) => `${Math.round(x * 2000)},${Math.round(y * 2000)}`;
  const at = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const k of [key(s[0], s[1]), key(s[2], s[3])]) at.set(k, [...(at.get(k) || []), i]);
  });
  const used = new Set<number>();
  const loops: [number, number][][] = [];
  segs.forEach((s, i) => {
    if (used.has(i)) return;
    used.add(i);
    const start = key(s[0], s[1]);
    const loop: [number, number][] = [[s[0], s[1]], [s[2], s[3]]];
    let cur = key(s[2], s[3]);
    while (cur !== start) {
      const j = (at.get(cur) || []).find((x) => !used.has(x));
      if (j == null) break;
      used.add(j);
      const t = segs[j];
      const next: [number, number] = key(t[0], t[1]) === cur ? [t[2], t[3]] : [t[0], t[1]];
      loop.push(next);
      cur = key(next[0], next[1]);
    }
    if (loop.length > 3 && cur === start) loops.push(loop.slice(0, -1));
  });
  // Titik segaris dibuang (sisa pembagian segitiga).
  return loops
    .map((l) =>
      l.filter((p, i) => {
        const a = l[(i + l.length - 1) % l.length];
        const b = l[(i + 1) % l.length];
        return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-7;
      })
    )
    .filter((l) => l.length > 2);
}

/** Garis segaris yang bertumpuk disatukan, supaya tidak tercetak dobel. */
function mergeLines(list: OrthoLine[]): OrthoLine[] {
  const g = new Map<string, { k: OrthoLine['k']; ux: number; uy: number; c: number; iv: [number, number][] }>();
  for (const l of list) {
    let dx = l.b[0] - l.a[0];
    let dy = l.b[1] - l.a[1];
    const L = Math.hypot(dx, dy);
    if (L < 1e-4) continue;
    dx /= L;
    dy /= L;
    if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) [dx, dy] = [-dx, -dy];
    const ang = Math.round((Math.atan2(dy, dx) * 180) / Math.PI / 0.25) * 0.25;
    const [ux, uy] = [Math.cos((ang * Math.PI) / 180), Math.sin((ang * Math.PI) / 180)];
    const c = ((l.a[0] + l.b[0]) / 2) * -uy + ((l.a[1] + l.b[1]) / 2) * ux;
    const key = `${l.k}|${ang}|${Math.round(c / 0.004)}`;
    const e = g.get(key) || { k: l.k, ux, uy, c, iv: [] };
    const [ta, tb] = [l.a[0] * ux + l.a[1] * uy, l.b[0] * ux + l.b[1] * uy];
    e.iv.push([Math.min(ta, tb), Math.max(ta, tb)]);
    g.set(key, e);
  }
  const out: OrthoLine[] = [];
  for (const e of g.values()) {
    const P = (t: number): [number, number] => [t * e.ux - e.c * e.uy, t * e.uy + e.c * e.ux];
    let cur: [number, number] | null = null;
    const flush = () => cur && cur[1] - cur[0] > 0.012 && out.push({ a: P(cur[0]), b: P(cur[1]), k: e.k });
    for (const [a, b] of e.iv.sort((p, q) => p[0] - q[0])) {
      if (cur && a <= cur[1] + 0.012) cur[1] = Math.max(cur[1], b);
      else {
        flush();
        cur = [a, b];
      }
    }
    flush();
  }
  // Garis pendek yang tidak menyambung ke garis lain = sisa sambungan balok & dinding, bukan tepi yang terlihat.
  const near = (p: [number, number], l: OrthoLine) => {
    const [dx, dy] = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - l.a[0]) * dx + (p[1] - l.a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - l.a[0] - dx * t, p[1] - l.a[1] - dy * t) < 0.02;
  };
  const long = (l: OrthoLine) => Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) > 0.15;
  const longs = out.filter(long);
  const keep = out.filter((l) => l.k !== 'EDGE' || long(l) || longs.some((o) => near(l.a, o) || near(l.b, o)));
  // Lengkung = ruas-ruas pendek yang saling menyambung: ikuti dari ujung yang sudah dipakai.
  const kept = new Set(keep);
  let rest = out.filter((l) => !kept.has(l));
  let tip = keep.filter((l) => !long(l));
  while (tip.length && rest.length) {
    const next = rest.filter((l) => tip.some((o) => near(l.a, o) || near(l.b, o)));
    const hit = new Set(next);
    rest = rest.filter((l) => !hit.has(l));
    keep.push(...next);
    tip = next;
  }
  return keep;
}

export interface OrthoAxes {
  u: [number, number];
  d: [number, number];
}

export function orthoDraw(items: OrthoItem[], view: OrthoView | OrthoAxes, opts: { cut?: number; zMin?: number; pad?: number } = {}): OrthoResult {
  const { u, d } = typeof view === 'string' ? VIEW_AXES[view] : view;
  // Bidang potong digeser sedikit supaya tidak tepat berimpit dengan muka dinding.
  const cut = opts.cut != null ? opts.cut + 0.0013 : null;
  const zMin = opts.zMin ?? -Infinity;
  const pr = (x: number, y: number, z: number): Q => [x * u[0] + y * u[1], z, x * d[0] + y * d[1]];
  let [h0, h1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const it of items)
    for (let i = 0; i < it.tri.length; i += 3) {
      const q = pr(it.tri[i], it.tri[i + 1], it.tri[i + 2]);
      if (cut != null && q[2] > cut + 0.01) continue;
      if (q[1] < zMin) continue;
      h0 = Math.min(h0, q[0]);
      h1 = Math.max(h1, q[0]);
      z0 = Math.min(z0, q[1]);
      z1 = Math.max(z1, q[1]);
    }
  if (!Number.isFinite(h0)) [h0, h1, z0, z1] = [0, 1, 0, 1];
  const pad = opts.pad ?? 0.05;
  h0 -= pad;
  h1 += pad;
  z0 -= pad;
  z1 += pad;
  const W = Math.max(1, Math.ceil((h1 - h0) / RES));
  const H = Math.max(1, Math.ceil((z1 - z0) / RES));
  const zb = new Float32Array(W * H).fill(-1e9);
  const cls = new Uint8Array(W * H);
  const img = new Uint8Array(W * H * 3).fill(255);
  const light = [0.35, 0.55, 0.76]; // kiri-atas depan (h, tinggi, kedalaman)
  const tone = (rgb: number[], n: Q, far: number): [number, number, number] => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const s = Math.sign(n[2]) || 1;
    const k = 0.55 + 0.45 * Math.max(0, (-n[0] * s * light[0] + n[1] * s * light[1] + Math.abs(n[2]) * light[2]) / l);
    return rgb.map((c) => Math.round(255 - (255 - c * k) * far)) as [number, number, number];
  };
  // Potongan: benda di belakang bidang potong lebih pucat supaya penampangnya menonjol.
  const fade = cut != null ? 0.45 : 0.85;
  const paint = (p: Q[], rgb: [number, number, number], glass: boolean) => {
    for (let k = 1; k + 1 < p.length; k++) {
      const [A, B, C] = [p[0], p[k], p[k + 1]];
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (Math.abs(det) < 1e-9) continue;
      const nh = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
      const nz = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
      const c = tone(rgb, [nh, nz, det], fade);
      const ya = Math.max(0, Math.floor((Math.min(A[1], B[1], C[1]) - z0) / RES));
      const yb = Math.min(H - 1, Math.ceil((Math.max(A[1], B[1], C[1]) - z0) / RES));
      const xa = Math.max(0, Math.floor((Math.min(A[0], B[0], C[0]) - h0) / RES));
      const xb = Math.min(W - 1, Math.ceil((Math.max(A[0], B[0], C[0]) - h0) / RES));
      for (let y = ya; y <= yb; y++) {
        const z = z0 + (y + 0.5) * RES;
        for (let x = xa; x <= xb; x++) {
          const h = h0 + (x + 0.5) * RES;
          const v = ((h - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (z - A[1])) / det;
          const w = ((B[0] - A[0]) * (z - A[1]) - (h - A[0]) * (B[1] - A[1])) / det;
          if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
          const dep = A[2] + (B[2] - A[2]) * v + (C[2] - A[2]) * w;
          const i = y * W + x;
          if (dep <= zb[i]) continue;
          const j = ((H - 1 - y) * W + x) * 3;
          if (glass) {
            // Kaca digambar terakhir: hanya mewarnai, tidak menutup garis di belakangnya.
            for (let q = 0; q < 3; q++) img[j + q] = Math.round(img[j + q] * 0.45 + c[q] * 0.55);
            continue;
          }
          zb[i] = dep;
          img[j] = c[0];
          img[j + 1] = c[1];
          img[j + 2] = c[2];
        }
      }
    }
  };
  const fills: OrthoResult['fills'] = [];
  for (const it of [...items.filter((x) => !x.glass), ...items.filter((x) => x.glass)]) {
    const segs: [number, number, number, number][] = [];
    for (let i = 0; i + 8 < it.tri.length; i += 9) {
      let p: Q[] = [0, 3, 6].map((k) => pr(it.tri[i + k], it.tri[i + k + 1], it.tri[i + k + 2]));
      if (cut != null) {
        if (it.solid) {
          const x: [number, number][] = [];
          const at = cut + (it.eps ?? 0);
          for (let e = 0; e < 3; e++) {
            const [A, B] = [p[e], p[(e + 1) % 3]];
            if (A[2] <= at !== B[2] <= at) {
              const t = (at - A[2]) / (B[2] - A[2]);
              x.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
            }
          }
          if (x.length === 2 && Math.hypot(x[0][0] - x[1][0], x[0][1] - x[1][1]) > 1e-6) segs.push([x[0][0], x[0][1], x[1][0], x[1][1]]);
        }
        p = clipDepth(p, cut);
        if (p.length < 3) continue;
      }
      paint(p, it.rgb, !!it.glass);
    }
    if (segs.length) {
      const loops = chain(segs);
      if (loops.length) fills.push({ cut: it.cut, loops });
    }
  }
  // Penampang: tutup semua yang di belakangnya. Beton digambar sesudah dinding, jadi menang di tempat yang bertumpuk.
  fills.sort((a, b) => b.cut - a.cut);
  if (cut != null)
    for (const f of fills) {
      const zs = f.loops.flat().map((q) => q[1]);
      const ya = Math.max(0, Math.floor((Math.min(...zs) - z0) / RES));
      const yb = Math.min(H - 1, Math.ceil((Math.max(...zs) - z0) / RES));
      for (let y = ya; y <= yb; y++) {
        const z = z0 + (y + 0.5) * RES;
        const xs: number[] = [];
        for (const l of f.loops)
          l.forEach((A, i) => {
            const B = l[(i + 1) % l.length];
            if (A[1] <= z !== B[1] <= z) xs.push(A[0] + ((z - A[1]) / (B[1] - A[1])) * (B[0] - A[0]));
          });
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const [xa, xb] = [Math.max(0, Math.ceil((xs[k] - h0) / RES - 0.5)), Math.min(W - 1, Math.floor((xs[k + 1] - h0) / RES - 0.5))];
          for (let x = xa; x <= xb; x++) {
            zb[y * W + x] = cut + 1;
            cls[y * W + x] = f.cut;
          }
        }
      }
    }
  const raw: OrthoLine[] = [];
  const px = (h: number) => Math.floor((h - h0) / RES);
  const py = (z: number) => Math.floor((z - z0) / RES);
  const zAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1e9 : zb[y * W + x]);
  // Garis tepi yang terlihat.
  for (const it of items) {
    for (const [P, R] of it.edges) {
      let A = pr(P[0], P[1], P[2]);
      let B = pr(R[0], R[1], R[2]);
      if (cut != null) {
        if (A[2] > cut && B[2] > cut) continue;
        if (A[2] > cut !== B[2] > cut) {
          const t = (cut - A[2]) / (B[2] - A[2]);
          const M: Q = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, cut];
          if (A[2] > cut) A = M;
          else B = M;
        }
      }
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 0.01) continue;
      const [nx, ny] = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
      const n = Math.max(1, Math.ceil(L / RES));
      let from = -1;
      for (let i = 0; i <= n; i++) {
        let vis = false;
        if (i < n) {
          const t = (i + 0.5) / n;
          const [h, z, dep] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
          if (z >= zMin) for (const o of [0, 0.8, -0.8]) if (zAt(px(h + nx * o * RES), py(z + ny * o * RES)) <= dep + BIAS) vis = true;
        }
        if (vis && from < 0) from = i;
        if (!vis && from >= 0) {
          const [p, q] = [from / n, i / n];
          // Titik yang hanya terlihat sekejap = sisa pembulatan piksel.
          if ((q - p) * L > 0.025 || q - p > 0.98) raw.push({ a: [A[0] + (B[0] - A[0]) * p, A[1] + (B[1] - A[1]) * p], b: [A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q], k: it.thin ? 'THIN' : 'EDGE' });
          from = -1;
        }
      }
    }
  }
  // Garis penampang: hanya di batas antar kelompok bahan (sambungan dinding–dinding atau beton–beton tidak digaris).
  if (cut != null) {
    const cAt = (h: number, z: number) => {
      const [x, y] = [px(h), py(z)];
      return x < 0 || y < 0 || x >= W || y >= H ? 0 : cls[y * W + x];
    };
    for (const f of fills)
      for (const l of f.loops)
        l.forEach((A, i) => {
          const B = l[(i + 1) % l.length];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 0.004) return;
          const [nx, ny] = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
          const n = Math.max(1, Math.ceil(L / 0.02));
          let from = -1;
          for (let k = 0; k <= n; k++) {
            let vis = false;
            if (k < n) {
              const t = (k + 0.5) / n;
              const [h, z] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
              const [p, q] = [cAt(h + nx * 0.014, z + ny * 0.014), cAt(h - nx * 0.014, z - ny * 0.014)];
              vis = p !== q && (p === f.cut || q === f.cut);
            }
            if (vis && from < 0) from = k;
            if (!vis && from >= 0) {
              const [p, q] = [from / n, k / n];
              raw.push({ a: [A[0] + (B[0] - A[0]) * p, A[1] + (B[1] - A[1]) * p], b: [A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q], k: 'CUT' });
              from = -1;
            }
          }
        });
  }
  return { h0, h1, z0, z1, lines: mergeLines(raw), fills: cut != null ? fills : [], img: { w: W, h: H, data: img }, depth: zb };
}
