import assert from 'node:assert/strict';
import test from 'node:test';
import { WALK_STEP, WalkWorld } from '../src/lib/rab/rabWalk.ts';

/** Kotak pejal x0..x1, y0..y1, z0..z1 menjadi 12 segitiga. */
function box(x0, y0, z0, x1, y1, z1) {
  const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  return [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]].flatMap((t) => t.flatMap((i) => P[i]));
}
const slab = (floor, id, ...b) => ({ kind: 'SLAB', floor, id, tris: box(...b) });
const wall = (...b) => ({ kind: 'BLOCK', floor: 1, tris: box(...b) });
/** 17 tanjakan, naik ke arah +x mulai x = 2, y 1..2. */
const R = 3 / 17;
const stairs = Array.from({ length: 16 }, (_, k) => ({ kind: 'STEP', floor: 1, id: 'T', tris: box(2 + k * 0.28, 1, Math.max(0, (k - 1) * R), 2 + (k + 1) * 0.28, 2, (k + 1) * R) }));
const END = 2 + 16 * 0.28;
/** Rumah dua lantai: void di atas tangga, dinding di x = 10, balkon lantai 2 tanpa railing sampai x = 12. */
const house = [
  slab(1, 'R1', 0, 0, -0.1, 10, 6, 0),
  slab(2, 'R2', END, 0, 2.88, 12, 6, 3),
  slab(2, 'R2', 0, 2, 2.88, END, 6, 3),
  ...stairs,
  wall(10, 0, 0, 10.12, 6, 2.8),
];
const ground = { z: () => -0.1, floor: 1, box: [0, 0, 12, 6] };
const W = new WalkWorld(house, ground);
const go = (w, f, dx, dy, n = 60) => {
  for (let i = 0; i < n; i++) f = w.move(f, dx, dy);
  return f;
};

test('naik tangga sampai dak lantai 2, lalu turun lagi, tanpa tombol lantai', () => {
  let f = W.at(1, 1.5, 0);
  let top = 0;
  for (let i = 0; i < 80; i++) {
    const n = W.move(f, 0.08, 0);
    assert.ok(n.z - f.z <= WALK_STEP + 1e-6 && n.z >= f.z - 1e-6);
    top = Math.max(top, n.z);
    f = n;
  }
  assert.equal(f.floor, 2);
  assert.equal(f.kind, 'SLAB');
  assert.ok(Math.abs(f.z - 3) < 1e-6 && !f.bump);
  f = go(W, f, -0.08, 0, 90);
  assert.equal(f.floor, 1);
  assert.ok(Math.abs(f.z) < 1e-6, `z ${f.z}`);
});

test('tinggi permukaan di anak tangga ke-5 dan ke-10', () => {
  assert.ok(Math.abs(W.at(2 + 4.5 * 0.28, 1.5, 0.88).z - 5 * R) < 1e-6);
  assert.ok(Math.abs(W.at(2 + 9.5 * 0.28, 1.5, 1.76).z - 10 * R) < 1e-6);
});

test('lantai yang dipilih selalu yang paling dekat dengan kaki', () => {
  assert.equal(W.at(3, 4, 0).floor, 1);
  assert.equal(W.at(3, 4, 3).floor, 2);
});

test('berlari ke dinding tidak tembus, dan miring ke dinding bergeser sejajar', () => {
  const f = go(W, W.at(7, 4, 0), 0.45, 0, 40);
  assert.ok(f.x < 10 - 0.24, `x ${f.x}`);
  const s = go(W, W.at(9, 1, 0), 0.05, 0.05, 40);
  assert.ok(s.x < 10 - 0.24 && s.y > 2.5, `${s.x}, ${s.y}`);
});

test('tepi balkon dan tepi void menahan, arah miring bergeser di sepanjang tepi', () => {
  const f = go(W, W.at(11, 3, 3), 0.45, 0, 40);
  assert.ok(f.x <= 12.001 && f.z === 3);
  const s = go(W, W.at(11, 1, 3), 0.05, 0.05, 80);
  assert.ok(s.x <= 12.001 && s.y > 3.5 && Math.abs(s.z - 3) < 1e-6, `${s.x}, ${s.y}`);
  const v = go(W, W.at(4, 3, 3), 0, -0.45, 40);
  assert.ok(v.y >= 2 && v.z === 3, `y ${v.y}`);
});

test('dari samping, badan tangga tidak bisa dimasuki', () => {
  const f = go(W, W.at(3.5, 4, 0), 0, -0.3, 40);
  assert.ok(f.y > 2 && f.z === 0, `y ${f.y}`);
});

test('railing menahan, pintu (tanpa penghalang) dilewati', () => {
  const w = new WalkWorld([slab(1, 'R', 0, 0, -0.1, 6, 6, 0), { kind: 'RAIL', floor: 1, tris: box(3, 0, 0.88, 3.05, 6, 0.92) }], null);
  assert.ok(go(w, w.at(1, 3, 0), 0.3, 0, 30).x < 3);
  const d = new WalkWorld([slab(1, 'R', 0, 0, -0.1, 6, 6, 0), wall(3, 0, 0, 3.12, 2.6, 3), wall(3, 3.4, 0, 3.12, 6, 3), wall(3, 2.6, 2.1, 3.12, 3.4, 3)], null);
  assert.ok(go(d, d.at(1, 3, 0), 0.3, 0, 30).x > 5);
  assert.ok(go(d, d.at(1, 1, 0), 0.3, 0, 30).x < 2.8);
});

test('klik: hanya sisi atas pijakan, sisi tegak anak tangga di lantai 2 ditolak', () => {
  assert.equal(W.place(5, 4, 3).floor, 2);
  assert.equal(W.place(5, 1.5, 1.2 * R), null);
  const c = W.place(-1, 3, -0.1);
  assert.equal(c.kind, 'GROUND');
});

test('tangga tanpa void tetap bisa dinaiki dan ditandai', () => {
  const w = new WalkWorld([slab(1, 'R1', 0, 0, -0.1, 10, 6, 0), slab(2, 'R2', 0, 0, 2.88, 10, 6, 3), ...stairs], null);
  let bump = false;
  let f = w.at(1, 1.5, 0);
  for (let i = 0; i < 90; i++) {
    f = w.move(f, 0.08, 0);
    bump ||= !!f.bump;
  }
  assert.ok(bump);
  assert.equal(f.floor, 2);
});

test('kolam tidak bisa dimasuki & halaman berakhir', () => {
  const w = new WalkWorld([slab(1, 'R1', 0, 0, -0.1, 4, 4, 0)], { ...ground, box: [0, 0, 4, 4], pits: [[[6, 0], [8, 0], [8, 4], [6, 4]]] });
  assert.ok(go(w, w.at(5, 2, 0), 0.2, 0, 30).x <= 6);
  assert.ok(go(w, w.at(-1, 2, 0), -0.3, 0, 90).x >= -10);
});

test('titik awal lantai berdiri di lantai itu', () => {
  assert.equal(W.start(1).foot.floor, 1);
  const s = W.start(2);
  assert.ok(s.foot.floor === 2 && s.foot.z === 3);
  assert.equal(W.start(3), null);
});

test('dinding lantai atas di tepi tangga menggeser badan, tidak membuatnya tersangkut', () => {
  // Muka dinding lantai 2 menjorok 15 cm ke atas tangga (x mulai 2).
  const w = new WalkWorld([...house, wall(0, 1.85, 2.4, 9, 2, 5.8)], ground);
  for (const y of [1.3, 1.5, 1.7, 1.8]) {
    const f = go(w, w.at(1, y, 0), 0.08, 0, 90);
    assert.equal(f.floor, 2, `y ${y}: x ${f.x}, z ${f.z}`);
    assert.ok(f.y < 1.85 - 0.14, `y ${f.y}`);
  }
});
