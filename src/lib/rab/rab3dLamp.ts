/** Update 22 Des: bentuk 3D lampu. (x, y) = titik pasang di denah, z = elevasi bidang pasang (bawah plafon/topian). */
import type { Item3, P3, Solid3 } from './rab3d';
import type { PlacedLamp } from './rabLamp';

const WHITE = '#f4f4f2';
const BLACK = '#27272a';
const BRASS = '#b08d45';
export const LAMP_GLOW = '#fff1c9';

/** Bagian-bagian lampu & titik cahayanya. */
export function lampItems(l: Pick<PlacedLamp, 'x' | 'y' | 'type' | 'd' | 'drop' | 'floor' | 'roomId' | 'key'>, z: number): { items: Item3[]; bulb: P3 } {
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
