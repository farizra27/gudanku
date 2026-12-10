/**
 * Update 10 Des 2026 — Edit Nama Task di entri Opname Proyek (Riwayat Opname & timeline Detail Material).
 *  - Nama task lama di satu opname bisa diganti nama baru (Input Manual maupun task otomatis/berjalan).
 *  - Jumlah opname TIDAK berubah; kalimat pemakaian & catatan ikut memakai nama baru.
 *  - Nama baru yang sudah ada di Master Task → entri dipindah ke task itu.
 *  - Centang "Ganti juga di Master Task" (khusus task Input Manual): semua riwayat task itu ikut berganti.
 *  - Task Input Manual lama yang tidak dipakai lagi disembunyikan (merged_into_task_id), riwayat tetap tersimpan.
 *  - Jejak: task_renamed_from / task_renamed_by / task_renamed_at di transaksi.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser, getBaseUnitLabel } from './inventoryEngine';
import { mergeTaskMasters } from './notulen11Engine';
import { findTaskMasterByName } from './opnameUsage';
import type { AppDatabaseSnapshot, MaterialTransaction, TaskMaster, TaskMasterRequirement } from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const MANUAL_SUFFIX = ' (Input Manual)';
const MASTER_SUFFIX = ' (Master Task)';

/** Akhiran label task di transaksi: "(Input Manual)", "(Master Task)" atau "(Nama Progres)" untuk task berjalan. */
function splitTaskLabel(t: MaterialTransaction): { name: string; suffix: string } {
  const label = (t.task_name || '').trim();
  if (label.endsWith(MANUAL_SUFFIX)) return { name: label.slice(0, -MANUAL_SUFFIX.length), suffix: MANUAL_SUFFIX };
  if (label.endsWith(MASTER_SUFFIX)) return { name: label.slice(0, -MASTER_SUFFIX.length), suffix: MASTER_SUFFIX };
  if (t.task_checklist_id) {
    const m = /^(.*) (\([^()]*\))$/.exec(label);
    if (m) return { name: m[1], suffix: ` ${m[2]}` };
  }
  return { name: label, suffix: '' };
}

/** Nama task opname tanpa akhiran (untuk isi awal pop-up). */
export function getOpnameTaskBareName(t: MaterialTransaction): string {
  return splitTaskLabel(t).name;
}

export function canRenameOpnameTask(t: MaterialTransaction): boolean {
  return t.trx_type === 'OPNAME_PROYEK';
}

/** Task Master Input Manual dari entri ini (yang bisa ikut diganti namanya di Master Task). */
export function getOpnameManualMaster(snapshot: AppDatabaseSnapshot, t: MaterialTransaction): TaskMaster | null {
  if (t.task_checklist_id || !t.task_master_id) return null;
  const m = snapshot.task_masters.find((x) => x.task_master_id === t.task_master_id);
  return m && m.is_manual_opname_input && !m.merged_into_task_id ? m : null;
}

function replaceName(text: string | null | undefined, oldName: string, newName: string): string | null {
  if (!text) return text ?? null;
  if (!oldName || !text.includes(oldName)) return text;
  return text.split(oldName).join(newName);
}

function isTaskUsedElsewhere(snapshot: AppDatabaseSnapshot, taskId: string, excludeTrxIds: Set<string>): boolean {
  return (
    snapshot.material_transactions.some((x) => x.task_master_id === taskId && !excludeTrxIds.has(x.trx_id)) ||
    snapshot.project_task_checklists.some((c) => c.task_master_id === taskId) ||
    snapshot.progress_task_mappings.some((m) => m.task_master_id === taskId)
  );
}

export async function renameOpnameTask(
  snapshot: AppDatabaseSnapshot,
  trxId: string,
  newNameRaw: string,
  opts: { alsoMaster?: boolean } = {}
): Promise<{ moved: boolean; scope: number }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Edit Nama Task Opname');
  const trx = snapshot.material_transactions.find((t) => t.trx_id === trxId);
  if (!trx || !canRenameOpnameTask(trx)) throw new Error('Entri opname proyek tidak ditemukan.');
  const newName = newNameRaw.trim().replace(/\s+/g, ' ');
  if (newName.length < 3) throw new Error('Nama task minimal 3 huruf.');
  const { name: oldName } = splitTaskLabel(trx);
  if (oldName.toLowerCase() === newName.toLowerCase()) throw new Error('Nama task baru masih sama dengan yang lama.');

  const isAuto = Boolean(trx.task_checklist_id);
  const manualMaster = getOpnameManualMaster(snapshot, trx);
  const alsoMaster = Boolean(opts.alsoMaster && manualMaster);
  const match = findTaskMasterByName(snapshot, newName);
  const targetMatch = match && match.task_master_id !== manualMaster?.task_master_id ? match : undefined;
  const now = new Date().toISOString();

  const targets = alsoMaster
    ? snapshot.material_transactions.filter((x) => x.trx_type === 'OPNAME_PROYEK' && x.task_master_id === manualMaster!.task_master_id && !x.task_checklist_id)
    : [trx];
  const targetIds = new Set(targets.map((x) => x.trx_id));

  // Gabung seluruh task Input Manual ke task yang sudah ada (kebutuhan & riwayat ikut pindah).
  if (alsoMaster && targetMatch) {
    await mergeTaskMasters(snapshot, targetMatch.task_master_id, manualMaster!.task_master_id);
  }

  let newMasterId: string | null = null;
  let newMaster: TaskMaster | null = null;
  let newReq: TaskMasterRequirement | null = null;
  if (!isAuto && !targetMatch && !alsoMaster) {
    // Nama baru belum ada di Master Task → otomatis jadi task Input Manual baru (sama seperti form opname).
    const mat = snapshot.materials.find((m) => m.material_id === trx.material_id);
    newMasterId = uuid();
    newMaster = {
      task_master_id: newMasterId,
      task_name: newName,
      task_detail: `Input manual (Edit Nama Task opname${mat ? ` ${mat.material_name}` : ''})`,
      estimated_duration_days: 1,
      scale_by_land_area: false,
      duration_unit: 'HARI',
      duration_value: 1,
      created_at: now,
      is_manual_opname_input: true,
      manual_input_at: now,
      merged_into_task_id: null,
    };
    if (mat) {
      newReq = {
        task_req_id: uuid(),
        task_master_id: newMasterId,
        item_type: 'MATERIAL',
        asset_id: null,
        material_id: mat.material_id,
        item_name: mat.material_name,
        item_size: mat.size || '-',
        qty_required: 1,
        unit: getBaseUnitLabel(mat),
      };
    }
  }

  await db.transaction('rw', [db.task_masters, db.task_master_requirements, db.material_transactions], async () => {
    if (newMaster) {
      await db.task_masters.put(newMaster);
      if (newReq) await db.task_master_requirements.put(newReq);
    }
    if (alsoMaster && !targetMatch) {
      await db.task_masters.update(manualMaster!.task_master_id, { task_name: newName, manual_input_at: now });
    }
    for (const t of targets) {
      const cur = splitTaskLabel(t);
      let label: string;
      let taskMasterId = t.task_master_id ?? null;
      if (isAuto) {
        label = `${newName}${cur.suffix}`;
        if (targetMatch) taskMasterId = targetMatch.task_master_id;
      } else if (targetMatch) {
        label = `${targetMatch.task_name}${targetMatch.is_manual_opname_input ? MANUAL_SUFFIX : MASTER_SUFFIX}`;
        taskMasterId = targetMatch.task_master_id;
      } else if (newMasterId) {
        label = `${newName}${MANUAL_SUFFIX}`;
        taskMasterId = newMasterId;
      } else {
        label = `${newName}${cur.suffix || MANUAL_SUFFIX}`;
      }
      const shownName = targetMatch && !isAuto ? targetMatch.task_name : newName;
      await db.material_transactions.update(t.trx_id, {
        task_name: label,
        task_master_id: taskMasterId,
        usage_note: replaceName(t.usage_note, cur.name, shownName),
        notes: replaceName(t.notes, cur.name, shownName),
        task_renamed_from: cur.name,
        task_renamed_by: user!.user_id,
        task_renamed_at: now,
      });
    }
    // Task Input Manual lama yang sudah tidak dipakai disembunyikan (riwayat tetap ada).
    if (manualMaster && !alsoMaster && !isTaskUsedElsewhere(snapshot, manualMaster.task_master_id, targetIds)) {
      const into = targetMatch?.task_master_id || newMasterId;
      if (into) await db.task_masters.update(manualMaster.task_master_id, { merged_into_task_id: into });
    }
  });
  return { moved: Boolean(targetMatch), scope: targets.length };
}
