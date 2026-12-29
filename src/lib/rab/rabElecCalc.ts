/**
 * Hitungan awal listrik, terang lampu, dan saran PK AC dari denah. Murni data: tanpa React & tanpa gambar.
 * Arus = VA ÷ 220 (satu fasa). Tegangan turun = 2 × I × L × ρ ÷ A ÷ 220.
 */
import type { RabElecDevice, RabMcb, RabRoom, RabSiteModel, RabWorkSheet } from '@/types/rab';
import { cablesOf, NYM_SIZES, nymOf, type Cable, type NymSize } from './rabCable';
import { mcbLoads, MCB_META, mcbTitle, mainPanel, panelMcbs, unitOf } from './rabElec';
import { trueCompass, type Compass } from './rabFacing';
import { roomHeights } from './rabFloorFinish';
import { floorName, isRooftopFloor } from './rabFloors';
import { isRooftopRoom } from './rabRooftop';
import { polyArea, type Pt } from './rabGeom';
import { allLamps, lampLumen, type PlacedLamp } from './rabLamp';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from './rabPlan';
import { isWetRoom } from './rabPlint';

export const VOLT = 220;
const RHO = 0.0175;
/** Faktor daya lampu LED & AC. */
const PF = 0.9;
/** Daya dugaan satu stopkontak (VA). */
export const SOCKET_VA = 200;
export const LAMP_USE = 0.8;
export const SOCKET_USE = 0.4;
export const SPARE = 1.2;
export const PLN = [450, 900, 1300, 2200, 3500, 4400, 5500, 6600, 7700, 10600, 11000, 13200, 16500, 23000];
/** Kuat hantar kabel NYM terpasang dalam pipa (A). */
export const CABLE_AMP: Record<number, number> = { 1.5: 15.7, 2.5: 22.6, 6: 38 };
const mm2Of = (s: NymSize) => Number(s.split('x')[1]);
export const plnFor = (va: number) => PLN.find((p) => p >= va - 1e-6) ?? null;
const r1 = (v: number) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- AC

export interface AcSize { pk: string; btu: number; watt: number }
export const AC_SIZES: AcSize[] = [
  { pk: '½', btu: 5000, watt: 389 },
  { pk: '¾', btu: 7000, watt: 610 },
  { pk: '1', btu: 9000, watt: 760 },
  { pk: '1½', btu: 12000, watt: 1020 },
  { pk: '2', btu: 18000, watt: 1660 },
  { pk: '2½', btu: 24000, watt: 2140 },
];
export interface AcIn { area: number; west?: boolean; top?: boolean; high?: boolean; people?: number; kitchen?: boolean }
/** Beban dingin (BTU/jam) dan alasannya. */
export function acLoad(o: AcIn): { btu: number; why: string[] } {
  const base = o.area * 500;
  const pct = (o.west ? 0.1 : 0) + (o.top ? 0.1 : 0) + (o.high ? 0.1 : 0);
  const p = Math.max(0, (o.people ?? 2) - 2);
  return {
    btu: Math.round(base * (1 + pct) + 600 * p + (o.kitchen ? 4000 : 0)),
    why: [...(o.west ? ['dinding luar menghadap barat'] : []), ...(o.top ? ['lantai teratas'] : []), ...(o.high ? ['plafon di atas 3 m'] : []), ...(p ? [`${o.people} orang`] : []), ...(o.kitchen ? ['ada dapur'] : [])],
  };
}
/** Ukuran terkecil yang cukup; di atas 2½ PK dibagi ke beberapa unit. */
export function acPick(btu: number): { size: AcSize; n: number } {
  for (let n = 1; ; n++) {
    const size = AC_SIZES.find((s) => s.btu * n >= btu - 1e-6);
    if (size) return { size, n };
  }
}

const NO_AC = /gudang|garasi|carport|tangga|hall|koridor|selasar|lorong|teras|balkon|foyer|laundry|cuci|jemur|taman|kolam|void|lift|shaft|musho?la kecil|pos jaga|open roof/i;
const ORDER: Compass[] = ['U', 'T', 'S', 'B'];
export interface AcRow { room: RabRoom; floor: number; area: number; people: number; btu: number; why: string[]; pick: { size: AcSize; n: number }; own: boolean; sockets: number }
/** Saran AC tiap ruangan yang lazim ber-AC, atau yang sudah punya stopkontak AC. */
export function acRows(site: RabSiteModel, ws: RabWorkSheet = {}): AcRow[] {
  const pos = layoutSite(site);
  const top = floorsOf(site).filter((f) => !isRooftopFloor(site, f)).pop();
  return site.rooms.flatMap((r): AcRow[] => {
    const rc = pos.get(r.id);
    const sockets = (r.elec || []).filter((d) => d.kind === 'STOPKONTAK' && d.use === 'AC').length;
    if (!rc || isRooftopRoom(site, r) || (!sockets && (r.area || isWetRoom(r.name) || NO_AC.test(r.name)))) return [];
    const poly = roomPolyOf(r, rc);
    const area = Math.abs(polyArea(poly));
    if (!sockets && area < 4) return [];
    const cw = poly.reduce((t, a, i) => { const b = poly[(i + 1) % poly.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0) > 0;
    const west = poly.some((a, i) => {
      if (r.sides[i] !== 'LUAR') return false;
      const b = poly[(i + 1) % poly.length];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      if (Math.hypot(dx, dy) < 0.3) return false;
      const [nx, ny] = cw ? [dy, -dx] : [-dy, dx];
      const side = ORDER[Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 1 : 3) : ny < 0 ? 0 : 2];
      return trueCompass(site, side) === 'B';
    });
    const set = ws.ac?.[r.id] || {};
    const people = set.people ?? 2;
    const { btu, why } = acLoad({ area, west, top: floorKey(r) === top, high: roomHeights(site, r).clear > 3.001, people, kitchen: /dapur|kitchen|pantry/i.test(r.name) });
    const own = AC_SIZES.find((s) => s.pk === set.pk);
    return [{ room: r, floor: floorKey(r), area, people, btu, why, pick: own ? { size: own, n: 1 } : acPick(btu), own: !!own, sockets }];
  });
}

// ---------------------------------------------------------------- beban panel

/** Jarak kabel dari asal ke ujung terjauhnya (m), mengikuti jalur kabel. */
export function cableReach(c: Cable): number {
  const key = (p: readonly number[]) => p.map((v) => Math.round(v * 50)).join(',');
  const adj = new Map<string, [string, number][]>();
  const put = (a: string, b: string, l: number) => adj.set(a, [...(adj.get(a) || []), [b, l]]);
  for (const s of c.segs) { const l = Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]); const [a, b] = [key(s.a), key(s.b)]; put(a, b, l); put(b, a, l); }
  const dist = new Map([[key(c.src), 0]]);
  const q = [key(c.src)];
  while (q.length) {
    const k = q.shift()!;
    for (const [n, l] of adj.get(k) || []) { const d = dist.get(k)! + l; if (d < (dist.get(n) ?? Infinity) - 1e-6) { dist.set(n, d); q.push(n); } }
  }
  const far = Math.max(0, ...c.tips.map((t) => dist.get(key(t.at)) ?? 0));
  // Jalur yang simpulnya tidak menyambung persis: pakai seluruh panjangnya (paling aman).
  return far > 0 ? Math.min(far, c.len) : c.len;
}
const drop = (amp: number, len: number, mm2: number) => (2 * amp * len * RHO) / mm2 / VOLT;

export interface LoadRow { m: RabMcb; title: string; amp: number; cable: string; mm2: number; what: string; va: number; use: number; a: number; len: number; drop: number; limit: number; bad: string[] }
export interface PanelLoad { d: RabElecDevice; room: RabRoom; floor: number; name: string; rows: LoadRow[]; spare: string[] }

const lampVa = (l: PlacedLamp) => l.watt / PF;
export function panelLoads(site: RabSiteModel, ws: RabWorkSheet = {}): PanelLoad[] {
  const lamps = allLamps(site);
  const cables = cablesOf(site);
  const ac = new Map(acRows(site, ws).map((r) => [r.room.id, r]));
  const panels = site.rooms.flatMap((r) => (r.elec || []).filter((d) => d.kind === 'PANEL').map((d) => ({ d, room: r, floor: floorKey(r) }))).sort((a, b) => a.floor - b.floor);
  const own = (p: (typeof panels)[number]) => {
    const load = mcbLoads(site, p);
    return panelMcbs(site, p.d, p.floor).filter((m) => m.role === 'AC' || m.role === 'STOPKONTAK' || m.role === 'LAMPU').map((m) => {
      const devs = load.get(m.id) || [];
      let [va, use] = [0, 0];
      let what = '';
      if (m.role === 'STOPKONTAK') { va = devs.length * SOCKET_VA; use = va * SOCKET_USE; what = `${devs.length} stopkontak`; }
      else if (m.role === 'AC') {
        const n = new Map<string, number>();
        for (const x of devs) n.set(x.room.id, (n.get(x.room.id) || 0) + 1);
        const parts: string[] = [];
        for (const [id, k] of n) {
          const a = ac.get(id);
          if (!a) continue;
          // Beban ruangan dibagi ke stopkontak AC-nya, sebab bisa tersebar di beberapa MCB.
          va += ((a.pick.size.watt * a.pick.n) / PF) * (k / Math.max(1, a.sockets));
          parts.push(`${a.room.name} (${a.pick.n > 1 ? `${a.pick.n} x ` : ''}${a.pick.size.pk} PK)`);
        }
        use = va;
        what = parts.join(', ') || `${devs.length} stopkontak AC`;
      } else {
        const keys = new Set(devs.flatMap((x) => (x.d.btn || []).flat()));
        const mine = lamps.filter((l) => keys.has(l.key) || keys.has(l.key.split('#')[0]));
        va = mine.reduce((s, l) => s + lampVa(l), 0);
        use = va * LAMP_USE;
        what = `${mine.length} lampu, ${devs.length} saklar`;
      }
      return { m, devs, va, use, what };
    });
  };
  const all = new Map(panels.map((p) => [p.d.id, own(p)]));
  const sum = (id: string) => (all.get(id) || []).reduce((s, x) => s + x.use, 0);
  return panels.map((p) => {
    const rows: LoadRow[] = [];
    const spare: string[] = [];
    const isMain = mainPanel(site, unitOf(p.room))?.d.id === p.d.id;
    const ups = panels.filter((q) => q !== p && unitOf(q.room) === unitOf(p.room));
    for (const m of panelMcbs(site, p.d, p.floor)) {
      const o = all.get(p.d.id)!.find((x) => x.m.id === m.id);
      const up = m.role === 'LANTAI' ? ups.find((q) => q.floor === (m.floor ?? 2)) : null;
      const use = o ? o.use : up ? sum(up.d.id) : m.role === 'SUMBER' ? sum(p.d.id) + (isMain ? ups.reduce((s, q) => s + sum(q.d.id), 0) : 0) : 0;
      const va = o ? o.va : use;
      const cs = cables.filter((c) => c.mcb === m.id || (m.role === 'SUMBER' && c.kind === 'LANTAI' && c.ends.includes(p.d.id)));
      if (o && !o.devs.length) { spare.push(mcbTitle(site, m)); continue; }
      if (m.role === 'LANTAI' && !up) { spare.push(mcbTitle(site, m)); continue; }
      const kind = cs[0]?.kind ?? (m.role as Cable['kind']);
      const size = nymOf(kind);
      const mm2 = mm2Of(size);
      const amp = Number(MCB_META[m.role].amp.slice(1));
      const a = va / VOLT;
      const len = Math.max(0, ...cs.map(cableReach));
      const limit = m.role === 'SUMBER' || m.role === 'LANTAI' ? 0.015 : m.role === 'LAMPU' ? 0.03 : 0.04;
      const dv = drop(a, len, mm2);
      const bad = [...(a > amp ? [`arus melebihi MCB ${amp} A`] : []), ...(amp > CABLE_AMP[mm2] ? ['MCB lebih besar dari kuat kabel'] : []), ...(dv > limit ? [`tegangan turun di atas ${r1(limit * 100).toLocaleString('id-ID')}%`] : [])];
      rows.push({ m, title: mcbTitle(site, m), amp, cable: NYM_SIZES.find((x) => x.size === size)!.label, mm2, what: o ? o.what : m.role === 'SUMBER' ? 'Seluruh beban panel ini' : `Rumah MCB ${floorName(site, m.floor ?? 2)}`, va, use, a, len, drop: dv, limit, bad });
    }
    return { ...p, name: `Rumah MCB ${floorName(site, p.floor)}${p.room.unit_k ? ` unit ${p.room.unit_k + 1}` : ''} (${p.room.name})`, rows, spare };
  });
}

export interface PowerSum { lampVa: number; socketVa: number; acVa: number; use: number; need: number; pln: number | null; amp: number; loose: { lamps: number; sockets: number } }
/** Beban seluruh rumah: semua alat yang tergambar, juga yang belum tersambung ke panel. */
export function powerSum(site: RabSiteModel, ws: RabWorkSheet = {}): PowerSum {
  const lamp = allLamps(site);
  const lv = lamp.reduce((s, l) => s + lampVa(l), 0);
  const socks = site.rooms.flatMap((r) => (r.elec || []).filter((d) => d.kind === 'STOPKONTAK' && d.use !== 'AC'));
  const sv = socks.length * SOCKET_VA;
  const av = acRows(site, ws).filter((a) => a.sockets).reduce((s, a) => s + (a.pick.size.watt * a.pick.n) / PF, 0);
  const use = lv * LAMP_USE + sv * SOCKET_USE + av;
  const btn = new Set(site.rooms.flatMap((r) => (r.elec || []).flatMap((d) => (d.btn || []).flat())));
  const floorsWithPanel = new Set(site.rooms.filter((r) => r.elec?.some((d) => d.kind === 'PANEL')).map(floorKey));
  return {
    lampVa: lv, socketVa: sv, acVa: av, use, need: use * SPARE, pln: plnFor(use * SPARE), amp: use / VOLT,
    loose: { lamps: lamp.filter((l) => !btn.has(l.key) && !btn.has(l.key.split('#')[0])).length, sockets: site.rooms.filter((r) => !floorsWithPanel.has(floorKey(r))).reduce((n, r) => n + (r.elec || []).filter((d) => d.kind === 'STOPKONTAK').length, 0) },
  };
}

// ---------------------------------------------------------------- terang lampu

/** Terang yang dianjurkan (lux), SNI 6197:2011 rumah tinggal, diambil batas bawahnya. */
export const luxNeed = (name: string): number => (/kamar mandi|\bkm\b|toilet|wc|dapur|kitchen|pantry/i.test(name) ? 250 : /teras|garasi|carport|balkon|gudang/i.test(name) ? 60 : /tangga|hall|koridor|selasar|lorong|foyer/i.test(name) ? 100 : 120);
export interface LuxRow { room: RabRoom; floor: number; area: number; n: number; lumen: number; kp: number; lux: number; need: number; wm2: number }
export function luxRows(site: RabSiteModel): LuxRow[] {
  const pos = layoutSite(site);
  const by = new Map<string, PlacedLamp[]>();
  for (const l of allLamps(site, undefined, pos)) if (!l.op) by.set(l.roomId, [...(by.get(l.roomId) || []), l]);
  return site.rooms.flatMap((r): LuxRow[] => {
    const rc = pos.get(r.id);
    if (!rc || isRooftopRoom(site, r) || (r.area && !by.has(r.id))) return [];
    const poly = roomPolyOf(r, rc);
    const area = Math.abs(polyArea(poly));
    if (area < 1) return [];
    const per = poly.reduce((s, a, i) => { const b: Pt = poly[(i + 1) % poly.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
    // Indeks ruang memakai tinggi lampu dari bidang kerja 0,75 m; pemakaian cahaya 0,45–0,85, dikali 0,8 karena lampu meredup & kotor.
    const idx = area / (Math.max(1, roomHeights(site, r).clear - 0.75) * (per / 2));
    const kp = Math.min(0.85, Math.max(0.45, 0.35 + 0.17 * idx)) * 0.8;
    const l = by.get(r.id) || [];
    const lumen = l.reduce((s, x) => s + lampLumen({ watt: x.watt, watt_free: true }, x.type, site), 0);
    return [{ room: r, floor: floorKey(r), area, n: l.length, lumen, kp, lux: (lumen * kp) / area, need: luxNeed(r.name), wm2: l.reduce((s, x) => s + x.watt, 0) / area }];
  });
}

/** Tahanan satu batang arde (ohm): ρ/(2πL) × (ln(4L/r) − 1), batang ½ inci. */
export const rodOhm = (len = 3, soil = 100, rad = 0.008) => (soil / (2 * Math.PI * len)) * (Math.log((4 * len) / rad) - 1);
