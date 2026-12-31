/**
 * Update 22 Des: satu daftar balok yang bisa diedit di kanvas untuk filter Tampilan yang aktif — balok/ring/sloof buatan
 * user DAN yang asli buatan sistem. Balok asli baru dijadikan data sendiri saat benar-benar diubah: segmen aslinya
 * masuk beams_removed / sloof_removed dan penggantinya disimpan di beams_added / sloof_added (auto_key = asalnya),
 * sehingga bisa dikembalikan ke asli kapan saja dan denah, 3D, serta RAB memakai hasil edit.
 */
import type { RabSiteModel } from '@/types/rab';
import { rabUid } from './rabId';
import { areaBeamEdges } from './rabAreaStruct';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { areaWallBeams, autoBeamSegs, beamAtTop, beamFiltersFor, beamKey, belowRooftop, manualBeamH, manualBeamLayer, manualBeamW, parseBeamKey, sloofSegments, structureOf, type BeamFilter } from './rabStructure';
import { beamDimsAt, isRingFloor } from './rabElevation';
import { mergeIntervals } from './rabRooms';

export type EditBeamKind = 'INDUK' | 'ANAK' | 'RING' | 'SLOOF';

export interface EditBeam {
  id: string;
  layer: BeamFilter;
  kind: EditBeamKind;
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w?: number;
  h?: number;
  attach?: 'SAME' | 'BELOW' | 'FREE';
  /** Kunci segmen asli: ada + auto = masih asli sistem; ada tanpa auto = hasil edit dari balok asli. */
  key?: string;
  auto?: boolean;
  /** Di puncak dinding `floor` (bukan di bawah dak `floor`); lihat beamAtTop. */
  top?: boolean;
  /** Ring di puncak dinding Area yang rendah: tingginya ikut dinding itu, jadi hanya bisa dihapus / dipulihkan. */
  fixed?: boolean;
}

export type EditBeamPatch = Partial<Pick<EditBeam, 'x1' | 'y1' | 'x2' | 'y2' | 'w' | 'h' | 'kind'>>;

/** Jarak titik ke ruas balok (m). */
export function beamDist(b: Pick<EditBeam, 'x1' | 'y1' | 'x2' | 'y2'>, x: number, y: number): number {
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - b.x1) * dx + (y - b.y1) * dy) / L2));
  return Math.hypot(x - (b.x1 + t * dx), y - (b.y1 + t * dy));
}

/** Ukuran bawaan (tanpa ukuran sendiri). */
export function editBeamDefaults(site: RabSiteModel, b: Pick<EditBeam, 'kind'>): { w: number; h: number } {
  if (b.kind === 'SLOOF') {
    const st = structureOf(site);
    return { w: st.sloof_w, h: st.sloof_h };
  }
  return { w: manualBeamW(site, b.kind), h: manualBeamH(site, b.kind) };
}

/** Balok yang tampil di lantai ini untuk filter aktif. Buatan user lebih dulu supaya menang saat bertumpuk. */
export function editBeams(site: RabSiteModel, floor: number, filters: BeamFilter[], pos: Map<string, Rect> = layoutSite(site)): { list: EditBeam[]; removed: EditBeam[] } {
  const list: EditBeam[] = [];
  const removed: EditBeam[] = [];
  const replaced = new Set([...(site.beams_added || []), ...(site.sloof_added || [])].map((b) => b.auto_key).filter(Boolean));
  const put = (b: EditBeam, gone?: boolean) => {
    if (!gone) list.push(b);
    else if (!replaced.has(b.key)) removed.push(b);
  };
  // Lantai tepat di bawah Rooftop: Balok Ring = Balok Struktur Lantai milik Rooftop (data yang sama).
  const rf = filters.includes('RING') ? belowRooftop(site, floor) : null;
  const single = floorsOf(site).length < 2;
  const hasBalok = beamFiltersFor(site, floor).includes('BALOK');
  for (const b of site.beams_added || []) {
    const top = beamAtTop(b, single);
    // Balok yang jenisnya diganti di lantai bawah saat lantai itu masih teratas = balok penopang lantai ini.
    const under = b.at === 'TOP' && b.kind !== 'RING' && b.floor === floor - 1 && hasBalok;
    if (b.floor !== floor && (b.floor !== rf || top) && !under) continue;
    const layer = under ? 'BALOK' : b.floor === rf ? 'RING' : manualBeamLayer(site, floor, b);
    if (layer === 'BALOK' && !hasBalok) continue;
    if (filters.includes(layer)) list.push({ id: b.id, layer, kind: b.kind, floor: b.floor, ...(top ? { top } : {}), x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, w: b.w, h: b.h, attach: b.attach, key: b.auto_key });
  }
  if (filters.includes('SLOOF')) {
    const keyOf = new Map((site.sloof_added || []).map((s) => [s.id, s.auto_key]));
    const autos: [EditBeam, boolean][] = [];
    for (const g of sloofSegments(site, pos, true)) {
      const base = { layer: 'SLOOF' as const, kind: 'SLOOF' as const, floor, x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 };
      if (g.manual_id) list.push({ ...base, id: `S:${g.manual_id}`, w: g.w, h: g.h, key: keyOf.get(g.manual_id) });
      else autos.push([{ ...base, id: `AS:${g.key}`, key: g.key, auto: true }, !!g.removed]);
    }
    const gone = new Set(site.sloof_removed || []);
    for (const [p, q] of areaBeamEdges(site, floor, 'SLOOF', true)) {
      const key = beamKey(floor, p[0], p[1], q[0], q[1], true);
      autos.push([{ layer: 'SLOOF', kind: 'SLOOF', floor, x1: p[0], y1: p[1], x2: q[0], y2: q[1], id: `AS:${key}`, key, auto: true }, gone.has(key)]);
    }
    for (const [b, g] of autos) put(b, g);
  }
  for (const layer of ['BALOK', 'RING'] as const) {
    if (!filters.includes(layer)) continue;
    // Balok di puncak dinding lantai teratas = ring balok; di bawah dak lantai atas = balok induk.
    const roof = layer === 'RING' && rf != null;
    const src = layer === 'BALOK' ? floor - 1 : floor;
    const at = { floor: roof ? rf : floor, ...(layer === 'RING' && !roof ? { top: true } : {}) };
    // Jenisnya sama dengan hitungan besi: di bawah Rooftop dan di lantai teratas = ring balok.
    const main = isRingFloor(site, src) ? ('RING' as const) : ('INDUK' as const);
    /** Ukuran asli hanya dicatat bila berbeda dari ukuran proyek untuk jenisnya. */
    const own = (kind: 'INDUK' | 'RING', d: { w: number; h: number }) => (d.w !== manualBeamW(site, kind) || d.h !== manualBeamH(site, kind) ? { w: d.w, h: d.h } : {});
    for (const g of autoBeamSegs(site, floor, layer, pos, true)) {
      const ofArea = g.key.startsWith('A');
      const kind = ofArea && !at.top ? 'INDUK' : main;
      const b: EditBeam = { id: `AB:${layer}:${g.key}`, layer, kind, ...at, x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2, key: g.key, auto: true, attach: !at.top && !ofArea ? 'BELOW' : undefined, ...(g.w && g.h ? own(kind, { w: g.w, h: g.h }) : ofArea ? {} : own(kind, beamDimsAt(site, src))) };
      put(b, g.removed);
    }
    // Balok di atas dinding Area, supaya bisa dipilih & dihapus seperti balok dinding ruangan.
    const gone = new Set(site.beams_removed || []);
    const area = (s: RabSiteModel, removed: boolean) => {
      for (const g of areaWallBeams(s, src, pos)) {
        if (gone.has(g.key) !== removed) continue;
        put({ id: `AW:${layer}:${g.key}`, layer, kind: g.kind, ...at, x1: g.a[0], y1: g.a[1], x2: g.b[0], y2: g.b[1], key: g.key, auto: true, attach: at.top ? undefined : 'BELOW', ...own(g.kind, g), ...(g.low ? { fixed: true } : {}) }, removed);
      }
    };
    area(site, false);
    if (gone.size) area({ ...site, beams_removed: undefined }, true);
  }
  return { list, removed };
}

const orU = <T,>(a: T[]): T[] | undefined => (a.length ? a : undefined);

/** Ubah satu balok. Balok asli sistem otomatis dijadikan balok sendiri. Mengembalikan id baru (bisa berganti). */
export function patchEditBeam(site: RabSiteModel, b: EditBeam, p: EditBeamPatch): { site: RabSiteModel; id: string } {
  if (b.fixed) return { site, id: b.id };
  const { kind: pk, ...geo } = p;
  if (b.kind === 'SLOOF') {
    if (!b.auto) return { site: { ...site, sloof_added: (site.sloof_added || []).map((m) => (`S:${m.id}` === b.id ? { ...m, ...geo } : m)) }, id: b.id };
    const id = rabUid();
    return {
      id: `S:${id}`,
      site: { ...site, sloof_removed: [...(site.sloof_removed || []), b.key!], sloof_added: [...(site.sloof_added || []), { id, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, ...geo, auto_key: b.key }] },
    };
  }
  const kind = pk && pk !== 'SLOOF' ? pk : b.kind;
  // Jenis boleh berganti, letaknya tetap: dicatat hanya bila berbeda dari letak bawaan jenis itu.
  const at = beamAtTop({ kind }, floorsOf(site).length < 2) === !!b.top ? undefined : b.top ? ('TOP' as const) : ('BELOW' as const);
  if (!b.auto)
    return {
      id: b.id,
      site: {
        ...site,
        beams_added: (site.beams_added || []).map((m) => {
          if (m.id !== b.id) return m;
          const { at: _at, ...rest } = m;
          return { ...rest, ...geo, kind, ...(at ? { at } : {}) };
        }),
      },
    };
  // Ukuran asli milik jenis lamanya; jenis baru memakai ukuran proyeknya sendiri.
  const size = b.w && kind === b.kind ? { w: b.w, h: b.h } : {};
  const id = rabUid();
  return {
    id,
    site: {
      ...site,
      beams_removed: [...(site.beams_removed || []), b.key!],
      beams_added: [...(site.beams_added || []), { id, floor: b.floor, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, ...size, ...geo, kind, ...(at ? { at } : {}), ...(b.attach ? { attach: b.attach } : {}), auto_key: b.key }],
    },
  };
}

/**
 * Balok asli lain yang bertumpuk dengan `b` (balok dinding, balok dinding Area, Balok Induk Area di garis yang sama).
 * 3D hanya menampakkan satu dari tumpukan itu, jadi tanpa ini balok yang baru dihapus terlihat masih ada. Yang ikut:
 * balok yang sebagian besar berada di ruas `b`, dan Balok Induk Area yang seluruhnya tertutup balok dinding.
 */
function stackedKeys(site: RabSiteModel, b: EditBeam): string[] {
  if (b.fixed) return [];
  const layer: BeamFilter = b.layer === 'RING' && !b.top ? 'BALOK' : b.layer; // ring di bawah Rooftop = balok lantai Rooftop
  const near = editBeams(site, b.floor, [layer]).list.filter((q) => q.auto && !q.fixed && q.key !== b.key);
  /** Bagian ruas `g` yang berimpit dengan garis `o` (m di sepanjang `o`). */
  const span = (o: EditBeam, g: EditBeam): [number, number][] => {
    const L = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) || 1;
    const [ux, uy] = [(o.x2 - o.x1) / L, (o.y2 - o.y1) / L];
    const at = (x: number, y: number) => ({ t: (x - o.x1) * ux + (y - o.y1) * uy, off: Math.abs((x - o.x1) * uy - (y - o.y1) * ux) });
    const [p, q] = [at(g.x1, g.y1), at(g.x2, g.y2)];
    if (p.off > 0.05 || q.off > 0.05) return [];
    const [lo, hi] = [Math.max(0, Math.min(p.t, q.t)), Math.min(L, Math.max(p.t, q.t))];
    return hi - lo > 0.05 ? [[lo, hi]] : [];
  };
  const sum = (iv: [number, number][]) => mergeIntervals(iv).reduce((n, [x, y]) => n + y - x, 0);
  const area = (q: EditBeam) => !!q.key?.startsWith('A');
  return near.flatMap((q) => {
    const mine = span(q, b);
    if (!mine.length) return [];
    const L = Math.hypot(q.x2 - q.x1, q.y2 - q.y1);
    const under = area(q) && !area(b) && sum([...mine, ...near.filter((o) => !area(o)).flatMap((o) => span(q, o))]) > L - 0.15;
    return under || sum(mine) > L * 0.7 ? [q.key!] : [];
  });
}

/** Hapus balok. Yang asli (atau hasil edit dari yang asli) tetap bisa dipulihkan. */
export function removeEditBeam(site: RabSiteModel, b: EditBeam): RabSiteModel {
  if (b.kind === 'SLOOF') {
    if (b.auto) return { ...site, sloof_removed: [...(site.sloof_removed || []), b.key!] };
    return { ...site, sloof_added: orU((site.sloof_added || []).filter((m) => `S:${m.id}` !== b.id)) };
  }
  if (b.auto) return { ...site, beams_removed: [...(site.beams_removed || []), b.key!, ...stackedKeys(site, b)] };
  return { ...site, beams_added: orU((site.beams_added || []).filter((m) => m.id !== b.id)) };
}

/** Kembalikan balok ke bentuk asli buatan sistem. */
export function restoreEditBeam(site: RabSiteModel, b: Pick<EditBeam, 'kind' | 'key'>): RabSiteModel {
  if (!b.key) return site;
  if (b.kind === 'SLOOF')
    return { ...site, sloof_removed: orU((site.sloof_removed || []).filter((k) => k !== b.key)), sloof_added: orU((site.sloof_added || []).filter((m) => m.auto_key !== b.key)) };
  return { ...site, beams_removed: orU((site.beams_removed || []).filter((k) => k !== b.key)), beams_added: orU((site.beams_added || []).filter((m) => m.auto_key !== b.key)) };
}

/**
 * Ruangan digeser (dx, dy): balok/sloof asli yang sudah diubah atau dihapus di sisi-sisi ruangan itu ikut pindah, supaya
 * tidak tertinggal dan balok aslinya tidak muncul lagi. Sisi yang dipakai bersama ruangan lain tetap di tempat.
 */
export function moveBeamsWithRoom(site: RabSiteModel, roomId: string, dx: number, dy: number, pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  if (!site.beams_removed?.length && !site.sloof_removed?.length) return site;
  const room = site.rooms.find((r) => r.id === roomId);
  const rc = pos.get(roomId);
  if (!room || !rc) return site;
  const fl = floorKey(room);
  const onRoom = (id: string, g: { x1: number; y1: number; x2: number; y2: number }) => {
    const r = site.rooms.find((x) => x.id === id);
    const c = pos.get(id);
    if (!r || !c) return false;
    const p = roomPolyOf(r, c);
    return p.some((a, i) => {
      const b = p[(i + 1) % p.length];
      const s = { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
      return beamDist(s, g.x1, g.y1) < 0.03 && beamDist(s, g.x2, g.y2) < 0.03;
    });
  };
  const others = site.rooms.filter((r) => r.id !== roomId && floorKey(r) === fl).map((r) => r.id);
  const lowest = floorsOf(site)[0] === fl;
  const moved = new Map<string, string>();
  const rk = (key: string, sloof: boolean) => {
    const g = parseBeamKey(sloof && !/^A?-?[\d.]+:/.test(key) ? `${fl}:${key}` : key);
    if (!g || g.area || g.floor !== fl || !onRoom(roomId, g) || others.some((id) => onRoom(id, g))) return key;
    const k = beamKey(fl, g.x1 + dx, g.y1 + dy, g.x2 + dx, g.y2 + dy);
    const out = sloof ? k.slice(k.indexOf(':') + 1) : k;
    moved.set(key, out);
    return out;
  };
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const mv = <T extends { auto_key?: string; x1: number; y1: number; x2: number; y2: number }>(b: T): T => {
    const k = b.auto_key ? moved.get(b.auto_key) : undefined;
    return k ? { ...b, auto_key: k, x1: r3(b.x1 + dx), y1: r3(b.y1 + dy), x2: r3(b.x2 + dx), y2: r3(b.y2 + dy) } : b;
  };
  const br = site.beams_removed?.map((k) => rk(k, false));
  const sr = lowest ? site.sloof_removed?.map((k) => rk(k, true)) : site.sloof_removed;
  if (!moved.size) return site;
  return { ...site, beams_removed: br, sloof_removed: sr, beams_added: site.beams_added?.map(mv), sloof_added: site.sloof_added?.map(mv) };
}
