/**
 * Update 5 Des 2026: Progres Kerja & Task yang berkaitan dengan satu barang (Aset SKU / Material),
 * untuk tab "Progres Kerja" di Detail Unit.
 */
import type { AppDatabaseSnapshot, ItemType, ProjectTaskChecklist } from '@/types/database';

export interface ItemMasterUsage {
  progress_master_id: string;
  sequence_order: number;
  progress_name: string;
  /** Nama task yang membutuhkan barang ini; '(langsung di progres)' bila kebutuhan langsung tanpa induk task. */
  tasks: string[];
}

export interface ItemProjectUsage {
  instance_id: string;
  project_id: string;
  project_name: string;
  owner_name: string;
  progress_master_id: string;
  sequence_order: number;
  progress_name: string;
  phase_status: string;
  tasks: Array<Pick<ProjectTaskChecklist, 'checklist_id' | 'task_name' | 'is_done'>>;
}

const DIRECT = '(langsung di progres)';

function matches(r: { item_type: ItemType; asset_id: string | null; material_id: string | null }, kind: ItemType, id: string) {
  return r.item_type === kind && (kind === 'ASET' ? r.asset_id === id : r.material_id === id);
}

/** taskMasterId → nama task; progressMasterId → set nama task (atau DIRECT). */
export function getItemMasterUsage(snapshot: AppDatabaseSnapshot, kind: ItemType, id: string): ItemMasterUsage[] {
  const taskIds = new Set(snapshot.task_master_requirements.filter((r) => matches(r, kind, id)).map((r) => r.task_master_id));
  const byProgress = new Map<string, Set<string>>();
  const add = (pmId: string, label: string) => {
    if (!byProgress.has(pmId)) byProgress.set(pmId, new Set());
    byProgress.get(pmId)!.add(label);
  };
  for (const m of snapshot.progress_task_mappings) {
    if (!taskIds.has(m.task_master_id)) continue;
    const t = snapshot.task_masters.find((x) => x.task_master_id === m.task_master_id);
    if (t) add(m.progress_master_id, t.task_name);
  }
  for (const r of snapshot.progress_master_requirements) {
    if (!matches(r, kind, id)) continue;
    const parent = r.parent_task_master_id ? snapshot.task_masters.find((x) => x.task_master_id === r.parent_task_master_id) : undefined;
    add(r.progress_master_id, parent ? parent.task_name : DIRECT);
  }
  const out: ItemMasterUsage[] = [];
  byProgress.forEach((names, pmId) => {
    const pm = snapshot.work_progress_masters.find((w) => w.progress_master_id === pmId);
    if (!pm) return;
    out.push({ progress_master_id: pmId, sequence_order: pm.sequence_order, progress_name: pm.progress_name, tasks: Array.from(names) });
  });
  // Task yang tidak masuk progres mana pun tetap ditampilkan (grup tanpa fase)
  const mapped = new Set(snapshot.progress_task_mappings.map((m) => m.task_master_id));
  const loose = Array.from(taskIds)
    .filter((tid) => !mapped.has(tid))
    .map((tid) => snapshot.task_masters.find((t) => t.task_master_id === tid)?.task_name)
    .filter((n): n is string => Boolean(n));
  if (loose.length) out.push({ progress_master_id: '', sequence_order: Number.MAX_SAFE_INTEGER, progress_name: 'Belum masuk Progres Kerja', tasks: loose });
  return out.sort((a, b) => a.sequence_order - b.sequence_order);
}

/** Fase proyek (proyek belum selesai) yang memakai barang ini, beserta status task terkait. */
export function getItemProjectUsage(snapshot: AppDatabaseSnapshot, kind: ItemType, id: string): ItemProjectUsage[] {
  const usage = getItemMasterUsage(snapshot, kind, id).filter((u) => u.progress_master_id);
  if (usage.length === 0) return [];
  const taskIds = new Set(snapshot.task_master_requirements.filter((r) => matches(r, kind, id)).map((r) => r.task_master_id));
  for (const r of snapshot.progress_master_requirements) if (matches(r, kind, id) && r.parent_task_master_id) taskIds.add(r.parent_task_master_id);
  const out: ItemProjectUsage[] = [];
  for (const inst of snapshot.project_progress_instances) {
    const u = usage.find((x) => x.progress_master_id === inst.progress_master_id);
    if (!u) continue;
    const proj = snapshot.projects.find((p) => p.project_id === inst.project_id);
    if (!proj || proj.status === 'SELESAI') continue;
    const tasks = snapshot.project_task_checklists
      .filter((c) => c.instance_id === inst.instance_id && taskIds.has(c.task_master_id))
      .map((c) => ({ checklist_id: c.checklist_id, task_name: c.task_name, is_done: c.is_done }));
    out.push({
      instance_id: inst.instance_id,
      project_id: proj.project_id,
      project_name: proj.project_name,
      owner_name: proj.owner_name,
      progress_master_id: inst.progress_master_id,
      sequence_order: inst.sequence_order,
      progress_name: inst.progress_name,
      phase_status: inst.status,
      tasks,
    });
  }
  return out.sort((a, b) => a.project_name.localeCompare(b.project_name) || a.sequence_order - b.sequence_order);
}
