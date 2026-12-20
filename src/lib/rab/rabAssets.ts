/**
 * Revisi 10 Des malam (Grup 6): Master Finishing.
 * - Tabel Dexie master_finishing_assets (v14, disinkron lewat sync_records).
 * - Impor DXF (LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC, ELLIPSE kasar), SVG (line, polyline, polygon, rect, circle,
 *   ellipse, path) dan PNG/JPG. DWG tidak bisa dibaca langsung di browser: simpan ulang sebagai DXF.
 * - Registri modul: gambar denah (furnitur & titik sanitasi) memakai aset pengganti bila ada.
 */
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { db } from '@/lib/dexieDb';
import { rabUid } from './rabStore';
import type { MasterFinishingAsset } from '@/types/rab';
import type { Prim } from './rabPlan';

type Seg = [number, number, number, number];
type Arc = [number, number, number, number, number, number?];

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

// ---------- Normalisasi ----------
function normalize(lines: Seg[], arcs: Arc[], flipY: boolean): { lines: Seg[]; arcs: Arc[]; w: number; h: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x1, y1, x2, y2] of lines) xs.push(x1, x2), ys.push(y1, y2);
  for (const [cx, cy, r] of arcs) xs.push(cx - r, cx + r), ys.push(cy - r, cy + r);
  if (!xs.length) throw new Error('File tidak berisi garis yang bisa dibaca.');
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const w = x1 - x0 || 1;
  const h = y1 - y0 || 1;
  const nx = (x: number) => Math.round(((x - x0) / w) * 10000) / 10000;
  const ny = (y: number) => Math.round((flipY ? (y1 - y) / h : (y - y0) / h) * 10000) / 10000;
  return {
    lines: lines.map(([a, b, c, d]) => [nx(a), ny(b), nx(c), ny(d)]),
    arcs: arcs.map(([cx, cy, r, a0, a1]): Arc => (flipY ? [nx(cx), ny(cy), r / w, (360 - a1) % 360, (360 - a0) % 360, r / h] : [nx(cx), ny(cy), r / w, a0, a1, r / h])),
    w: x1 - x0,
    h: y1 - y0,
  };
}

// ---------- DXF ----------
export function parseDxf(text: string): { lines: Seg[]; arcs: Arc[]; w: number; h: number } {
  const raw = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pairs.push([Number(raw[i].trim()), raw[i + 1].trim()]);
  const lines: Seg[] = [];
  const arcs: Arc[] = [];
  let i = 0;
  // Lompat ke section ENTITIES bila ada.
  const ent = pairs.findIndex((p, k) => p[0] === 2 && p[1] === 'ENTITIES' && pairs[k - 1]?.[1] === 'SECTION');
  if (ent >= 0) i = ent + 1;
  const readEntity = (): { type: string; g: [number, string][] } | null => {
    while (i < pairs.length && pairs[i][0] !== 0) i++;
    if (i >= pairs.length) return null;
    const type = pairs[i][1];
    i++;
    const g: [number, string][] = [];
    while (i < pairs.length && pairs[i][0] !== 0) g.push(pairs[i++]);
    return { type, g };
  };
  const num = (g: [number, string][], code: number, d = 0) => {
    const f = g.find((x) => x[0] === code);
    return f ? Number(f[1]) : d;
  };
  let poly: [number, number][] | null = null;
  let polyClosed = false;
  const flushPoly = () => {
    if (poly && poly.length > 1) {
      for (let k = 1; k < poly.length; k++) lines.push([poly[k - 1][0], poly[k - 1][1], poly[k][0], poly[k][1]]);
      if (polyClosed) lines.push([poly[poly.length - 1][0], poly[poly.length - 1][1], poly[0][0], poly[0][1]]);
    }
    poly = null;
  };
  for (let e = readEntity(); e; e = readEntity()) {
    if (e.type === 'ENDSEC' && ent >= 0) break;
    if (e.type === 'LINE') lines.push([num(e.g, 10), num(e.g, 20), num(e.g, 11), num(e.g, 21)]);
    else if (e.type === 'LWPOLYLINE') {
      const xs = e.g.filter((x) => x[0] === 10).map((x) => Number(x[1]));
      const ys = e.g.filter((x) => x[0] === 20).map((x) => Number(x[1]));
      const closed = (num(e.g, 70) & 1) === 1;
      for (let k = 1; k < xs.length; k++) lines.push([xs[k - 1], ys[k - 1], xs[k], ys[k]]);
      if (closed && xs.length > 2) lines.push([xs[xs.length - 1], ys[ys.length - 1], xs[0], ys[0]]);
    } else if (e.type === 'POLYLINE') {
      flushPoly();
      poly = [];
      polyClosed = (num(e.g, 70) & 1) === 1;
    } else if (e.type === 'VERTEX' && poly) poly.push([num(e.g, 10), num(e.g, 20)]);
    else if (e.type === 'SEQEND') flushPoly();
    else if (e.type === 'CIRCLE') arcs.push([num(e.g, 10), num(e.g, 20), num(e.g, 40), 0, 360]);
    else if (e.type === 'ARC') arcs.push([num(e.g, 10), num(e.g, 20), num(e.g, 40), num(e.g, 50), num(e.g, 51)]);
    else if (e.type === 'ELLIPSE') {
      const cx = num(e.g, 10);
      const cy = num(e.g, 20);
      const mx = num(e.g, 11);
      const my = num(e.g, 21);
      const ratio = num(e.g, 40, 1);
      const R = Math.hypot(mx, my);
      const rot = Math.atan2(my, mx);
      const n = 24;
      let prev: [number, number] | null = null;
      for (let k = 0; k <= n; k++) {
        const t = (k / n) * Math.PI * 2;
        const u = R * Math.cos(t);
        const v = R * ratio * Math.sin(t);
        const p: [number, number] = [cx + u * Math.cos(rot) - v * Math.sin(rot), cy + u * Math.sin(rot) + v * Math.cos(rot)];
        if (prev) lines.push([prev[0], prev[1], p[0], p[1]]);
        prev = p;
      }
    }
  }
  flushPoly();
  return normalize(lines, arcs, true); // DXF: y ke atas → balik
}

// ---------- SVG ----------
export function parseSvg(text: string): { lines: Seg[]; arcs: Arc[]; w: number; h: number } {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const lines: Seg[] = [];
  const arcs: Arc[] = [];
  const n = (el: Element, a: string) => Number(el.getAttribute(a) || 0);
  const pts = (s: string) => {
    const v = (s.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
    const out: [number, number][] = [];
    for (let k = 0; k + 1 < v.length; k += 2) out.push([v[k], v[k + 1]]);
    return out;
  };
  const chain = (p: [number, number][], closed: boolean) => {
    for (let k = 1; k < p.length; k++) lines.push([p[k - 1][0], p[k - 1][1], p[k][0], p[k][1]]);
    if (closed && p.length > 2) lines.push([p[p.length - 1][0], p[p.length - 1][1], p[0][0], p[0][1]]);
  };
  doc.querySelectorAll('line').forEach((el) => lines.push([n(el, 'x1'), n(el, 'y1'), n(el, 'x2'), n(el, 'y2')]));
  doc.querySelectorAll('polyline').forEach((el) => chain(pts(el.getAttribute('points') || ''), false));
  doc.querySelectorAll('polygon').forEach((el) => chain(pts(el.getAttribute('points') || ''), true));
  doc.querySelectorAll('rect').forEach((el) => {
    const x = n(el, 'x');
    const y = n(el, 'y');
    chain([[x, y], [x + n(el, 'width'), y], [x + n(el, 'width'), y + n(el, 'height')], [x, y + n(el, 'height')]], true);
  });
  doc.querySelectorAll('circle').forEach((el) => arcs.push([n(el, 'cx'), n(el, 'cy'), n(el, 'r'), 0, 360]));
  doc.querySelectorAll('ellipse').forEach((el) => {
    const cx = n(el, 'cx');
    const cy = n(el, 'cy');
    const rx = n(el, 'rx');
    const ry = n(el, 'ry');
    const p: [number, number][] = [];
    for (let k = 0; k < 24; k++) p.push([cx + rx * Math.cos((k / 24) * Math.PI * 2), cy + ry * Math.sin((k / 24) * Math.PI * 2)]);
    chain(p, true);
  });
  doc.querySelectorAll('path').forEach((el) => {
    const d = el.getAttribute('d') || '';
    const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
    let k = 0;
    let cmd = 'M';
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    const nextNum = () => Number(toks[k++]);
    const isNum = () => k < toks.length && !/^[a-zA-Z]$/.test(toks[k]);
    const to = (x: number, y: number) => {
      lines.push([cx, cy, x, y]);
      cx = x;
      cy = y;
    };
    while (k < toks.length) {
      if (/^[a-zA-Z]$/.test(toks[k])) cmd = toks[k++];
      const rel = cmd === cmd.toLowerCase();
      const C = cmd.toUpperCase();
      if (C === 'Z') {
        to(sx, sy);
        continue;
      }
      if (!isNum()) break;
      if (C === 'M') {
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        cx = sx = x;
        cy = sy = y;
        cmd = rel ? 'l' : 'L';
      } else if (C === 'L' || C === 'T') to(nextNum() + (rel ? cx : 0), nextNum() + (rel ? cy : 0));
      else if (C === 'H') to(nextNum() + (rel ? cx : 0), cy);
      else if (C === 'V') to(cx, nextNum() + (rel ? cy : 0));
      else if (C === 'C' || C === 'S' || C === 'Q') {
        // Kurva: diambil kontrol & titik akhir lalu disampling kasar (Bezier).
        const cnt = C === 'C' ? 3 : 2;
        const p: [number, number][] = [[cx, cy]];
        for (let j = 0; j < cnt; j++) p.push([nextNum() + (rel ? cx : 0), nextNum() + (rel ? cy : 0)]);
        const bez = (t: number): [number, number] => {
          let q = p.map((x) => [...x] as [number, number]);
          while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
          return q[0];
        };
        for (let j = 1; j <= 8; j++) {
          const [x, y] = bez(j / 8);
          lines.push([cx, cy, x, y]);
          cx = x;
          cy = y;
        }
        cx = p[p.length - 1][0];
        cy = p[p.length - 1][1];
      } else if (C === 'A') {
        for (let j = 0; j < 5; j++) nextNum();
        to(nextNum() + (rel ? cx : 0), nextNum() + (rel ? cy : 0));
      } else k++;
    }
  });
  return normalize(lines, arcs, false);
}

// ---------- Tabel ----------
export async function importAssetFile(file: File, opts: { name?: string; target?: string; w_m?: number; l_m?: number }): Promise<MasterFinishingAsset> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'dwg') throw new Error('File DWG tidak bisa dibaca langsung. Simpan ulang sebagai DXF (AutoCAD/LibreCAD: Save As → DXF), lalu impor.');
  const now = new Date().toISOString();
  const base = { asset_id: rabUid(), name: opts.name || file.name.replace(/\.[^.]+$/, ''), ...(opts.target ? { target: opts.target } : {}), created_at: now };
  let row: MasterFinishingAsset;
  if (ext === 'dxf' || ext === 'svg') {
    const txt = await file.text();
    const g = ext === 'dxf' ? parseDxf(txt) : parseSvg(txt);
    const ratio = g.h / (g.w || 1);
    const w = opts.w_m && opts.w_m > 0 ? opts.w_m : 1;
    row = { ...base, format: ext === 'dxf' ? 'DXF' : 'SVG', w_m: w, l_m: opts.l_m && opts.l_m > 0 ? opts.l_m : Math.round(w * ratio * 100) / 100 || w, lines: g.lines, arcs: g.arcs };
  } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    if (file.size > 300 * 1024) throw new Error('Gambar maksimal 300 KB agar sinkron ringan. Perkecil dulu, atau pakai SVG/DXF.');
    const url: string = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(new Error('Gagal membaca gambar.'));
      fr.readAsDataURL(file);
    });
    row = { ...base, format: 'IMG', w_m: opts.w_m && opts.w_m > 0 ? opts.w_m : 1, l_m: opts.l_m && opts.l_m > 0 ? opts.l_m : 1, image: url };
  } else throw new Error('Format belum didukung. Pakai DXF, SVG, PNG atau JPG.');
  await db.master_finishing_assets.put(row);
  return row;
}

export async function updateAsset(id: string, p: Partial<MasterFinishingAsset>) {
  await db.master_finishing_assets.update(id, { ...p, updated_at: new Date().toISOString() });
}
export async function deleteAsset(id: string) {
  await db.master_finishing_assets.delete(id);
}

/** Daftar aset (live) + mengisi registri gambar. Mengembalikan versi registri untuk dependensi useMemo. */
export function useFinishAssets(): { rows: MasterFinishingAsset[]; version: number } {
  const [state, setState] = useState<{ rows: MasterFinishingAsset[]; version: number }>({ rows: [], version: 0 });
  useEffect(() => {
    const sub = liveQuery(() => db.master_finishing_assets.toArray()).subscribe({
      next: (r) => {
        setFinishAssets(r);
        setState({ rows: r.sort((a, b) => a.name.localeCompare(b.name)), version: assetsVersion() });
      },
      error: () => setState({ rows: [], version: assetsVersion() }),
    });
    return () => sub.unsubscribe();
  }, []);
  return state;
}

// ---------- Revisi 20 Des: Master Desain Pintu ----------
/** target aset desain pintu (banyak baris boleh memakai target yang sama). */
export const DOOR_DESIGN_TARGET = 'DESAIN_PINTU';

/** Gambar (data URL / object URL) → JPEG terkompresi, sisi terpanjang ≤ max px. */
async function shrinkImage(src: string, max = 768, q = 0.82): Promise<{ url: string; w: number; h: number }> {
  const img: HTMLImageElement = await new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Gambar tidak bisa dibaca. Pakai JPG atau PNG.'));
    im.src = src;
  });
  const k = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * k));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * k));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return { url: cv.toDataURL('image/jpeg', q), w, h };
}

/** Garis DXF/SVG ternormalisasi → gambar PNG (garis gelap di atas warna kayu muda) untuk tekstur daun pintu. */
function rasterizeLines(lines: Seg[], arcs: Arc[], ratio: number): string {
  const h = 1024;
  const w = Math.max(64, Math.round(h / Math.max(0.2, ratio)));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#e8d2b0';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4b3621';
  g.lineWidth = Math.max(2, w / 160);
  g.beginPath();
  for (const [u1, v1, u2, v2] of lines) {
    g.moveTo(u1 * w, v1 * h);
    g.lineTo(u2 * w, v2 * h);
  }
  for (const [cu, cv2, r, a0, a1, rh] of arcs) {
    const span = ((a1 - a0 + 360) % 360) || 360;
    const n = Math.max(8, Math.round(span / 10));
    for (let i = 0; i <= n; i++) {
      const ang = ((a0 + (span * i) / n) * Math.PI) / 180;
      const x = (cu + r * Math.cos(ang)) * w;
      const y = (cv2 + (rh ?? r) * Math.sin(ang)) * h;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }
  g.stroke();
  return cv.toDataURL('image/png');
}

/**
 * Revisi 20 Des: impor desain pintu. Foto JPG/PNG/WEBP (berapa pun ukurannya, otomatis diperkecil ±768 px JPEG),
 * atau gambar garis DXF/SVG (dirender jadi gambar). DWG harus disimpan ulang sebagai DXF.
 */
export async function importDoorDesign(file: File, name?: string): Promise<MasterFinishingAsset> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'dwg') throw new Error('File DWG tidak bisa dibaca langsung. Simpan ulang sebagai DXF (AutoCAD/LibreCAD: Save As → DXF), atau pakai foto JPG/PNG.');
  const now = new Date().toISOString();
  const base = { asset_id: rabUid(), name: name || file.name.replace(/\.[^.]+$/, ''), target: DOOR_DESIGN_TARGET, created_at: now };
  let row: MasterFinishingAsset;
  if (ext === 'dxf' || ext === 'svg') {
    const txt = await file.text();
    const gm = ext === 'dxf' ? parseDxf(txt) : parseSvg(txt);
    const ratio = gm.h / (gm.w || 1);
    const url = rasterizeLines(gm.lines, gm.arcs, ratio);
    const shr = await shrinkImage(url, 768, 0.85);
    row = { ...base, format: ext === 'dxf' ? 'DXF' : 'SVG', w_m: 0.9, l_m: Math.round(0.9 * ratio * 100) / 100 || 2.1, image: shr.url };
  } else if (['png', 'jpg', 'jpeg', 'webp', 'heic', 'heif'].includes(ext) || file.type.startsWith('image/')) {
    const obj = URL.createObjectURL(file);
    try {
      const shr = await shrinkImage(obj);
      row = { ...base, format: 'IMG', w_m: 0.9, l_m: Math.round(0.9 * (shr.h / shr.w) * 100) / 100, image: shr.url };
    } finally {
      URL.revokeObjectURL(obj);
    }
  } else throw new Error('Format belum didukung. Pakai foto JPG/PNG, atau gambar garis DXF/SVG.');
  await db.master_finishing_assets.put(row);
  return row;
}
