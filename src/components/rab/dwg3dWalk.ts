/** Mode Jalan: menyusun pijakan & penghalang (rabWalk) dari model 3D yang sedang tampil. */
import * as THREE from 'three';
import { GROUND, type Item3, type Model3 } from '@/lib/rab/rab3d';
import { WalkWorld, type WalkKind, type WalkSolid } from '@/lib/rab/rabWalk';
import { geomOf } from './dwg3dGeom';

/** Bagian taman & kolam yang bukan pijakan. */
const NO_STEP = new Set(['WATER', 'LEAF', 'GLOW', 'SOIL', 'METAL']);

/** Peran satu benda bagi pejalan; null = bisa dilewati & tidak bisa diinjak (perabot, plafon, pintu, pipa, atap). */
export function walkKind(it: Item3, doors: ReadonlySet<string>): WalkKind | null {
  if (it.floor === GROUND || it.low) return null;
  switch (it.kind) {
    case 'FLOOR':
      return 'SLAB';
    case 'STAIR':
      return 'STEP';
    case 'ROAD':
      return 'LAND';
    case 'LAND':
      return it.tree || (it.tx && NO_STEP.has(it.tx)) ? null : 'LAND';
    case 'WALL':
    case 'COLUMN':
    case 'ROSTER':
    case 'KUDA':
      return 'BLOCK';
    case 'RAIL':
      return it.anim ? null : 'RAIL';
    case 'FENCE':
      // Daun pagar yang bergerak bisa dilewati.
      return it.anim ? null : 'BLOCK';
    case 'GLASS':
    case 'FRAME':
    case 'LEAF':
      // Pintu bisa dilewati, jendela menahan.
      if (it.op) return doors.has(it.op) ? null : 'BLOCK';
      return it.kind === 'GLASS' && !it.anim ? 'BLOCK' : null;
    default:
      return null;
  }
}

/** Tinggi muka tanah model di (x, y), sama dengan tanah yang digambar. */
export function groundZ(m: Model3): (x: number, y: number) => number {
  const g = m.ground;
  const gy = !g || g.e0 < 0.11 ? Math.min(0, (g?.e0 ?? 0) - 0.11) : 0;
  return g && g.pct > 0 ? (x, y) => gy - (g.pct / 100) * ((x - g.center[0]) * g.dir[0] + (y - g.center[1]) * g.dir[1]) : () => gy;
}

export function walkWorldOf(m: Model3, plots: [number, number][][] = []): WalkWorld {
  const doors = new Set((m.openings || []).filter((o) => o.door).map((o) => o.key));
  const solids: WalkSolid[] = [];
  for (const it of m.items) {
    const kind = walkKind(it, doors);
    if (!kind) continue;
    const g = geomOf(it);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const ix = g.index;
    const tris: number[] = [];
    for (let i = 0, n = ix ? ix.count : p.count; i < n; i++) {
      const k = ix ? ix.getX(i) : i;
      tris.push(p.getX(k), p.getZ(k), p.getY(k));
    }
    g.dispose();
    const id = kind === 'STEP' ? it.stair ?? it.mezz : it.roomId;
    solids.push({ kind, floor: it.floor, tris, ...(id ? { id } : {}) });
  }
  const b = m.bounds;
  const pts = [...plots.flat(), ...m.items.flatMap((it) => (it.kind === 'ROAD' && it.solid.type === 'hexa' ? it.solid.top.map((q) => [q[0], q[1]]) : []))];
  const [xs, ys] = [pts.map((q) => q[0]), pts.map((q) => q[1])];
  return new WalkWorld(solids, {
    z: groundZ(m),
    floor: m.base.size ? Math.min(...m.base.keys()) : 1,
    ...(m.ground?.pits ? { pits: m.ground.pits } : {}),
    box: [Math.min(b.x0, ...xs), Math.min(b.y0, ...ys), Math.max(b.x1, ...xs), Math.max(b.y1, ...ys)],
  });
}
