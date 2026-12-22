/** Update 22 Des: bentuk 3D lampu. (x, y) = titik pasang di denah, z = elevasi bidang pasang (bawah plafon/topian). */
import type { Item3, P3, Solid3 } from './rab3d';
import type { PlacedLamp } from './rabLamp';

const WHITE = '#f4f4f2';
const BLACK = '#27272a';
const BRASS = '#b08d45';
export const LAMP_GLOW = '#fff1c9';
/** Muka lampu TL: putih kebiruan (cool daylight). */
export const LAMP_COOL = '#eef6ff';

/** Bagian-bagian lampu & titik cahayanya. */
export function lampItems(l: Pick<PlacedLamp, 'x' | 'y' | 'type' | 'd' | 'drop' | 'floor' | 'roomId' | 'key' | 'ang'>, z: number): { items: Item3[]; bulb: P3; /** Lampu TL: titik cahaya di sepanjang tabung. */ bulbs?: P3[] } {
  const { x, y } = l;
  const items: Item3[] = [];
  const add = (solid: Solid3, color: string, glow = false) => items.push({ kind: 'LAMP', floor: l.floor, roomId: l.roomId, lamp: l.key, solid, color, ...(glow ? { glow: true } : {}) });
  const cyl = (r: number, z0: number, z1: number, color: string, glow = false, cx = x, cy = y) => add({ type: 'cyl', x: cx, y: cy, r, z0, z1 }, color, glow);
  const R = l.d / 2;
  switch (l.type) {
    case 'DOWNLIGHT_TANAM':
      // Rata plafon: hanya cincin 3 mm + muka lampu; badannya di atas plafon.
      cyl(R * 0.94, z, z + 0.08, WHITE);
      cyl(R + 0.012, z - 0.003, z + 0.002, WHITE);
      cyl(R * 0.82, z - 0.005, z - 0.003, LAMP_GLOW, true);
      return { items, bulb: [x, y, z - 0.03] };
    case 'DOWNLIGHT_TEMPEL':
      cyl(R, z - 0.04, z, WHITE);
      cyl(R * 0.86, z - 0.043, z - 0.04, LAMP_GLOW, true);
      return { items, bulb: [x, y, z - 0.08] };
    case 'PENDANT': {
      const h = Math.max(0.12, R * 1.1);
      const b = z - l.drop;
      cyl(0.05, z - 0.025, z, BLACK);
      add({ type: 'tube', a: [x, y, z - 0.02], b: [x, y, b + h], r: 0.004 }, BLACK);
      add({ type: 'cone', x, y, r0: R, r1: R * 0.22, z0: b, z1: b + h }, BLACK);
      cyl(Math.max(0.03, R * 0.38), b - 0.012, b + 0.01, LAMP_GLOW, true);
      return { items, bulb: [x, y, b - 0.06] };
    }
    case 'CHANDELIER': {
      const b = z - l.drop;
      cyl(0.07, z - 0.03, z, BRASS);
      add({ type: 'tube', a: [x, y, z - 0.02], b: [x, y, b], r: 0.008 }, BRASS);
      cyl(0.045, b - 0.07, b + 0.07, BRASS);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const [px, py] = [x + Math.cos(a) * R, y + Math.sin(a) * R];
        const m: P3 = [x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, b - 0.1];
        add({ type: 'tube', a: [x, y, b - 0.03], b: m, r: 0.009 }, BRASS);
        add({ type: 'tube', a: m, b: [px, py, b - 0.02], r: 0.009 }, BRASS);
        cyl(0.03, b - 0.025, b - 0.015, BRASS, false, px, py);
        cyl(0.012, b - 0.015, b + 0.05, WHITE, false, px, py);
        add({ type: 'cone', x: px, y: py, r0: 0.02, r1: 0.006, z0: b + 0.05, z1: b + 0.11 }, LAMP_GLOW, true);
      }
      return { items, bulb: [x, y, b - 0.12] };
    }
    case 'TL_LED':
    case 'TL_FLUO': {
      const [c, s] = [Math.cos(l.ang ?? 0), Math.sin(l.ang ?? 0)];
      const P = (k: number): [number, number] => [x + c * k, y + s * k];
      const Q = (k: number, h: number): P3 => [...P(k), z - h];
      const bar = (a: number, b: number, t: number, h0: number, h1: number, color: string) => add({ type: 'box', p0: P(a), p1: P(b), t, z0: z - h1, z1: z - h0 }, color);
      if (l.type === 'TL_LED') {
        // Batang LED ramping: punggung aluminium, tabung susu menyala, tutup di kedua ujung.
        bar(-R, R, 0.03, 0, 0.014, WHITE);
        add({ type: 'tube', a: Q(-R + 0.018, 0.024), b: Q(R - 0.018, 0.024), r: 0.014 }, LAMP_COOL, true);
        for (const e of [-1, 1]) bar(e * R - e * 0.02, e * R, 0.034, 0, 0.04, '#e5e7eb');
      } else {
        // Rumah lampu + dudukan (lamp holder) di ujung; tabung neon menggantung di bawahnya.
        bar(-R, R, 0.07, 0, 0.045, WHITE);
        for (const e of [-1, 1]) {
          bar(e * R - e * 0.025, e * R, 0.034, 0.045, 0.095, WHITE);
          add({ type: 'tube', a: Q(e * (R - 0.055), 0.075), b: Q(e * (R - 0.024), 0.075), r: 0.0135 }, '#a8a29e');
        }
        add({ type: 'tube', a: Q(-R + 0.055, 0.075), b: Q(R - 0.055, 0.075), r: 0.013 }, LAMP_COOL, true);
      }
      return { items, bulb: Q(0, 0.12), bulbs: [Q(-R * 0.6, 0.12), Q(0, 0.12), Q(R * 0.6, 0.12)] };
    }
    default: {
      const r = Math.max(0.025, R);
      const p: P3 = [x, y, z - 0.09];
      // Arah sorot bawaan 35° dari tegak; pengaturan arah menyusul.
      const t = (35 * Math.PI) / 180;
      const at = (k: number): P3 => [p[0] + Math.sin(t) * k, p[1], p[2] - Math.cos(t) * k];
      cyl(r * 1.1, z - 0.025, z, BLACK);
      add({ type: 'tube', a: [x, y, z - 0.02], b: p, r: 0.008 }, BLACK);
      add({ type: 'tube', a: at(-0.03), b: at(0.09), r }, BLACK);
      add({ type: 'tube', a: at(0.09), b: at(0.094), r: r * 0.85 }, LAMP_GLOW, true);
      return { items, bulb: at(0.14) };
    }
  }
}
