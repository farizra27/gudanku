/** Kebutuhan semen untuk mengecor struktur: volume beton × indeks semen per m³ (SNI 7394:2008), dalam sak. */
import type { RabSiteModel } from '@/types/rab';
import { floorName, isRooftopFloor } from './rabFloors';
import { slabOwnerFloor, structureOf, structureSummary, type StructureSummary } from './rabStructure';

/** kg semen per m³ beton menurut mutu. */
export const CEMENT_KG = { 'K-100': 247, 'K-125': 276, 'K-150': 299, 'K-175': 326, 'K-200': 352, 'K-225': 371, 'K-250': 384, 'K-275': 406, 'K-300': 413 } as const;
export type ConcreteGrade = keyof typeof CEMENT_KG;
export const GRADES = Object.keys(CEMENT_KG) as ConcreteGrade[];
/** Kuat tekan silinder f'c (MPa) menurut SNI 7394:2008. */
export const GRADE_FC: Record<ConcreteGrade, number> = { 'K-100': 7.4, 'K-125': 9.8, 'K-150': 12.2, 'K-175': 14.5, 'K-200': 16.9, 'K-225': 19.3, 'K-250': 21.7, 'K-275': 24, 'K-300': 26.4 };
/** Di bawah ini bukan beton struktur (SNI 2847:2019: f'c minimal 17 MPa, setara K-200). */
export const isLowGrade = (g: ConcreteGrade) => GRADE_FC[g] < 16.9;
const gradeOf = (g: string | undefined): ConcreteGrade | undefined => (g && g in CEMENT_KG ? (g as ConcreteGrade) : undefined);
export const SACKS = [50, 40] as const;

export interface CementRow {
  id: string;
  label: string;
  m3: number;
  sak: number;
}

export interface CementNeed {
  grade: ConcreteGrade;
  /** Mutu beton dak; sama dengan `grade` bila tidak diatur sendiri. */
  dakGrade: ConcreteGrade;
  sack: number;
  rows: CementRow[];
  m3: number;
  /** Semua bagian dijumlahkan dulu, baru dibulatkan ke atas. */
  sak: number;
}

export function cementNeed(site: RabSiteModel, sum: StructureSummary = structureSummary(site)): CementNeed {
  const st = structureOf(site);
  const grade = gradeOf(st.con_grade) ?? 'K-225';
  const dakGrade = gradeOf(st.con_grade_dak) ?? grade;
  const sack = Number(st.sack_kg) > 0 ? Number(st.sack_kg) : 50;
  const { FOOTPLAT, SLOOF, KOLOM, KOLOM_PRAKTIS, RING_BALOK, DAK } = sum.qty;
  const dak = sum.floors
    .filter((f) => f.slab_area > 0)
    .map((f) => {
      const up = slabOwnerFloor(site, f.floor);
      const label = up == null ? `Dak di atas ${floorName(site, f.floor)}` : isRooftopFloor(site, up) ? 'Dak Rooftop' : `Dak ${floorName(site, up)}`;
      return { id: `dak-${f.floor}`, label, m3: f.slab_area * st.slab_t };
    });
  const area = DAK.m3 - dak.reduce((a, d) => a + d.m3, 0);
  const rows = [
    { id: 'foot', label: 'Cakar Ayam', m3: FOOTPLAT.m3 },
    { id: 'sloof', label: 'Sloof', m3: SLOOF.m3 },
    { id: 'k1', label: 'Kolom Induk K1', m3: KOLOM.m3 },
    { id: 'kp', label: 'Kolom Praktis KP', m3: KOLOM_PRAKTIS.m3 },
    { id: 'beam', label: 'Balok Induk & Ring Balok', m3: RING_BALOK.m3 },
    ...dak,
    { id: 'dak-area', label: 'Dak Area (balkon, topian)', m3: area > 0.02 ? area : 0 },
  ]
    .filter((r) => r.m3 > 0.005)
    .map((r) => ({ ...r, sak: (r.m3 * CEMENT_KG[r.id.startsWith('dak') ? dakGrade : grade]) / sack }));
  const m3 = rows.reduce((a, r) => a + r.m3, 0);
  return { grade, dakGrade, sack, rows, m3, sak: Math.ceil(rows.reduce((a, r) => a + r.sak, 0) - 1e-6) };
}
