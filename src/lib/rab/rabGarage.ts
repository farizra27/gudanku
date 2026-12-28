/**
 * 28 Des: Pintu Garasi Indoor. Tetap bukaan jenis PINTU (denah, tampak, 3D & RAB sama), ditandai `garage` = tampilan panelnya.
 * Rel, gulungan & daun terbukanya ada di sisi "Buka ke" (bawaan: di dalam ruangan).
 */
import type { DoorVariant, GaragePanel, RabOpeningType } from '@/types/rab';
import { leafSpans } from './rabLeaves';

export const isGarage = (t: Pick<RabOpeningType, 'kind' | 'garage'>) => t.kind === 'PINTU' && !!t.garage;
/** Pintu biasa (bukan garasi). */
export const isPlainDoor = (t: Pick<RabOpeningType, 'kind' | 'garage'>) => t.kind === 'PINTU' && !t.garage;

export const GARAGE_MODEL: Partial<Record<DoorVariant, string>> = {
  SECTIONAL: 'Sectional (naik ke plafon)',
  SECT_SIDE: 'Sectional samping',
  ROLLING: 'Rolling door (menggulung)',
  TILT: 'Tilt-up (masuk ke plafon)',
  CANOPY: 'Tilt-up kanopi',
  DOUBLE_SWING: 'Double swing (carriage)',
  BIFOLD: 'Double bifold (lipat)',
  SLIDING: 'Geser',
  BARN: 'Geser gantung (barn)',
};
export const GARAGE_PANEL: Record<GaragePanel, string> = {
  GARIS: 'Garis horizontal',
  POLOS: 'Polos',
  KOTAK: 'Kotak klasik',
  KOTAK_JENDELA: 'Kotak klasik + jendela atas',
  KACA: 'Kaca penuh (rangka)',
  PAPAN: 'Papan tegak',
};
/** Model yang daunnya naik/masuk ke rel: hanya punya pilihan sisi, tanpa engsel. */
export const isOverhead = (v?: DoorVariant) => v === 'SECTIONAL' || v === 'ROLLING' || v === 'TILT' || v === 'CANOPY';
export const isTrack = (v?: DoorVariant) => isOverhead(v) || v === 'SECT_SIDE';

/** Jari-jari belokan rel (m). */
export const TRACK_R = 0.25;
/** Bagian daun tilt-up kanopi yang tetap di luar. */
export const CANOPY_OUT = 0.35;

export type PanelCell = { k: 'BASE' | 'FACE' | 'GLASS' | 'BAR'; x0: number; x1: number; z0: number; z1: number };

/**
 * Bagian satu panel w × h: BASE = lembar dasar, FACE = kotak/papan timbul, BAR = rangka, GLASS = kaca. x dari kiri, z dari bawah.
 * `top` = panel ini memuat tepi atas daun (untuk jendela atas). `rows` = jumlah baris kotak.
 */
export function panelCells(style: GaragePanel, w: number, h: number, top: boolean, rows = Math.max(1, Math.round(h / 0.55))): PanelCell[] {
  if (style === 'POLOS') return [{ k: 'BASE', x0: 0, x1: w, z0: 0, z1: h }];
  const out: PanelCell[] = [];
  const base = () => out.push({ k: 'BASE', x0: 0, x1: w, z0: 0, z1: h });
  if (style === 'GARIS') {
    base();
    const n = Math.max(1, Math.round(h / 0.18));
    for (let i = 0; i < n; i++) out.push({ k: 'FACE', x0: 0, x1: w, z0: (h * i) / n + 0.006, z1: (h * (i + 1)) / n - 0.006 });
    return out;
  }
  if (style === 'PAPAN') {
    base();
    const n = Math.max(2, Math.round(w / 0.22));
    for (let i = 0; i < n; i++) out.push({ k: 'FACE', x0: (w * i) / n + 0.005, x1: (w * (i + 1)) / n - 0.005, z0: 0, z1: h });
    return out;
  }
  const cols = Math.max(1, Math.round(w / 0.62));
  const cw = w / cols;
  const rh = h / rows;
  const grid = (z0: number, z1: number, nr: number, bar: number) => {
    const H = (z1 - z0) / nr;
    for (let i = 0; i <= cols; i++) {
      const c = i * cw;
      out.push({ k: 'BAR', x0: Math.max(0, i ? (i === cols ? c - bar : c - bar / 2) : 0), x1: Math.min(w, i === cols ? w : i ? c + bar / 2 : bar), z0, z1 });
    }
    for (let i = 0; i < cols; i++) {
      const [x0, x1] = [i * cw + (i ? bar / 2 : bar), (i + 1) * cw - (i === cols - 1 ? bar : bar / 2)];
      for (let j = 0; j <= nr; j++) {
        const c = z0 + j * H;
        out.push({ k: 'BAR', x0, x1, z0: Math.max(z0, j ? (j === nr ? c - bar : c - bar / 2) : z0), z1: Math.min(z1, j === nr ? z1 : j ? c + bar / 2 : z0 + bar) });
      }
      for (let j = 0; j < nr; j++) out.push({ k: 'GLASS', x0, x1, z0: z0 + j * H + (j ? bar / 2 : bar), z1: z0 + (j + 1) * H - (j === nr - 1 ? bar : bar / 2) });
    }
  };
  if (style === 'KACA') {
    grid(0, h, rows, Math.min(0.05, cw / 5));
    return out;
  }
  const win = style === 'KOTAK_JENDELA' && top;
  const solidH = win ? h - rh : h;
  if (solidH > 0.01) out.push({ k: 'BASE', x0: 0, x1: w, z0: 0, z1: solidH });
  const inset = Math.min(0.075, cw / 5, rh / 5);
  for (let j = 0; j < rows - (win ? 1 : 0); j++) for (let i = 0; i < cols; i++) out.push({ k: 'FACE', x0: i * cw + inset, x1: (i + 1) * cw - inset, z0: j * rh + inset, z1: (j + 1) * rh - inset });
  if (win) grid(h - rh, h, 1, Math.min(0.08, cw / 5));
  return out;
}

/** Jumlah lembar daun sectional untuk bentang ini. */
export const sectionsOf = (len: number) => Math.max(3, Math.min(10, Math.round(len / 0.55)));

/** Tampak depan daun tertutup (untuk kartu): kotak panel dari kiri bawah. */
export function garageFront(t: RabOpeningType): PanelCell[] {
  const [w, h] = [Number(t.width) || 2.5, Number(t.height) || 2.2];
  const v = t.door_variant ?? 'SECTIONAL';
  const st = t.garage ?? 'GARIS';
  const shift = (c: PanelCell[], x: number, z: number) => c.map((q) => ({ ...q, x0: q.x0 + x, x1: q.x1 + x, z0: q.z0 + z, z1: q.z1 + z }));
  if (v === 'ROLLING') {
    const n = slatsOf(h);
    return Array.from({ length: n }, (_, i) => ({ k: 'BASE' as const, x0: 0, x1: w, z0: (h * i) / n, z1: (h * (i + 1)) / n }));
  }
  if (v === 'SECTIONAL') {
    const n = sectionsOf(h);
    return Array.from({ length: n }, (_, i) => shift(panelCells(st, w, h / n, i === n - 1, 1), 0, (h * i) / n)).flat();
  }
  const n = sectionsOf(w);
  const spans = v === 'SECT_SIDE' ? Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n]) : leafSpans(t);
  return spans.flatMap(([u0, u1]) => shift(panelCells(st, w * (u1 - u0), h, true), w * u0, 0));
}
export const slatsOf = (h: number) => Math.max(8, Math.min(30, Math.round(h / 0.1)));
