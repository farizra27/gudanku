/**
 * QA 18 Des: rangka atap 3D (opsi tampilan) — dibangun dari bidang-bidang atap (muka 3D cembung) sebuah atap:
 *  - kuda-kuda: rangka tegak tegak lurus bubungan tiap ≤ 2 m (kaki kuda-kuda mengikuti bidang atap, balok tarik di
 *    ketinggian lisplang, tiang makelar di puncak + tiang tengah tiap kaki);
 *  - gording: batang mendatar sepanjang tiap bidang tiap ±1 m kemiringan;
 *  - kaso: batang searah kemiringan tiap 0,5 m.
 * Semua batang = segmen 3D [a, b] (digambar sebagai tabung tipis).
 */
export type V3 = [number, number, number];

export interface TrussMember {
  a: V3;
  b: V3;
  /** KUDA = kuda-kuda, GORDING, KASO. */
  role: 'KUDA' | 'GORDING' | 'KASO';
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Potong muka cembung dengan bidang {x : dot(x − p, n) = 0} → segmen (atau null). */
function cutFace(face: V3[], p: V3, n: V3): [V3, V3] | null {
  const pts: V3[] = [];
  for (let i = 0; i < face.length; i++) {
    const A = face[i];
    const B = face[(i + 1) % face.length];
    const da = dot(sub(A, p), n);
    const db = dot(sub(B, p), n);
    if (Math.abs(da) < 1e-9) pts.push(A);
    else if (da * db < 0) pts.push(add(A, mul(sub(B, A), da / (da - db))));
  }
  if (pts.length < 2) return null;
  let best: [V3, V3] = [pts[0], pts[1]];
  let bl = -1;
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const l = len(sub(pts[i], pts[j]));
      if (l > bl) {
        bl = l;
        best = [pts[i], pts[j]];
      }
    }
  return bl > 0.05 ? best : null;
}

/** Normal ke atas bidang. */
function faceNormal(f: V3[]): V3 {
  let n: V3 = [0, 0, 0];
  for (let i = 1; i + 1 < f.length; i++) n = add(n, cross(sub(f[i], f[0]), sub(f[i + 1], f[0])));
  n = norm(n);
  return n[2] < 0 ? mul(n, -1) : n;
}

export function roofTruss(faces: V3[][], opts: { spacing?: number; drop?: number } = {}): TrussMember[] {
  const out: TrussMember[] = [];
  const fs = faces.filter((f) => f.length >= 3);
  if (!fs.length) return out;
  const drop = opts.drop ?? 0.06;
  // Turunkan muka sedikit (rangka di bawah penutup atap).
  const low = fs.map((f) => {
    const n = faceNormal(f);
    return f.map((q) => sub(q, mul(n, drop)));
  });
  const all = low.flat();
  const zMin = Math.min(...all.map((q) => q[2]));
  const zMax = Math.max(...all.map((q) => q[2]));
  if (zMax - zMin < 0.1) return out; // atap datar: tanpa kuda-kuda

  // 1) Garis puncak (bubungan): tepi muka yang kedua ujungnya di zMax.
  const ridges: [V3, V3][] = [];
  for (const f of low)
    for (let i = 0; i < f.length; i++) {
      const A = f[i];
      const B = f[(i + 1) % f.length];
      if (Math.abs(A[2] - zMax) < 0.02 && Math.abs(B[2] - zMax) < 0.02 && len(sub(A, B)) > 0.1) {
        const dup = ridges.some(([p, q]) => (len(sub(p, A)) < 0.02 && len(sub(q, B)) < 0.02) || (len(sub(p, B)) < 0.02 && len(sub(q, A)) < 0.02));
        if (!dup) ridges.push([A, B]);
      }
    }
  const trussAt = (p: V3, dir: V3) => {
    const n = norm([dir[0], dir[1], 0]);
    const segs = low.map((f) => cutFace(f, p, n)).filter((s): s is [V3, V3] => !!s);
    if (!segs.length) return;
    const ends = segs.flat();
    const zb = Math.min(...ends.map((q) => q[2]));
    // sumbu mendatar dalam bidang kuda-kuda
    const h: V3 = [-n[1], n[0], 0];
    const ts = ends.map((q) => dot(sub(q, p), h));
    const tMin = Math.min(...ts);
    const tMax = Math.max(...ts);
    if (tMax - tMin < 0.2) return;
    const at = (t: number, z: number): V3 => [p[0] + h[0] * t, p[1] + h[1] * t, z];
    out.push({ a: at(tMin, zb), b: at(tMax, zb), role: 'KUDA' }); // balok tarik
    for (const [A, B] of segs) {
      out.push({ a: A, b: B, role: 'KUDA' }); // kaki kuda-kuda
      const top = A[2] > B[2] ? A : B;
      const bot = A[2] > B[2] ? B : A;
      if (top[2] - zb > 0.05) out.push({ a: [top[0], top[1], zb], b: top, role: 'KUDA' }); // tiang makelar / tiang ujung
      const mid = mul(add(top, bot), 0.5);
      if (mid[2] - zb > 0.05) {
        out.push({ a: [mid[0], mid[1], zb], b: mid, role: 'KUDA' }); // tiang tengah
        out.push({ a: [top[0], top[1], zb], b: mid, role: 'KUDA' }); // skor
      }
    }
  };
  const spacing = opts.spacing ?? 2;
  if (ridges.length) {
    for (const [A, B] of ridges) {
      const L = len(sub(B, A));
      const n = Math.max(1, Math.ceil(L / spacing));
      for (let i = 0; i <= n; i++) trussAt(add(A, mul(sub(B, A), i / n)), sub(B, A));
    }
  } else {
    // Puncak satu titik (perisai bujur sangkar): dua kuda-kuda bersilang di puncak.
    const apex = all.find((q) => Math.abs(q[2] - zMax) < 0.02)!;
    trussAt(apex, [1, 0, 0]);
    trussAt(apex, [0, 1, 0]);
  }

  // 2) Gording & kaso per bidang.
  for (const f of low) {
    const n = faceNormal(f);
    const fz = Math.min(...f.map((q) => q[2]));
    const tz = Math.max(...f.map((q) => q[2]));
    if (tz - fz < 0.05) continue;
    const slopeLen = (tz - fz) / Math.sqrt(Math.max(1e-6, 1 - n[2] * n[2]));
    const ng = Math.max(1, Math.round(slopeLen / 1));
    for (let i = 0; i <= ng; i++) {
      const z = fz + ((tz - fz) * i) / ng;
      const s = cutFace(f, [0, 0, z], [0, 0, 1]);
      if (s) out.push({ a: s[0], b: s[1], role: 'GORDING' });
    }
    // kaso: bidang tegak searah kemiringan (tegak lurus garis mendatar bidang)
    const hz = norm(cross(n, [0, 0, 1])); // arah mendatar di bidang
    const ts = f.map((q) => dot(q, hz));
    const t0 = Math.min(...ts);
    const t1 = Math.max(...ts);
    for (let t = t0 + 0.25; t < t1 - 0.05; t += 0.5) {
      const s = cutFace(f, mul(hz, t), hz);
      if (s) out.push({ a: s[0], b: s[1], role: 'KASO' });
    }
  }
  return out;
}
