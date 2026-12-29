/**
 * DWG Notulen 01 T6b: ekspor PDF denah (vektor, tanpa pustaka) dengan kombinasi filter Tampilan / Tampilkan.
 * Satu halaman per lantai (A3 lanskap). Garis dinding yang tertimpa tapak tangga dibersihkan.
 */
import { wallBeamPrims } from './rabWallBeam';
import { cablePrims } from './rabCable';
import { netPrims } from './rabPipeNet';
import { boxPrims } from './rabPipeBox';
import { plintPrims } from './rabPlint';
import { EXTERIOR_LAYERS } from './rabExterior';
import { drawFloor, floorKey, floorsOf, roomPolyOf, unitCopiesFor, type Prim } from './rabPlan';
import { dimensionPrimsMulti } from './rabPlanExtras';
import { measurePrims } from './rabMeasure';
import { beamFiltersFor, beamPrims, hangerPrims, structurePrims, type BeamFilter } from './rabStructure';
import { stairGeometry, stairHit, stairsOn } from './rabStairs';
import { primHidden, type HideExtra } from './rabHide';
import type { DimMode, RabSiteModel } from '@/types/rab';

export type PdfExtra = 'CAKAR' | 'KOLOM' | 'GANTUNG' | 'BERSIH' | 'NO_PEIL' | 'NO_STAIR_IND' | 'PLINT' | 'LISTRIK' | 'PIPA' | HideExtra;

export interface PdfViewOpts {
  showStruct: boolean;
  beam: BeamFilter[];
  extra: PdfExtra[];
  viewStair: boolean;
  viewRoom: boolean;
  dims: boolean;
  dimModes: DimMode[];
  /** Notulen 02: cetak hitam-putih (semua garis & teks hitam). */
  mono?: boolean;
}

export const PDF_STROKE: Record<Prim['layer'], string> = {
  TANAH: '#15803d', // 26 Des: batas bidang tanah
  LISPLANG: '#9a3412',
  TOPIAN: '#7c3aed', // Revisi 17 Des: topian / kanopi beton
  JALAN: '#57534e', // Revisi 17 Des: jalan
  AS: '#ef4444',
  DINDING: '#0f172a',
  PINTU: '#16a34a',
  JENDELA: '#ca8a04', // Revisi 15 Des: kuning emas (biru = pipa air bersih, coklat = air kotor)
  TEKS: '#334155',
  KOLOM: '#c026d3',
  PONDASI: '#64748b',
  DIMENSI: '#0284c7',
  CATATAN: '#64748b',
  TANGGA: '#b45309',
  SLOOF: '#0d9488',
  BALOK: '#7c3aed',
  RING: '#ea580c',
  AREA: '#16a34a',
  VEGETASI: '#15803d',
  KENDARAAN: '#475569',
  PAGAR: '#92400e',
  GANTUNG: '#be185d',
  PIPA: '#0284c7',
  SANITASI: '#a21caf',
  PEIL: '#b45309',
  FURNITUR: '#57534e',
  PLINT: '#c2410c',
  ATAP: '#7c3aed',
  PLAFON: '#7c3aed',
  LISTRIK: '#d97706',
  KABEL: '#c99500', // Update 22 Des: lampu & kelistrikan
};

type Bounds = { x0: number; y0: number; x1: number; y1: number };

/** Primitif lantai sesuai kombinasi filter (sama dengan tampilan editor), tanpa catatan. */
export function viewPrims(site: RabSiteModel, floor: number, o: PdfViewOpts): { prims: Prim[]; bounds: Bounds } {
  const dr = drawFloor(site, floor, { stairInd: !o.extra.includes('NO_STAIR_IND') });
  const base = [
    ...structurePrims(site, floor).filter((q) => o.showStruct || (q.layer === 'PONDASI' && o.extra.includes('CAKAR')) || (q.layer === 'KOLOM' && o.extra.includes('KOLOM'))),
    ...(o.extra.includes('GANTUNG') ? [...hangerPrims(site, dr.openings), ...wallBeamPrims(site, floor)] : []),
    ...beamFiltersFor(site, floor)
      .filter((k) => o.beam.includes(k))
      .flatMap((k) => beamPrims(site, floor, k, dr.pos)),
    ...dr.prims,
    ...(o.dims ? dimensionPrimsMulti(site, floor, o.dimModes) : []),
    ...(o.dims ? measurePrims(site, floor) : []),
  ];
  const copies = unitCopiesFor(site, floor, dr);
  let prims = [...base, ...copies.prims];
  const b = dr.bounds;
  const bounds = { x0: Math.min(b.x0, copies.bounds.x0), y0: Math.min(b.y0, copies.bounds.y0), x1: Math.max(b.x1, copies.bounds.x1), y1: Math.max(b.y1, copies.bounds.y1) };

  // Tampilan: View Tangga menyembunyikan ruangan yang tertutup penuh tangga; View Ruangan menyembunyikan tangga.
  const stairs = stairsOn(site.stairs, floor);
  const geos = stairs.map((s) => stairGeometry(s));
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const hiddenRects: { x: number; y: number; w: number; h: number }[] = [];
  if (o.viewStair) {
    for (const r of rooms) {
      const rc = dr.pos.get(r.id);
      if (!rc) continue;
      const pts = roomPolyOf(r, rc);
      if (geos.some((g) => pts.every((q) => stairHit(g, q[0], q[1])))) hiddenRects.push(rc);
    }
  }
  const inHidden = (p: Prim) => {
    if (!hiddenRects.length) return false;
    const pts: [number, number][] = p.k === 'L' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.k === 'A' ? [[p.cx, p.cy]] : [[p.x, p.y]];
    const e = 0.04;
    return hiddenRects.some((rc) => pts.every(([x, y]) => x > rc.x + e && x < rc.x + rc.w - e && y > rc.y + e && y < rc.y + rc.h - e));
  };
  // Dinding yang tertimpa tapak tangga dibersihkan HANYA pada bagian yang benar-benar di dalam tapak
  // (kedua sisi garis di dalam tapak). Dinding yang bersinggungan dengan tepi tangga tetap tercetak utuh.
  const deep = (x: number, y: number, nx: number, ny: number) =>
    geos.some((g) => stairHit(g, x + nx * 0.03, y + ny * 0.03) && stairHit(g, x - nx * 0.03, y - ny * 0.03));
  const clipStair = (p: Prim): Prim[] => {
    if (p.k !== 'L' || p.layer !== 'DINDING' || !geos.length) return [p];
    const L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
    if (L < 1e-6) return [p];
    const nx = -(p.y2 - p.y1) / L;
    const ny = (p.x2 - p.x1) / L;
    const steps = Math.max(1, Math.ceil(L / 0.02));
    const out: Extract<Prim, { k: 'L' }>[] = [];
    let start: number | null = null;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const inside = deep(p.x1 + (p.x2 - p.x1) * t, p.y1 + (p.y2 - p.y1) * t, nx, ny);
      if (!inside && start == null) start = t;
      if ((inside || i === steps) && start != null) {
        const end = inside ? (i - 1) / steps : t;
        if (end > start) out.push({ ...p, x1: p.x1 + (p.x2 - p.x1) * start, y1: p.y1 + (p.y2 - p.y1) * start, x2: p.x1 + (p.x2 - p.x1) * end, y2: p.y1 + (p.y2 - p.y1) * end });
        start = null;
      }
    }
    return out.length === 1 && out[0].x1 === p.x1 && out[0].y1 === p.y1 && out[0].x2 === p.x2 && out[0].y2 === p.y2 ? [p] : out;
  };
  if (o.extra.includes('LISTRIK')) prims = [...prims, ...cablePrims(site, floor)];
  if (site.pipe_boxes?.length) prims = [...prims, ...boxPrims(site, floor)];
  if (o.extra.includes('PIPA')) prims = [...prims, ...netPrims(site, floor)];
  if (o.extra.includes('PLINT')) prims = [...prims, ...plintPrims(site, floor)];
  const has = (k: PdfExtra) => o.extra.includes(k);
  const hide = { furn: has('NO_FURN'), elec: has('NO_LISTRIK'), pipe: has('NO_PIPA'), topian: has('NO_TOPIAN') };
  prims = prims
    .filter((p) => !primHidden(p, hide))
    .filter((p) => !(o.viewRoom && p.layer === 'TANGGA'))
    .filter((p) => !(o.extra.includes('BERSIH') && p.layer === 'AS'))
    // Revisi 14 Des: di Bersih, Dinding Dempet Tetangga tidak ditebalkan.
    .filter((p) => !(o.extra.includes('BERSIH') && p.k === 'L' && p.layer === 'DINDING' && p.w === 1.5))
    .filter((p) => !(o.extra.includes('NO_PEIL') && p.layer === 'PEIL'))
    .filter((p) => !inHidden(p))
    .flatMap(clipStair);
  return { prims, bounds };
}

const hex = (c: string) => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(' ');
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
const latin1 = (s: string) => s.replace(/[\\()]/g, (m) => '\\' + m).replace(/[^\x20-\x7e\xa0-\xff]/g, '?');

export interface PdfPage {
  title: string;
  prims: Prim[];
  bounds: Bounds;
}

/** Ukuran halaman A3 lanskap (pt) dan penempatan denah di dalamnya; dipakai PDF & pratinjaunya. */
export const PDF_PAGE = { W: 1191, H: 842, M: 40 };
export function pageFit(b: Bounds): { sc: number; X: (x: number) => number; /** Dari atas halaman. */ Y: (y: number) => number } {
  const { W, H, M } = PDF_PAGE;
  const pad = 1.4; // ruang untuk garis dimensi di luar batas bangunan
  const x0 = b.x0 - pad;
  const y0 = b.y0 - pad;
  const bw = Math.max(0.5, b.x1 - b.x0 + 2 * pad);
  const bh = Math.max(0.5, b.y1 - b.y0 + 2 * pad);
  const sc = Math.min((W - M * 2) / bw, (H - M * 2 - 24) / bh);
  const ox = M + (W - M * 2 - bw * sc) / 2 - x0 * sc;
  const oy = M + 24 + (H - M * 2 - 24 - bh * sc) / 2;
  return { sc, X: (x) => ox + x * sc, Y: (y) => oy + (y - y0) * sc };
}
/** Tebal garis lapisan di halaman (pt). */
export const pdfLineW = (l: Prim['layer'], sc: number) => Math.max(0.3, (l === 'AS' || l === 'DIMENSI' ? 0.012 : 0.025) * sc);
export const pdfTextH = (h: number, sc: number) => Math.max(2.5, h * sc);

/** Bangun file PDF (A3 lanskap, satu halaman per lantai). */
export function buildPdf(pages: PdfPage[], docTitle: string, mono = false): Uint8Array {
  const col = (l: Prim['layer']) => (mono ? '0 0 0' : hex(PDF_STROKE[l]));
  const { W, H, M } = PDF_PAGE;
  const objs: string[] = [];
  const add = (s: string) => objs.push(s) && objs.length;
  // 1 katalog, 2 pages, 3 font; halaman mulai di 4
  const pageIds: number[] = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('PAGES_PLACEHOLDER');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  for (const pg of pages) {
    const fit = pageFit(pg.bounds);
    const sc = fit.sc;
    const X = fit.X;
    const Y = (y: number) => H - fit.Y(y); // y dunia ke bawah → PDF ke atas
    const c: string[] = [];
    c.push(`0 g BT /F1 12 Tf ${M} ${H - M + 4} Td (${latin1(pg.title)}) Tj ET`);
    let cur = '';
    for (const p of pg.prims) {
      if (p.k !== 'T' && p.layer !== cur) {
        cur = p.layer;
        c.push(`${col(p.layer)} RG ${n2(pdfLineW(p.layer, sc))} w ${p.layer === 'AS' || p.layer === 'PONDASI' ? '[4 2] 0 d' : '[] 0 d'}`);
      }
      if (p.k === 'L' && p.w && p.w !== 1) {
        // Revisi 10 Des malam: garis tebal (mis. Dempet Tetangga) → tebal sementara lalu kembali ke tebal lapisan.
        const base = pdfLineW(p.layer, sc);
        c.push(`${n2(base * p.w)} w ${n2(X(p.x1))} ${n2(Y(p.y1))} m ${n2(X(p.x2))} ${n2(Y(p.y2))} l S ${n2(base)} w`);
      } else if (p.k === 'L') c.push(`${n2(X(p.x1))} ${n2(Y(p.y1))} m ${n2(X(p.x2))} ${n2(Y(p.y2))} l S`);
      else if (p.k === 'A') {
        const steps = Math.max(8, Math.ceil(Math.abs(p.a1 - p.a0) / 10));
        const pts: string[] = [];
        for (let i = 0; i <= steps; i++) {
          const a = ((p.a0 + ((p.a1 - p.a0) * i) / steps) * Math.PI) / 180;
          pts.push(`${n2(X(p.cx + p.r * Math.cos(a)))} ${n2(Y(p.cy + p.r * Math.sin(a)))} ${i ? 'l' : 'm'}`);
        }
        c.push(pts.join(' ') + ' S');
      } else {
        const size = pdfTextH(p.h, sc);
        const w = p.text.length * size * 0.5;
        const rad = ((p.rot || 0) * Math.PI) / 180;
        const cs = Math.cos(-rad);
        const sn = Math.sin(-rad);
        const tx = X(p.x) - (w / 2) * cs;
        const ty = Y(p.y) - (w / 2) * sn - size * 0.35;
        c.push(`${col(p.layer)} rg BT /F1 ${n2(size)} Tf ${n2(cs)} ${n2(sn)} ${n2(-sn)} ${n2(cs)} ${n2(tx)} ${n2(ty)} Tm (${latin1(p.text)}) Tj ET`);
      }
    }
    const stream = c.join('\n');
    const contentId = objs.length + 2; // halaman = objs.length+1, konten = +2
    const pageId = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objs[1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] >>`;
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${latin1(docTitle)}) >> >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}

/** PDF semua lantai atau satu lantai dengan filter terpilih. */
export function planPdf(site: RabSiteModel, title: string, floors: number[], o: PdfViewOpts): Uint8Array {
  const all = floorsOf(site);
  const list = (floors.length ? floors : all).filter((f) => all.includes(f));
  return buildPdf(
    list.map((f) => {
      const v = viewPrims(site, f, o);
      return { title: `${title} · Lantai ${f}`, prims: v.prims, bounds: v.bounds };
    }),
    title,
    !!o.mono,
  );
}
