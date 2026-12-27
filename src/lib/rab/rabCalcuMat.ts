/** 27 Des: hitung material cepat di Kalkulator Editor DWG. Angka bawaannya sama dengan Saran RAB & Kebutuhan Material. */
import type { RabSiteModel } from '@/types/rab';
import { coatsOf, type CoatKey } from './rabPaintCoats';
import { TILE_KIND_LABEL, TILE_PRESETS } from './rabFloorTile';
import { WALL_MAT, WALL_MATS } from './rabWallMat';

export interface QuickMat {
  id: string;
  label: string;
  group: 'Lantai' | 'Cat' | 'Dinding' | 'Lainnya';
  /** Kebutuhan per m² (cat: per lapis) dalam `unit`. */
  per: number;
  unit: string;
  waste: number;
  /** Isi per kemasan; 0 = dibeli satuan. */
  pack: number;
  packUnit: string;
  coats?: number;
  note?: string;
}

const paint = (site: RabSiteModel, k: CoatKey, label: string, per: number): QuickMat => ({ id: `CAT_${k}`, label, group: 'Cat', per, unit: 'kg', waste: 0, pack: 5, packUnit: 'galon', coats: coatsOf(site, k) });

export function quickMats(site: RabSiteModel): QuickMat[] {
  return [
    ...TILE_PRESETS.map((t): QuickMat => ({ id: `T_${t.kind}_${t.p_cm}x${t.l_cm}`, label: `${TILE_KIND_LABEL[t.kind]} ${t.p_cm}×${t.l_cm}`, group: 'Lantai', per: 1e4 / (t.p_cm * t.l_cm), unit: 'keping', waste: 5, pack: Number(t.pack) || 0, packUnit: 'dus' })),
    paint(site, 'DINDING', 'Cat dinding', 0.13),
    paint(site, 'ALKALI', 'Cat alkali', 0.1),
    paint(site, 'PLAFON', 'Cat plafon', 0.13),
    ...WALL_MATS.map((k): QuickMat => ({ id: `W_${k}`, label: WALL_MAT[k].label, group: 'Dinding', per: WALL_MAT[k].perM2, unit: 'buah', waste: k === 'BATAKO' ? 5 : 0, pack: 0, packUnit: 'palet', note: k === 'BATAKO' ? undefined : WALL_MAT[k].note })),
    { id: 'LAIN', label: 'Material lain', group: 'Lainnya', per: 1, unit: 'buah', waste: 5, pack: 0, packUnit: 'dus' },
  ];
}

const up = (v: number) => Math.ceil(Math.round(v * 1e6) / 1e6 - 1e-9);
/** Barang yang dihitung satuan dibulatkan ke atas; kg, liter, dan m² tetap pecahan sampai dijadikan kemasan. */
const whole = (unit: string) => !/^(kg|gram|liter|ltr|l|m|m²|m2|m³|m3|ton)$/i.test(unit.trim());

export function quickNeed(area: number, m: QuickMat): { qty: number; packs: number | null } {
  const raw = area * m.per * (m.coats ?? 1) * (1 + m.waste / 100);
  const qty = whole(m.unit) ? up(raw) : Math.round(raw * 100) / 100;
  return { qty, packs: m.pack > 0 ? up((whole(m.unit) ? qty : raw) / m.pack) : null };
}
