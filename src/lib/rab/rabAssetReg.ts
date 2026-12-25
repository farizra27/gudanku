/**
 * Registri Master Finishing di memori (tanpa Dexie / React), supaya hitungan denah juga bisa jalan di Web Worker.
 * Tabel, impor file & hook-nya di rabAssets.ts.
 */
import type { MasterFinishingAsset } from '@/types/rab';
import type { Prim } from './rabPlan';

// ---------- Registri (dipakai fungsi gambar) ----------
let registry = new Map<string, MasterFinishingAsset>();
let byId = new Map<string, MasterFinishingAsset>();
let version = 0;

export function setFinishAssets(rows: MasterFinishingAsset[]) {
  registry = new Map();
  byId = new Map();
  for (const r of [...rows].sort((a, b) => (a.updated_at || a.created_at).localeCompare(b.updated_at || b.created_at))) {
    byId.set(r.asset_id, r);
    if (r.target) registry.set(r.target, r);
  }
  version++;
}
/** Aset pengganti simbol bawaan (target = jenis furnitur / titik sanitasi). */
export const assetFor = (target: string) => registry.get(target);
export const assetById = (id: string) => byId.get(id);
export const assetsVersion = () => version;

/** Garis aset (ternormalisasi) → primitif dunia di kotak w × l berpusat (x, y), diputar rot°. */
export function assetPrims(a: MasterFinishingAsset, x: number, y: number, w: number, l: number, rot = 0, layer: Prim['layer'] = 'FURNITUR'): Prim[] {
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const t = (rot * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const W = (u: number, v: number): [number, number] => {
    const du = (u - 0.5) * w;
    const dv = (v - 0.5) * l;
    return [r3(x + du * c - dv * s), r3(y + du * s + dv * c)];
  };
  const out: Prim[] = [];
  for (const [u1, v1, u2, v2] of a.lines || []) {
    const [x1, y1] = W(u1, v1);
    const [x2, y2] = W(u2, v2);
    out.push({ k: 'L', layer, x1, y1, x2, y2 });
  }
  for (const [cu, cv, r, a0, a1, rh] of a.arcs || []) {
    // r relatif lebar, rh relatif tinggi; busur diubah jadi ruas agar skala P ≠ L & rotasi tetap benar.
    const span = ((a1 - a0 + 360) % 360) || 360;
    const n = Math.max(8, Math.round(span / 15));
    let prev: [number, number] | null = null;
    for (let i = 0; i <= n; i++) {
      const ang = ((a0 + (span * i) / n) * Math.PI) / 180;
      const p = W(cu + r * Math.cos(ang), cv + (rh ?? r) * Math.sin(ang));
      if (prev) out.push({ k: 'L', layer, x1: prev[0], y1: prev[1], x2: p[0], y2: p[1] });
      prev = p;
    }
  }
  if (a.image && !(a.lines || []).length && !(a.arcs || []).length) {
    // Raster tidak bisa masuk DXF/PDF vektor: diwakili bingkai.
    const P = [W(0, 0), W(1, 0), W(1, 1), W(0, 1)];
    for (let i = 0; i < 4; i++) out.push({ k: 'L', layer, x1: P[i][0], y1: P[i][1], x2: P[(i + 1) % 4][0], y2: P[(i + 1) % 4][1] });
  }
  return out;
}

/** Isi registri sekarang (dikirim ke Web Worker). */
export const finishAssetRows = () => [...byId.values()];
