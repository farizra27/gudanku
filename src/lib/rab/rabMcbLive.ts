/**
 * Listrik di 3D saat MCB atau meteran dimatikan: kabel, alat, dan lampu mana yang ikut mati. Hanya untuk tampilan, tidak
 * disimpan. Murni data: tanpa React & three.
 */
import type { RabSiteModel } from '@/types/rab';
import { cablesOf, type Cable } from './rabCable';
import { feedOf } from './rabFlow';
import { allElec, mainPanel, mcbLoads, panelMcbs, unitOf, type PlacedElec } from './rabElec';

export interface McbLive {
  /** Kabel yang tidak bertegangan. */
  dead: Set<string>;
  /** Kabel yang tidak dialiri arus: yang mati, ditambah kabel utama yang bebannya sudah mati semua. */
  still: Set<string>;
  /** MCB yang tidak meneruskan listrik: dimatikan sendiri, atau sumbernya mati. */
  mcbs: Set<string>;
  /** Saklar & stopkontak yang mati. */
  devs: Set<string>;
  lamps: Set<string>;
}
export const ALL_LIVE: McbLive = { dead: new Set(), still: new Set(), mcbs: new Set(), devs: new Set(), lamps: new Set() };

export function mcbLive(site: RabSiteModel, mcbOff: ReadonlySet<string>, meterOff: ReadonlySet<string>): McbLive {
  if (!mcbOff.size && !meterOff.size) return ALL_LIVE;
  const out: McbLive = { dead: new Set(), still: new Set(), mcbs: new Set(), devs: new Set(), lamps: new Set() };
  const devs = allElec(site);
  const cables = cablesOf(site);
  const has = new Set(cables.map((c) => c.id));
  const panels = devs.filter((p) => p.d.kind === 'PANEL');
  const mcbs = new Map(panels.map((p) => [p.d.id, panelMcbs(site, p.d, p.floor)]));
  const mainOf = (p: PlacedElec) => panels.find((q) => q.d.id === mainPanel(site, unitOf(p.room))?.d.id);
  /** Listrik sampai di Rumah MCB ini (sebelum MCB sumbernya). */
  const fedMemo = new Map<string, boolean>();
  const fed = (p: PlacedElec): boolean => {
    const hit = fedMemo.get(p.d.id);
    if (hit != null) return hit;
    const main = mainOf(p);
    let ok = true;
    if (!main || main.d.id === p.d.id) {
      const m = devs.find((d) => d.d.kind === 'METER' && unitOf(d.room) === unitOf(p.room)) ?? devs.find((d) => d.d.kind === 'METER');
      ok = !m || !meterOff.has(m.d.id);
    } else {
      const m = mcbs.get(main.d.id)!.find((x) => x.role === 'LANTAI' && x.floor === p.floor);
      ok = !m || (!mcbOff.has(m.id) && open(main));
    }
    fedMemo.set(p.d.id, ok);
    return ok;
  };
  /** Listrik sampai di MCB pembaginya. */
  const open = (p: PlacedElec) => {
    const s = mcbs.get(p.d.id)!.find((m) => m.role === 'SUMBER');
    return fed(p) && !(s && mcbOff.has(s.id));
  };
  for (const p of panels) {
    const loads = mcbLoads(site, p);
    for (const m of mcbs.get(p.d.id)!) {
      const src = m.role === 'SUMBER';
      const on = (src ? fed(p) : open(p)) && !mcbOff.has(m.id);
      if (!on) out.mcbs.add(m.id);
      if (src ? !fed(p) : !on) out.dead.add(m.id);
      if (!on) for (const x of loads.get(m.id) || []) out.devs.add(x.d.id);
    }
  }
  // Saklar → lampu: mati bila kabel MCB yang memasok saklarnya mati.
  const from = (c: Cable) => feedOf(site, c).some((f) => out.dead.has(f.c.id));
  for (const c of cables) if (c.sw && from(c)) out.dead.add(c.id);
  const lit = new Set<string>();
  for (const c of cables) if (c.kind === 'TOMBOL') for (const k of c.ends) (out.dead.has(c.id) ? out.lamps : lit).add(k);
  for (const k of lit) out.lamps.delete(k);

  // Arus hanya ada bila masih ada beban yang menyala di ujungnya.
  for (const id of out.dead) out.still.add(id);
  const busy = (p: PlacedElec): boolean =>
    open(p) && mcbs.get(p.d.id)!.some((m) => {
      if (m.role === 'SUMBER' || out.dead.has(m.id) || !has.has(m.id)) return false;
      const up = m.role === 'LANTAI' ? panels.find((q) => q.floor === m.floor && q.d.id !== p.d.id && unitOf(q.room) === unitOf(p.room)) : null;
      const ok = m.role !== 'LANTAI' || (!!up && busy(up));
      if (!ok) out.still.add(m.id);
      return ok;
    });
  for (const p of panels) if (!busy(p)) {
    for (const m of mcbs.get(p.d.id)!) if (m.role === 'SUMBER') out.still.add(m.id);
    const main = mainOf(p);
    if (main && main !== p) for (const m of mcbs.get(main.d.id)!) if (m.role === 'LANTAI' && m.floor === p.floor) out.still.add(m.id);
  }
  return out;
}
