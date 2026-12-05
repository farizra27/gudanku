/**
 * RaB.Ku — pembaca data AplikasiGudangku (READ-ONLY / SELECT saja).
 *
 * Semua fungsi di sini hanya menerima `AppDatabaseSnapshot` (salinan baca) dan mengembalikan nilai
 * turunan. Tidak ada import `db` dan tidak ada penulisan ke tabel Gudangku: projects,
 * work_progress_masters, project_task_checklists, materials, assets (Asset_SKUs), price_references
 * (price_history), material_stocks, material_transactions.
 */
import type { AppDatabaseSnapshot, MaterialRecord, ProjectRecord } from '@/types/database';
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { getBaseUnitLabel, getUnitPricePerBase, isWarehouseLocation } from '@/lib/inventoryEngine';
import { normalizeWorkName, type PhaseRef } from './rabCalc';

type Snap = Readonly<AppDatabaseSnapshot>;

/** Tab fase dari Master Progres Kerja (urut sequence_order). */
export function getPhases(snapshot: Snap): PhaseRef[] {
  const floorName = new Map((snapshot.floor_masters || []).map((f) => [f.floor_master_id, f.floor_name]));
  return [...snapshot.work_progress_masters]
    .sort((a, b) => a.sequence_order - b.sequence_order)
    .map((p) => {
      const fl = p.floor_master_id ? floorName.get(p.floor_master_id) : undefined;
      return fl ? { id: p.progress_master_id, name: p.progress_name, floorName: fl } : { id: p.progress_master_id, name: p.progress_name };
    });
}

/** Task Gudangku → fase (progress_task_mappings), untuk tebakan fase otomatis baris RAB. */
export function getTaskPhasePairs(snapshot: Snap): { name: string; phaseId: string }[] {
  const taskById = new Map(snapshot.task_masters.map((t) => [t.task_master_id, t.task_name]));
  const out: { name: string; phaseId: string }[] = [];
  for (const m of snapshot.progress_task_mappings) {
    const n = taskById.get(m.task_master_id);
    if (n) out.push({ name: n, phaseId: m.progress_master_id });
  }
  return out;
}

export function getProject(snapshot: Snap, projectId: string): ProjectRecord | undefined {
  return snapshot.projects.find((p) => p.project_id === projectId);
}

// ---------------------------------------------------------------------------
// Harga & stok untuk laci Mode Rinci
// ---------------------------------------------------------------------------
export interface MaterialPickInfo {
  material: MaterialRecord;
  unit: string; // satuan dasar (sama dengan material_transactions.quantity)
  pricePerBase: number;
  lastRefPrice: number | null; // harga terakhir di Riwayat Harga (price_references)
  sisaProyekQty: number; // saldo stok SISA_PROYEK (satuan dasar)
}

export function getMaterialPickInfo(snapshot: Snap, materialId: string): MaterialPickInfo | null {
  const material = snapshot.materials.find((m) => m.material_id === materialId);
  if (!material) return null;
  const refs = (snapshot.price_references || [])
    .filter((r) => r.material_id === materialId)
    .sort((a, b) => a.price_date.localeCompare(b.price_date));
  const sisaProyekQty = snapshot.material_stocks
    .filter((s) => s.material_id === materialId && s.stock_source === 'SISA_PROYEK')
    .reduce((sum, s) => sum + Math.max(0, Number(s.qty_available || 0)), 0);
  return {
    material,
    unit: getBaseUnitLabel(material),
    pricePerBase: getUnitPricePerBase(material),
    lastRefPrice: refs.length ? Number(refs[refs.length - 1].price) : null,
    sisaProyekQty,
  };
}

export interface AssetPickInfo {
  assetId: string;
  name: string;
  category: string;
  healthyInWarehouse: number; // unit Sehat yang ada di gudang (milik sendiri)
  purchasePrice: number;
}

export function getAssetPickList(snapshot: Snap): AssetPickInfo[] {
  const units = snapshot.asset_units || [];
  return snapshot.assets
    .filter((a) => !a.is_archived && !a.is_dummy)
    .map((a) => ({
      assetId: a.asset_id,
      name: `${a.asset_name}${a.size ? ` ${a.size}` : ''}`,
      category: a.category || 'Lainnya',
      healthyInWarehouse: units.filter(
        (u) => u.asset_id === a.asset_id && u.condition_status === 'Sehat' && !u.repair_pending_id && isWarehouseLocation(u.current_location)
      ).length,
      purchasePrice: Number(a.purchase_price || 0),
    }))
    .sort((x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name));
}

export function getMaterialPickList(snapshot: Snap): MaterialPickInfo[] {
  return snapshot.materials
    .map((m) => getMaterialPickInfo(snapshot, m.material_id))
    .filter((x): x is MaterialPickInfo => Boolean(x))
    .sort((a, b) => (a.material.category || '').localeCompare(b.material.category || '') || a.material.material_name.localeCompare(b.material.material_name));
}

// ---------------------------------------------------------------------------
// Co-Pilot Checklist per tab fase
// ---------------------------------------------------------------------------
export interface CopilotEntry {
  key: string;
  label: string;
  source: 'TASK' | 'KEBUTUHAN' | 'CHECKLIST_PROYEK';
  budgeted: boolean;
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normalizeWorkName(a).split(' ').filter((w) => w.length > 2));
  const tb = new Set(normalizeWorkName(b).split(' ').filter((w) => w.length > 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hit = 0;
  ta.forEach((w) => {
    if (tb.has(w)) hit += 1;
  });
  return hit / Math.min(ta.size, tb.size);
}

export function isBudgeted(label: string, items: RabWorkItem[]): boolean {
  const n = normalizeWorkName(label);
  return items.some((it) => {
    const w = normalizeWorkName(it.work_name);
    return Boolean(w) && (w.includes(n) || n.includes(w) || tokenOverlap(label, it.work_name) >= 0.6);
  });
}

export function getCopilotChecklist(snapshot: Snap, projectId: string, phaseId: string, phaseItems: RabWorkItem[]): CopilotEntry[] {
  const out: CopilotEntry[] = [];
  const seen = new Set<string>();
  const push = (label: string, source: CopilotEntry['source']) => {
    const k = normalizeWorkName(label);
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push({ key: `${source}:${k}`, label, source, budgeted: isBudgeted(label, phaseItems) });
  };
  const taskById = new Map(snapshot.task_masters.map((t) => [t.task_master_id, t]));
  snapshot.progress_task_mappings
    .filter((m) => m.progress_master_id === phaseId)
    .sort((a, b) => a.task_order - b.task_order)
    .forEach((m) => {
      const t = taskById.get(m.task_master_id);
      if (t) push(t.task_name, 'TASK');
    });
  // Checklist task proyek ini (project_task_checklists lewat project_progress_instances)
  const instIds = new Set(
    snapshot.project_progress_instances.filter((i) => i.project_id === projectId && i.progress_master_id === phaseId).map((i) => i.instance_id)
  );
  snapshot.project_task_checklists.filter((c) => instIds.has(c.instance_id)).forEach((c) => push(c.task_name, 'CHECKLIST_PROYEK'));
  // Kebutuhan standar fase (material/alat) — sebagai pengingat item yang sering terlupa
  snapshot.progress_master_requirements
    .filter((r) => r.progress_master_id === phaseId)
    .forEach((r) => push(`${r.item_name}${r.item_size ? ` ${r.item_size}` : ''}`, 'KEBUTUHAN'));
  return out;
}

// ---------------------------------------------------------------------------
// [HIGHLIGHT TRACE: GUARDRAIL-V1] Budget Guardrail Dual-Mode (Beta • Kontrol Budget v1)
// ---------------------------------------------------------------------------
export interface GuardrailMaterialRow {
  materialId: string;
  name: string;
  unit: string;
  quotaQty: number;
  usedQty: number;
  quotaRp: number;
  usedRp: number;
}

export interface GuardrailPhaseRow {
  phaseId: string;
  phaseName: string;
  isActivePhase: boolean;
  rapPhase: number; // RAP fase (sebelum contingency)
  usedRp: number; // pemakaian material bersih gudang (KELUAR_PROYEK − RETUR_SISA_PROYEK)
  pct: number;
  status: 'AMAN' | 'WASPADA' | 'LEWAT';
  rinciMaterials: GuardrailMaterialRow[]; // Mode Rinci: kuota per material
}

export interface GuardrailResult {
  rows: GuardrailPhaseRow[];
  unmappedRp: number; // transaksi di luar jendela fase mana pun
  totalUsedRp: number;
  totalRap: number;
}

/**
 * [HIGHLIGHT TRACE: GUARDRAIL-V1]
 * Realisasi pemakaian bersih material per fase = KELUAR_PROYEK − RETUR_SISA_PROYEK (material_transactions,
 * proyek ini, KELUAR yang masih menunggu Cross-Check tidak dihitung). Transaksi dipetakan ke fase
 * berdasarkan tanggal transaksi terhadap jendela fase proyek (project_progress_instances: mulai fase s.d.
 * fase berikutnya dimulai).
 *   - Mode Rinci : kuota volume & rupiah per material dari laci rincian vs pemakaian material tsb di fase itu.
 *   - Mode Cepat : total RAP fase vs total rupiah pemakaian material bersih di fase itu.
 */
export function computeBudgetGuardrail(
  snapshot: Snap,
  header: RabHeader,
  phases: PhaseRef[],
  items: RabWorkItem[],
  breakdowns: RabRapBreakdown[]
): GuardrailResult {
  const projectId = header.project_id;
  const instances = snapshot.project_progress_instances
    .filter((i) => i.project_id === projectId)
    .sort((a, b) => (a.started_at || '').localeCompare(b.started_at || '') || a.sequence_order - b.sequence_order);
  const activeInst = instances.find((i) => i.status === 'AKTIF' || i.status === 'MENUNGGU_KONFIRMASI_OWNER');
  const phaseOf = (ts: string): string | null => {
    let found: string | null = null;
    for (const inst of instances) {
      if ((inst.started_at || '') <= ts) found = inst.progress_master_id;
      else break;
    }
    return found;
  };

  // material_id → fase → {qty, rp}
  const usage = new Map<string, Map<string, { qty: number; rp: number }>>();
  let unmappedRp = 0;
  for (const t of snapshot.material_transactions) {
    if (t.project_id !== projectId) continue;
    let sign = 0;
    if (t.trx_type === 'KELUAR_PROYEK' && t.crosscheck_status !== 'MENUNGGU_CROSSCHECK') sign = 1;
    else if (t.trx_type === 'RETUR_SISA_PROYEK') sign = -1;
    if (!sign) continue;
    const qty = Number(t.qty_received_good ?? t.quantity ?? 0) * sign;
    const rp = qty * Number(t.unit_price || 0);
    const ph = phaseOf(t.created_at);
    if (!ph) {
      unmappedRp += rp;
      continue;
    }
    const byPhase = usage.get(t.material_id) || new Map<string, { qty: number; rp: number }>();
    const cur = byPhase.get(ph) || { qty: 0, rp: 0 };
    cur.qty += qty;
    cur.rp += rp;
    byPhase.set(ph, cur);
    usage.set(t.material_id, byPhase);
  }

  const matName = new Map(snapshot.materials.map((m) => [m.material_id, m]));
  const bdByItem = new Map<string, RabRapBreakdown[]>();
  breakdowns.forEach((b) => bdByItem.set(b.work_item_id, [...(bdByItem.get(b.work_item_id) || []), b]));

  const rows: GuardrailPhaseRow[] = phases.map((ph) => {
    const phItems = items.filter((i) => (i.progress_master_id || '') === ph.id);
    const rapPhase = phItems.reduce((s, i) => s + Number(i.volume) * Number(i.unit_price_rap), 0);
    let usedRp = 0;
    usage.forEach((byPhase) => {
      usedRp += byPhase.get(ph.id)?.rp || 0;
    });
    const quota = new Map<string, GuardrailMaterialRow>();
    for (const it of phItems.filter((i) => i.rap_mode === 'RINCI')) {
      for (const b of bdByItem.get(it.id) || []) {
        if (b.cost_category !== 'MATERIAL' || !b.material_id) continue;
        const m = matName.get(b.material_id);
        const row = quota.get(b.material_id) || {
          materialId: b.material_id,
          name: m ? `${m.material_name}${m.size ? ` ${m.size}` : ''}` : b.item_name,
          unit: b.unit,
          quotaQty: 0,
          usedQty: 0,
          quotaRp: 0,
          usedRp: 0,
        };
        row.quotaQty += Number(b.qty);
        // SISA_PROYEK (Rp. 0 di RAP) tetap dihitung kuota volumenya; rupiah kuota memakai harga pasar
        const priceRef = b.is_sisa_proyek_or_owned && m ? getUnitPricePerBase(m) : Number(b.unit_price_rap);
        row.quotaRp += Number(b.qty) * priceRef;
        quota.set(b.material_id, row);
      }
    }
    quota.forEach((row) => {
      const u = usage.get(row.materialId)?.get(ph.id);
      row.usedQty = u?.qty || 0;
      row.usedRp = u?.rp || 0;
    });
    const pct = rapPhase > 0 ? (usedRp / rapPhase) * 100 : usedRp > 0 ? 999 : 0;
    return {
      phaseId: ph.id,
      phaseName: ph.name,
      isActivePhase: activeInst?.progress_master_id === ph.id,
      rapPhase,
      usedRp,
      pct,
      status: pct > 100 ? 'LEWAT' : pct >= 80 ? 'WASPADA' : 'AMAN',
      rinciMaterials: Array.from(quota.values()),
    };
  });
  return {
    rows,
    unmappedRp,
    totalUsedRp: rows.reduce((s, r) => s + r.usedRp, 0) + unmappedRp,
    totalRap: rows.reduce((s, r) => s + r.rapPhase, 0),
  };
}
