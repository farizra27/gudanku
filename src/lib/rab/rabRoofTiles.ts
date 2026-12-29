/**
 * Genteng keramik & genteng premium: katalog, warna glasir, dan bentuk kepingnya.
 *
 * - Ukuran katalog = angka pabrik/distributor (Kanmuri, KIA, M-Class): jarak reng = P efektif, isi per m² = 1 ÷ (P × L efektif).
 *   Tetap wajib dicek estimator; diubah lewat Master Spesifikasi Material.
 * - `tileHeight` = tinggi muka genteng (m) di atas bidang atap sepanjang lebar satu keping (u 0..1). Dipakai kartu pilihan,
 *   nok, dan mode 3D Realistis (dwg3dTiles.ts).
 * - Murni hitungan: tanpa Dexie, React, atau three.js.
 */
import type { MasterMaterialSpec, RoofMaterialKind, RoofMatRef, RoofTileProfile } from '@/types/rab';

export interface RoofTile {
  id: string;
  name: string;
  /** Nama pendek di kartu pilihan. */
  short: string;
  note: string;
  kind: RoofMaterialKind;
  profile: RoofTileProfile;
  color: string;
  v: { p_cm: number; l_cm: number; overlap_p_cm: number; overlap_l_cm: number; waste_pct: number; min_pitch_deg: number; weight_kg: number };
}

const NATURAL = '#b4532f';

export const ROOF_TILES: RoofTile[] = [
  { id: 'ESPANICA', name: 'Genteng keramik Kanmuri Espanica', short: 'Kanmuri Espanica', note: 'Gelombang S', kind: 'GENTENG_KERAMIK', profile: 'S', color: NATURAL, v: { p_cm: 32, l_cm: 31.4, overlap_p_cm: 6, overlap_l_cm: 4.9, waste_pct: 5, min_pitch_deg: 30, weight_kg: 3 } },
  { id: 'MILENIO', name: 'Genteng keramik Kanmuri Milenio', short: 'Kanmuri Milenio', note: 'Gelombang landai', kind: 'GENTENG_KERAMIK', profile: 'M', color: '#5b3a2e', v: { p_cm: 32.2, l_cm: 31.7, overlap_p_cm: 5.5, overlap_l_cm: 4.3, waste_pct: 5, min_pitch_deg: 30, weight_kg: 3.15 } },
  { id: 'FULL_FLAT', name: 'Genteng keramik Kanmuri Full Flat', short: 'Kanmuri Full Flat', note: 'Datar', kind: 'GENTENG_KERAMIK', profile: 'FLAT', color: '#3f4247', v: { p_cm: 34.8, l_cm: 35, overlap_p_cm: 6.8, overlap_l_cm: 4, waste_pct: 5, min_pitch_deg: 30, weight_kg: 3.8 } },
  { id: 'KIA', name: 'Genteng keramik KIA', short: 'KIA', note: 'Gelombang S', kind: 'GENTENG_KERAMIK', profile: 'S', color: '#8e2f22', v: { p_cm: 32, l_cm: 31.4, overlap_p_cm: 6, overlap_l_cm: 4.9, waste_pct: 5, min_pitch_deg: 30, weight_kg: 3 } },
  { id: 'M_CLASS', name: 'Genteng keramik M-Class', short: 'M-Class', note: 'Gelombang landai', kind: 'GENTENG_KERAMIK', profile: 'M', color: '#7a3b26', v: { p_cm: 32.4, l_cm: 31.1, overlap_p_cm: 5.4, overlap_l_cm: 4.3, waste_pct: 5, min_pitch_deg: 25, weight_kg: 2.85 } },
];

/** Warna glasir yang umum (perkiraan layar; contoh fisik dari pabrik tetap acuannya). */
export const TILE_COLORS: { name: string; hex: string }[] = [
  { name: 'Natural', hex: NATURAL },
  { name: 'Wine Red', hex: '#7b1f22' },
  { name: 'Mahogany', hex: '#7a3b26' },
  { name: 'Coffee Brown', hex: '#5b3a2e' },
  { name: 'Hijau', hex: '#2f5d43' },
  { name: 'Tosca', hex: '#2f7f7a' },
  { name: 'Admiral Blue', hex: '#26436e' },
  { name: 'Galaxy Silver', hex: '#8d949b' },
  { name: 'Abu tua', hex: '#3f4247' },
  { name: 'Hitam doff', hex: '#232427' },
];

export const TILE_PROFILE_LABEL: Record<RoofTileProfile, string> = { S: 'Gelombang S', M: 'Gelombang landai', FLAT: 'Datar' };

/** Jenis material yang bisa diberi bentuk genteng. */
export const canProfile = (m?: RoofMatRef) => !!m && m.calc === 'BIJI' && (m.roof_kind === 'GENTENG_KERAMIK' || m.roof_kind === 'GENTENG_BETON' || m.roof_kind === 'GENTENG_TANAH_LIAT');

/** Tampilan awal saat material dipilih: dari katalog (nama sama), atau gelombang S untuk genteng keramik lain. */
export function tileLookOf(spec: Pick<MasterMaterialSpec, 'name' | 'roof_kind' | 'calc'>): Pick<RoofMatRef, 'profile' | 'color'> {
  if (spec.roof_kind !== 'GENTENG_KERAMIK' || spec.calc !== 'BIJI') return {};
  const t = ROOF_TILES.find((x) => x.name.toLowerCase() === spec.name.trim().toLowerCase());
  return { profile: t?.profile ?? 'S', color: t?.color ?? NATURAL };
}

/** Warna garis sambungan: warna genteng yang digelapkan (diterangkan bila gentengnya sudah gelap). */
export function tileLine(hex: string): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const dark = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 60;
  return `#${c.map((v) => Math.round(dark ? v + (255 - v) * 0.3 : v * 0.6).toString(16).padStart(2, '0')).join('')}`;
}

/** Titik potong melintang satu keping (u 0..1, tinggi m), urut dari kiri. */
export const TILE_SECTION: Record<RoofTileProfile, [number, number][]> = {
  // Punggung setengah lingkaran lalu lembah lebar.
  S: Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    return [u, u <= 0.5 ? 0.046 * Math.sin((Math.PI * u) / 0.5) ** 0.8 : -0.008 * Math.sin((Math.PI * (u - 0.5)) / 0.5)] as [number, number];
  }),
  M: Array.from({ length: 11 }, (_, i) => [i / 10, 0.026 * Math.sin((Math.PI * i) / 10) ** 2] as [number, number]),
  // Datar dengan alur sambungan di sisi kiri.
  FLAT: [[0, -0.004], [0.025, -0.004], [0.035, 0], [1, 0]],
};

/** Tinggi muka genteng (m) pada letak u (0..1) di lebar keping. */
export function tileHeight(profile: RoofTileProfile, u: number): number {
  const s = TILE_SECTION[profile];
  for (let i = 0; i + 1 < s.length; i++) if (u <= s[i + 1][0]) return s[i][1] + ((s[i + 1][1] - s[i][1]) * (u - s[i][0])) / Math.max(1e-9, s[i + 1][0] - s[i][0]);
  return s[s.length - 1][1];
}

type P3 = [number, number, number];

/** Nok genteng dari A ke B (titik di permukaan atap): keping setengah lingkaran yang ujung bawahnya menindih keping di bawahnya. */
export function ridgeCaps(A: P3, B: P3, perM: number): P3[] {
  // Dipasang dari bawah ke atas: ujung yang rendah lebih dulu.
  const [a, b] = A[2] <= B[2] ? [A, B] : [B, A];
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d);
  const flat = Math.hypot(d[0], d[1]);
  if (L < 0.05 || flat < 1e-6) return [];
  const dir = d.map((x) => x / L) as P3;
  const w: P3 = [-d[1] / flat, d[0] / flat, 0];
  // v tegak lurus nok & w, mengarah ke atas.
  const v: P3 = [-dir[2] * w[1], dir[2] * w[0], dir[0] * w[1] - dir[1] * w[0]];
  const n = Math.max(1, Math.min(200, Math.ceil(L * Math.max(0.5, perM) - 1e-9)));
  const N = 12;
  const ring = (s: number, r: number): P3[] =>
    Array.from({ length: N + 1 }, (_, i) => {
      const t = (Math.PI * i) / N;
      const [x, y] = [Math.cos(t) * r, Math.sin(t) * r * 0.8 + 0.012];
      return [0, 1, 2].map((k) => a[k] + dir[k] * s + w[k] * x + v[k] * y) as P3;
    });
  const out: P3[] = [];
  const strip = (p: P3[], q: P3[]) => {
    for (let i = 0; i < N; i++) out.push(p[i], q[i], q[i + 1], p[i], q[i + 1], p[i + 1]);
  };
  for (let k = 0; k < n; k++) {
    const [s0, s1] = [(k * L) / n, ((k + 1) * L) / n];
    const lo = ring(s0, 0.112);
    strip(lo, ring(s1, 0.096));
    // Bibir depan keping.
    strip(ring(s0, 0.094), lo);
  }
  // Tutup kedua ujung nok.
  for (const [r, end] of [[ring(0, 0.094), false], [ring(L, 0.096), true]] as const)
    for (let i = 1; i < N; i++) end ? out.push(r[0], r[i], r[i + 1]) : out.push(r[0], r[i + 1], r[i]);
  return out;
}
