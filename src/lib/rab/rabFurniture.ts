/**
 * Revisi 10 Des malam (Grup 6): furnitur bergambar (bukan kotak polos) + meja beton & dinding meja beton.
 * Semua objek berpusat di (x, y), bisa diputar (rot°) dan digeser seperti kolom.
 * Meja beton & dinding meja beton masuk RAB; furnitur lain hanya gambar.
 */
import type { FurnitureKind, RabFurniture, RabSiteModel } from '@/types/rab';
import type { Prim } from './rabPlan';
import { assetById, assetFor, assetPrims } from './rabAssetReg';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pos = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const FURNITURE_LABEL: Record<FurnitureKind, string> = {
  KASUR_110: 'Kasur 110',
  KASUR_120: 'Kasur 120',
  KASUR_180: 'Kasur 180',
  SOFA_1: 'Sofa single',
  SOFA_PANJANG: 'Sofa panjang',
  MEJA_BUNDAR: 'Meja bundar',
  MEJA_PANJANG: 'Meja persegi panjang',
  MEJA_KOTAK: 'Meja kotak',
  WC: 'WC / closet',
  KOMPOR: 'Kompor',
  SINK_DAPUR: 'Sink dapur',
  MEJA_BETON: 'Meja beton',
  DINDING_MEJA: 'Dinding meja beton',
  ASET: 'Aset Master Finishing',
  WASTAFEL: 'Wastafel',
  SHOWER: 'Shower dinding',
  KRAN: 'Kran air',
  KRAN_WC: 'Kran WC (jet shower)',
  WATER_HEATER: 'Water heater',
  TOWER_AIR: 'Tower air (toren)',
};

/** Update 22 Des malam #2: tab "Beton non-Struktur" (dulu "Meja Beton"); sisanya di tab Furniture. */
export const CONCRETE_KINDS: FurnitureKind[] = ['MEJA_BETON', 'DINDING_MEJA'];

/** Ukuran bawaan P (lebar, sumbu x lokal) × L (dalam, sumbu y lokal) dalam meter. */
export const FURNITURE_SIZE: Record<FurnitureKind, [number, number]> = {
  KASUR_110: [1.1, 2.0],
  KASUR_120: [1.2, 2.0],
  KASUR_180: [1.8, 2.0],
  SOFA_1: [0.9, 0.85],
  SOFA_PANJANG: [2.1, 0.85],
  MEJA_BUNDAR: [1.0, 1.0],
  MEJA_PANJANG: [1.6, 0.8],
  MEJA_KOTAK: [0.9, 0.9],
  WC: [0.4, 0.68],
  KOMPOR: [0.7, 0.5],
  SINK_DAPUR: [0.8, 0.5],
  MEJA_BETON: [2.0, 0.6],
  DINDING_MEJA: [0.6, 0.1],
  ASET: [1, 1],
  WASTAFEL: [0.5, 0.42],
  SHOWER: [0.3, 0.45],
  KRAN: [0.08, 0.16],
  KRAN_WC: [0.2, 0.1],
  WATER_HEATER: [0.38, 0.32],
  TOWER_AIR: [0.86, 0.86],
};

/** Revisi 15 Des: kapasitas tower air (liter) → diameter & tinggi tangki (m, perkiraan toren umum). */
export const TOWER_VOLS = [100, 250, 300, 500, 750, 1000] as const;
export const TOWER_DIM: Record<number, { d: number; h: number }> = {
  100: { d: 0.5, h: 0.65 },
  250: { d: 0.67, h: 0.93 },
  300: { d: 0.73, h: 0.95 },
  500: { d: 0.86, h: 1.12 },
  750: { d: 0.98, h: 1.25 },
  1000: { d: 1.06, h: 1.37 },
};
export const towerVol = (f: Pick<RabFurniture, 'vol'>) => (TOWER_DIM[Number(f.vol)] ? Number(f.vol) : 500);

/** Lubang pipa tower air (koordinat lokal relatif pusat, sebelum diputar): IN atas, OUT bawah, OF luapan, DR kuras. */
export function towerHoleLocal(d: number): { id: 'IN' | 'OUT' | 'OF' | 'DR'; u: number; v: number; label: string }[] {
  const r = d / 2;
  return [
    { id: 'IN', u: 0, v: -r * 0.55, label: 'IN (air masuk)' },
    { id: 'OUT', u: r * 0.62, v: r * 0.3, label: 'OUT (ke rumah)' },
    { id: 'OF', u: -r * 0.62, v: -r * 0.3, label: 'OF (luapan)' },
    { id: 'DR', u: -r * 0.45, v: r * 0.5, label: 'DR (kuras)' },
  ];
}

/** Furnitur sanitasi (Finishing) → jenis titik sanitasi untuk hitungan RAB. */
export const FIXTURE_POINT: Partial<Record<FurnitureKind, 'KLOSET' | 'WASTAFEL' | 'SHOWER' | 'KRAN' | 'KRAN_WC' | 'WATER_HEATER'>> = { WC: 'KLOSET', WASTAFEL: 'WASTAFEL', SHOWER: 'SHOWER', KRAN: 'KRAN', KRAN_WC: 'KRAN_WC', WATER_HEATER: 'WATER_HEATER' };

/** Titik sambung pipa dunia dari furnitur sanitasi & lubang tower air (untuk snap pipa). */
export function fixtureSnapPts(site: RabSiteModel, floor: number): [number, number][] {
  const out: [number, number][] = [];
  for (const f of site.furniture || []) {
    if ((f.floor ?? 1) !== floor) continue;
    const a = ((Number(f.rot) || 0) * Math.PI) / 180;
    const W = (u: number, v: number): [number, number] => [r3(f.x + u * Math.cos(a) - v * Math.sin(a)), r3(f.y + u * Math.sin(a) + v * Math.cos(a))];
    if (f.kind === 'TOWER_AIR') {
      const { w } = furnSize(f);
      for (const h of towerHoleLocal(w)) out.push(W(h.u, h.v));
    } else if (FIXTURE_POINT[f.kind] || f.kind === 'SINK_DAPUR') out.push([f.x, f.y]);
  }
  return out;
}

/** Baris RAB tower air: [nama, satuan, volume, penjelasan]. */
export function towerRows(site: RabSiteModel): [string, string, number, string][] {
  const by = new Map<number, number>();
  for (const f of site.furniture || []) if (f.kind === 'TOWER_AIR') by.set(towerVol(f), (by.get(towerVol(f)) || 0) + 1);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([v, n]) => [`Tower air (toren) ${v} L + rangka & instalasi`, 'unit', n, `${n} tower ${v} L digambar di Finishing`]);
}

export const FURNITURE_KINDS = (Object.keys(FURNITURE_LABEL) as FurnitureKind[]).filter((k) => k !== 'ASET');

/** Aset gambar yang dipakai furnitur ini (aset bebas, atau pengganti simbol bawaan). */
export const furnAsset = (f: RabFurniture) => (f.kind === 'ASET' ? (f.asset_id ? assetById(f.asset_id) : undefined) : assetFor(f.kind));

export function furnSize(f: RabFurniture): { w: number; l: number } {
  const as = f.kind === 'ASET' ? furnAsset(f) : undefined;
  if (f.kind === 'TOWER_AIR' && !f.w) {
    const d = TOWER_DIM[towerVol(f)].d;
    return { w: d, l: d };
  }
  const [dw, dl] = as ? [as.w_m, as.l_m] : FURNITURE_SIZE[f.kind] || [1, 1];
  return { w: pos(f.w, dw), l: pos(f.l, dl) };
}

/** Gambar satu furnitur (layer FURNITUR). */
export function furniturePrims1(f: RabFurniture): Prim[] {
  const { w, l } = furnSize(f);
  const asset = furnAsset(f);
  if (asset) {
    // Master Finishing: simbol diganti aset impor (DXF/SVG/gambar).
    const out = assetPrims(asset, f.x, f.y, w, l, Number(f.rot) || 0);
    if (f.kind === 'MEJA_BETON' || f.kind === 'DINDING_MEJA') out.push({ k: 'T', layer: 'FURNITUR', x: Math.round(f.x * 1000) / 1000, y: Math.round((f.y + l / 2 + 0.18) * 1000) / 1000, h: 0.1, text: FURNITURE_LABEL[f.kind] });
    return out;
  }
  const a = ((Number(f.rot) || 0) * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const W = (u: number, v: number): [number, number] => [r3(f.x + u * ca - v * sa), r3(f.y + u * sa + v * ca)];
  const out: Prim[] = [];
  const seg = (u1: number, v1: number, u2: number, v2: number, wt?: number) => {
    const [x1, y1] = W(u1, v1);
    const [x2, y2] = W(u2, v2);
    out.push({ k: 'L', layer: 'FURNITUR', x1, y1, x2, y2, ...(wt ? { w: wt } : {}) });
  };
  // Revisi 14 Des: semua kotak furnitur bersudut tumpul (radius ±18% sisi terpendek, maks. 8 cm).
  const rect = (u0: number, v0: number, u1: number, v1: number, wt?: number) => {
    const rr = Math.min(0.08, Math.abs(u1 - u0) * 0.18, Math.abs(v1 - v0) * 0.18);
    if (!(rr > 0.005)) {
      seg(u0, v0, u1, v0, wt);
      seg(u1, v0, u1, v1, wt);
      seg(u1, v1, u0, v1, wt);
      seg(u0, v1, u0, v0, wt);
      return;
    }
    const a = Math.min(u0, u1);
    const b = Math.max(u0, u1);
    const c = Math.min(v0, v1);
    const d = Math.max(v0, v1);
    seg(a + rr, c, b - rr, c, wt);
    seg(b, c + rr, b, d - rr, wt);
    seg(b - rr, d, a + rr, d, wt);
    seg(a, d - rr, a, c + rr, wt);
    const corner = (cu: number, cv: number, t0: number) => {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const p0 = t0 + (i / n) * (Math.PI / 2);
        const p1 = t0 + ((i + 1) / n) * (Math.PI / 2);
        seg(cu + rr * Math.cos(p0), cv + rr * Math.sin(p0), cu + rr * Math.cos(p1), cv + rr * Math.sin(p1), wt);
      }
    };
    corner(b - rr, c + rr, -Math.PI / 2);
    corner(b - rr, d - rr, 0);
    corner(a + rr, d - rr, Math.PI / 2);
    corner(a + rr, c + rr, Math.PI);
  };
  const circ = (cu: number, cv: number, r: number) => {
    const [cx, cy] = W(cu, cv);
    out.push({ k: 'A', layer: 'FURNITUR', cx, cy, r: r3(r), a0: 0, a1: 359.9 });
  };
  const ell = (cu: number, cv: number, ru: number, rv: number) => {
    const n = 20;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI * 2;
      const t1 = ((i + 1) / n) * Math.PI * 2;
      seg(cu + ru * Math.cos(t0), cv + rv * Math.sin(t0), cu + ru * Math.cos(t1), cv + rv * Math.sin(t1));
    }
  };
  const hw = w / 2;
  const hl = l / 2;
  const chair = (cu: number, cv: number) => rect(cu - 0.2, cv - 0.2, cu + 0.2, cv + 0.2);
  switch (f.kind) {
    case 'KASUR_110':
    case 'KASUR_120':
    case 'KASUR_180': {
      rect(-hw, -hl, hw, hl, 1.4);
      const nP = w >= 1.5 ? 2 : 1;
      const pw = (w - 0.2 - (nP - 1) * 0.1) / nP;
      for (let i = 0; i < nP; i++) {
        const u0 = -hw + 0.1 + i * (pw + 0.1);
        rect(u0, -hl + 0.08, u0 + pw, -hl + 0.4);
      }
      seg(-hw, -hl + 0.6, hw, -hl + 0.6); // lipatan selimut
      seg(-hw, -hl + 0.6, -hw + 0.3, -hl + 0.9);
      break;
    }
    case 'SOFA_1':
    case 'SOFA_PANJANG': {
      rect(-hw, -hl, hw, hl, 1.4);
      seg(-hw, -hl + 0.2, hw, -hl + 0.2); // sandaran
      seg(-hw + 0.15, -hl + 0.2, -hw + 0.15, hl);
      seg(hw - 0.15, -hl + 0.2, hw - 0.15, hl);
      const n = f.kind === 'SOFA_PANJANG' ? Math.max(2, Math.round((w - 0.3) / 0.6)) : 1;
      for (let i = 1; i < n; i++) {
        const u = -hw + 0.15 + ((w - 0.3) * i) / n;
        seg(u, -hl + 0.2, u, hl);
      }
      break;
    }
    case 'MEJA_BUNDAR': {
      const r = Math.min(hw, hl) * 0.6;
      circ(0, 0, r);
      chair(0, -r - 0.25);
      chair(0, r + 0.25);
      chair(-r - 0.25, 0);
      chair(r + 0.25, 0);
      break;
    }
    case 'MEJA_PANJANG':
    case 'MEJA_KOTAK': {
      const tw = hw * (f.kind === 'MEJA_KOTAK' ? 0.7 : 0.85);
      const tl = hl * 0.6;
      rect(-tw, -tl, tw, tl, 1.4);
      const n = f.kind === 'MEJA_KOTAK' ? 1 : Math.max(2, Math.round((tw * 2) / 0.6));
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : -tw + ((2 * tw) * (i + 0.5)) / n;
        chair(u, -tl - 0.25);
        chair(u, tl + 0.25);
      }
      if (f.kind === 'MEJA_KOTAK') {
        chair(-tw - 0.25, 0);
        chair(tw + 0.25, 0);
      }
      break;
    }
    case 'WC': {
      rect(-hw, -hl, hw, -hl + 0.2, 1.4); // tangki
      ell(0, -hl + 0.2 + (l - 0.2) / 2, hw * 0.9, (l - 0.2) / 2);
      ell(0, -hl + 0.2 + (l - 0.2) / 2 + 0.03, hw * 0.55, (l - 0.2) / 2 - 0.08);
      break;
    }
    case 'KOMPOR': {
      rect(-hw, -hl, hw, hl, 1.4);
      const r = Math.min(hw / 2, hl) * 0.55;
      circ(-hw / 2, 0, r);
      circ(hw / 2, 0, r);
      circ(-hw / 2, 0, r * 0.4);
      circ(hw / 2, 0, r * 0.4);
      break;
    }
    case 'SINK_DAPUR': {
      rect(-hw, -hl, hw, hl, 1.4);
      rect(-hw + 0.08, -hl + 0.12, hw * 0.35, hl - 0.06);
      circ((-hw + 0.08 + hw * 0.35) / 2, 0.03, 0.03);
      circ(hw * 0.68, -hl + 0.08, 0.025); // kran
      break;
    }
    case 'WASTAFEL': {
      // Revisi 15 Des: wastafel tampak atas — meja/kabinet, mangkuk oval, lubang buang, kran di sisi dinding.
      rect(-hw, -hl, hw, hl, 1.4);
      ell(0, 0.03, hw * 0.72, hl * 0.62);
      ell(0, 0.03, hw * 0.6, hl * 0.5);
      circ(0, 0.06, 0.02);
      rect(-0.025, -hl + 0.02, 0.025, -hl + 0.1);
      circ(0, -hl + 0.12, 0.02);
      break;
    }
    case 'SHOWER': {
      // Shower dinding bergagang: kran campur di dinding, lengan, kepala hujan persegi & gagang.
      const hs = Math.min(0.125, Math.max(0.09, w * 0.42));
      const vc = hl - hs;
      rect(-0.11, -hl, 0.11, -hl + 0.05, 1.4);
      seg(0, -hl + 0.05, 0, vc - hs, 1.4);
      rect(-hs, vc - hs, hs, vc + hs, 1.4);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) circ(i * hs * 0.55, vc + j * hs * 0.55, 0.008);
      circ(0.055, -hl + 0.12, 0.03);
      break;
    }
    case 'KRAN': {
      // Kran tembok tampak atas: kerah dinding, badan, tuas putar & mulut kran.
      seg(-hw * 0.7, -hl, hw * 0.7, -hl, 1.6);
      seg(-0.012, -hl, -0.012, hl - 0.02);
      seg(0.012, -hl, 0.012, hl - 0.02);
      rect(-hw, -hl * 0.25, hw, hl * 0.02, 1.2);
      circ(0, hl - 0.018, 0.018);
      break;
    }
    case 'KRAN_WC': {
      // Stop kran + jet shower: dua titik di dinding dihubungkan selang.
      const us = hw - 0.02;
      seg(-hw, -hl, hw, -hl, 1.6);
      circ(-us, 0, 0.022);
      seg(-us, -hl, -us, -0.02);
      rect(us - 0.02, -hl, us + 0.02, 0.0, 1.2);
      circ(us, 0.025, 0.02);
      for (let i = 0; i < 8; i++) {
        const [t0, t1] = [i / 8, (i + 1) / 8];
        seg(-us + 2 * us * t0, 0.02 + 0.045 * Math.sin(Math.PI * t0), -us + 2 * us * t1, 0.02 + 0.045 * Math.sin(Math.PI * t1));
      }
      break;
    }
    case 'WATER_HEATER': {
      rect(-hw, -hl, hw, hl, 1.4);
      circ(0, 0, Math.min(hw, hl) * 0.62);
      circ(-0.05, -hl + 0.04, 0.012);
      circ(0.05, -hl + 0.04, 0.012);
      const [tx, ty] = W(0, 0);
      out.push({ k: 'T', layer: 'FURNITUR', x: tx, y: ty, h: 0.08, text: 'WH' });
      break;
    }
    case 'TOWER_AIR': {
      // Revisi 15 Des: tower air tampak atas — tangki bulat, tutup, rangka kaki, lubang pipa IN/OUT/OF/DR.
      const R = Math.min(hw, hl);
      rect(-R - 0.05, -R - 0.05, R + 0.05, R + 0.05);
      circ(0, 0, R);
      circ(0, 0, R * 0.92);
      circ(0, 0, R * 0.28);
      for (const h of towerHoleLocal(R * 2)) {
        circ(h.u, h.v, 0.035);
        seg(h.u - 0.035, h.v, h.u + 0.035, h.v);
        const [tx, ty] = W(h.u, h.v + 0.09);
        out.push({ k: 'T', layer: 'FURNITUR', x: tx, y: ty, h: 0.06, text: h.id });
      }
      out.push({ k: 'T', layer: 'FURNITUR', x: r3(f.x), y: r3(f.y + R + 0.18), h: 0.1, text: `Tower air ${towerVol(f)} L` });
      break;
    }
    case 'MEJA_BETON': {
      rect(-hw, -hl, hw, hl, 1.8);
      for (let u = -hw + 0.15; u < hw; u += 0.3) seg(u, -hl, Math.min(hw, u + 0.25), hl);
      break;
    }
    case 'DINDING_MEJA': {
      rect(-hw, -hl, hw, hl, 1.6);
      for (let u = -hw; u < hw - 0.02; u += 0.08) seg(u, hl, Math.min(hw, u + 0.08), -hl);
      break;
    }
  }
  const label = f.kind === 'MEJA_BETON' || f.kind === 'DINDING_MEJA' ? FURNITURE_LABEL[f.kind] : '';
  if (label) out.push({ k: 'T', layer: 'FURNITUR', x: r3(f.x), y: r3(f.y + hl + 0.18), h: 0.1, text: label });
  return out;
}

export function furniturePrims(site: RabSiteModel, floor: number): Prim[] {
  return (site.furniture || []).filter((f) => (f.floor ?? 1) === floor).flatMap((f) => (FIXTURE_POINT[f.kind] || f.kind === 'TOWER_AIR' || f.kind === 'SINK_DAPUR' ? furniturePrims1(f).map((p) => ({ ...p, fx: 1 as const })) : furniturePrims1(f)));
}

/** Kotak pembatas di dunia (untuk drag di kanvas). */
export function furnBox(f: RabFurniture): { w: number; h: number } {
  const { w, l } = furnSize(f);
  const a = ((Number(f.rot) || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const extra = f.kind.startsWith('MEJA_') && f.kind !== 'MEJA_BETON' ? 0.4 : 0;
  return { w: (w * c + l * s) + extra, h: (w * s + l * c) + extra };
}

/** RAB: meja beton (m³) & dinding meja beton (m² bata, tinggi = tinggi meja). */
export function furnitureRab(site: RabSiteModel): { betonM3: number; betonParts: string[]; bataM2: number; bataParts: string[] } {
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  let betonM3 = 0;
  let bataM2 = 0;
  const betonParts: string[] = [];
  const bataParts: string[] = [];
  for (const f of site.furniture || []) {
    const { w, l } = furnSize(f);
    if (f.kind === 'MEJA_BETON') {
      const t = pos(f.t, 0.08);
      betonM3 += w * l * t;
      betonParts.push(`${f2(w)} × ${f2(l)} × ${f2(t)} m`);
    } else if (f.kind === 'DINDING_MEJA') {
      const h = pos(f.h, 0.85);
      bataM2 += w * h;
      bataParts.push(`${f2(w)} m × ${f2(h)} m`);
    }
  }
  return { betonM3, betonParts, bataM2, bataParts };
}
