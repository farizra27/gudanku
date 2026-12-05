/**
 * RaB.Ku Tahap 4: Daftar Belanja material dari rincian modal (RAP).
 *
 * - Kebutuhan = jumlah rincian MATERIAL per baris, dikelompokkan per fase Gudangku baris itu.
 * - Stok gudang (material_stocks, hanya BACA) dipakai dulu untuk fase paling awal.
 * - Sisa kebutuhan dibulatkan ke satuan beli (kemasan) dari master material.
 * - Tanggal fase: dari fase proyek berjalan (project_progress_instances) bila ada, kalau tidak
 *   diperkirakan dari tanggal mulai proyek + durasi Master Progres Kerja.
 * - Batas beli = mulai fase − lama pesan (master material, kosong = 1 hari).
 * Modul ini murni (tanpa tulis); centang "sudah dibeli" disimpan di header RAB.
 */
import type { AppDatabaseSnapshot, MaterialRecord } from '@/types/database';
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { getBaseUnitLabel, getMaterialAvailableTotal, getUnitPricePerBase } from '@/lib/inventoryEngine';
import { normalizeWorkName } from './rabCalc';
import { isItemRow } from './rabSheet';

type Snap = Readonly<AppDatabaseSnapshot>;

export type Urgency = 'TERLAMBAT' | 'BELI_DULUAN' | 'NANTI' | 'FASE_SELESAI';
export const URGENCY_LABEL: Record<Urgency, string> = {
  TERLAMBAT: 'Terlambat pesan',
  BELI_DULUAN: 'Beli duluan',
  NANTI: 'Nanti',
  FASE_SELESAI: 'Fase selesai',
};
/** Jendela "beli duluan": batas beli jatuh dalam 7 hari ke depan. */
export const BUY_AHEAD_DAYS = 7;

export interface PhaseWindow {
  phaseId: string | null;
  name: string;
  order: number;
  start: string; // YYYY-MM-DD
  end: string;
  status: 'BELUM' | 'BERJALAN' | 'SELESAI';
  progressPct: number | null;
  estimated: boolean;
}

export interface ShoppingLine {
  key: string;
  materialId: string | null;
  name: string;
  unit: string;
  needQty: number;
  stockUsed: number;
  buyQty: number;
  /** Jumlah dalam satuan beli (kemasan) bila material terhubung & kemasan > 1 satuan dasar. */
  pack: { qty: number; unit: string; perPack: number } | null;
  pricePerUnit: number;
  cost: number;
  phase: PhaseWindow;
  leadDays: number;
  buyBy: string;
  urgency: Urgency;
  sources: string[];
}

export interface ShoppingCheck {
  at: string;
  by: string | null;
  qty: number;
  unit: string;
  cost: number;
}

const day = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * day));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Jendela waktu tiap fase untuk proyek RAB ini. */
export function phaseWindows(snapshot: Snap, projectId: string, today: string): Map<string | null, PhaseWindow> {
  const project = snapshot.projects.find((p) => p.project_id === projectId);
  const start0 = (project?.start_date || today).slice(0, 10);
  const inst = new Map(
    snapshot.project_progress_instances.filter((i) => i.project_id === projectId).map((i) => [i.progress_master_id, i])
  );
  const out = new Map<string | null, PhaseWindow>();
  let cursor = start0;
  const masters = [...snapshot.work_progress_masters].sort((a, b) => a.sequence_order - b.sequence_order);
  masters.forEach((m, idx) => {
    const i = inst.get(m.progress_master_id);
    let w: PhaseWindow;
    if (i) {
      const checks = snapshot.project_task_checklists.filter((c) => c.instance_id === i.instance_id);
      const done = checks.filter((c) => c.is_done).length;
      w = {
        phaseId: m.progress_master_id,
        name: m.progress_name,
        order: idx,
        start: (i.started_at || cursor).slice(0, 10),
        end: (i.due_date || cursor).slice(0, 10),
        status: i.status === 'SELESAI' ? 'SELESAI' : 'BERJALAN',
        progressPct: checks.length ? Math.round((done / checks.length) * 100) : null,
        estimated: false,
      };
    } else {
      const dur = Math.max(1, Math.round(Number(m.duration_days) || 1));
      w = { phaseId: m.progress_master_id, name: m.progress_name, order: idx, start: cursor, end: addDays(cursor, dur), status: 'BELUM', progressPct: null, estimated: true };
    }
    cursor = w.end > cursor ? w.end : cursor;
    out.set(m.progress_master_id, w);
  });
  out.set(null, { phaseId: null, name: 'Lain-lain (tanpa fase)', order: masters.length, start: start0, end: start0, status: 'BELUM', progressPct: null, estimated: true });
  return out;
}

function leadOf(m: MaterialRecord | undefined): number {
  const v = m?.lead_time_days;
  return v == null || !Number.isFinite(Number(v)) ? 1 : Math.max(0, Math.round(Number(v)));
}

export function buildShoppingList(
  snapshot: Snap,
  header: RabHeader,
  items: RabWorkItem[],
  breakdowns: RabRapBreakdown[],
  today: string = iso(new Date())
): { lines: ShoppingLine[]; windows: Map<string | null, PhaseWindow> } {
  const windows = phaseWindows(snapshot, header.project_id, today);
  const itemById = new Map(items.filter(isItemRow).map((i) => [i.id, i]));
  const matById = new Map(snapshot.materials.map((m) => [m.material_id, m]));

  // 1. Kumpulkan kebutuhan per (fase, material)
  type Acc = { materialId: string | null; name: string; unit: string; phaseId: string | null; qty: number; cost: number; sources: Set<string> };
  const acc = new Map<string, Acc>();
  for (const b of breakdowns) {
    if (b.cost_category !== 'MATERIAL') continue;
    const it = itemById.get(b.work_item_id);
    if (!it || it.rap_mode !== 'RINCI' || !(Number(b.qty) > 0)) continue;
    const phaseId = it.progress_master_id && windows.has(it.progress_master_id) ? it.progress_master_id : null;
    const mat = b.material_id ? matById.get(b.material_id) : undefined;
    const matKey = mat ? `m:${mat.material_id}` : `n:${normalizeWorkName(b.item_name)}|${normalizeWorkName(b.unit)}`;
    const key = `${phaseId || '-'}|${matKey}`;
    const a = acc.get(key) || {
      materialId: mat?.material_id ?? null,
      name: mat ? `${mat.material_name}${mat.size && mat.size !== '-' ? ` ${mat.size}` : ''}` : b.item_name,
      unit: mat ? getBaseUnitLabel(mat) : b.unit,
      phaseId,
      qty: 0,
      cost: 0,
      sources: new Set<string>(),
    };
    a.qty += Number(b.qty);
    a.cost += Number(b.qty) * Number(b.unit_price_rap || 0);
    a.sources.add(it.work_name);
    acc.set(key, a);
  }

  // 2. Stok gudang dipakai dulu untuk fase paling awal
  const list = [...acc.entries()].sort((x, y) => windows.get(x[1].phaseId)!.order - windows.get(y[1].phaseId)!.order);
  const stockLeft = new Map<string, number>();
  const horizon = addDays(today, BUY_AHEAD_DAYS);
  const lines: ShoppingLine[] = [];
  for (const [key, a] of list) {
    const mat = a.materialId ? matById.get(a.materialId) : undefined;
    let stockUsed = 0;
    if (mat) {
      if (!stockLeft.has(mat.material_id)) stockLeft.set(mat.material_id, Math.max(0, getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks)));
      const left = stockLeft.get(mat.material_id)!;
      stockUsed = Math.min(left, a.qty);
      stockLeft.set(mat.material_id, left - stockUsed);
    }
    const buyQty = r3(Math.max(0, a.qty - stockUsed));
    const perPack = mat ? Math.max(1, Number(mat.packs_per_box || 1)) * Math.max(1, Number(mat.pcs_per_pack || 1)) : 1;
    // Material terhubung: selalu dibulatkan ke satuan beli utuh (1,5 sak → 2 sak; 1.050 biji → 13 kubik).
    const pack = mat && buyQty > 0 ? { qty: Math.ceil(buyQty / perPack - 1e-9), unit: mat.purchase_unit, perPack } : null;
    const priceBase = mat ? getUnitPricePerBase(mat) : 0;
    const avgPrice = a.qty > 0 ? a.cost / a.qty : 0;
    const pricePerUnit = priceBase || avgPrice;
    const cost = (pack ? pack.qty * pack.perPack : buyQty) * pricePerUnit;
    const phase = windows.get(a.phaseId)!;
    const leadDays = leadOf(mat);
    const buyBy = addDays(phase.start, -leadDays);
    const urgency: Urgency = phase.status === 'SELESAI' ? 'FASE_SELESAI' : buyBy < today ? 'TERLAMBAT' : buyBy <= horizon ? 'BELI_DULUAN' : 'NANTI';
    lines.push({
      key,
      materialId: a.materialId,
      name: a.name,
      unit: a.unit,
      needQty: r3(a.qty),
      stockUsed: r3(stockUsed),
      buyQty,
      pack,
      pricePerUnit,
      cost: Math.round(cost),
      phase,
      leadDays,
      buyBy,
      urgency,
      sources: [...a.sources],
    });
  }
  return { lines, windows };
}

/** Ringkasan per material (seluruh fase) untuk tab "Semua material". */
export function totalsByMaterial(lines: ShoppingLine[]) {
  const m = new Map<string, { name: string; unit: string; need: number; stock: number; buy: number; cost: number }>();
  for (const l of lines) {
    const k = l.key.split('|').slice(1).join('|');
    const t = m.get(k) || { name: l.name, unit: l.unit, need: 0, stock: 0, buy: 0, cost: 0 };
    t.need += l.needQty;
    t.stock += l.stockUsed;
    t.buy += l.buyQty;
    t.cost += l.cost;
    m.set(k, t);
  }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}
