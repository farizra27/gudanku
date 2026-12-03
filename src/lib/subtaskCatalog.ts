/**
 * Update 3 Des 2026 21:00 — Master Sub-task GLOBAL (reusable, nama unik).
 *
 *  - Tabel `subtask_masters`: satu nama sub-task = satu data (cek tanpa beda huruf besar/kecil & spasi).
 *  - Master Task tetap menyimpan urutan & tanda paralel sub-task-nya sendiri (`task_masters.subtasks`),
 *    tiap baris menaut ke katalog lewat `subtask_master_id`.
 *  - ID katalog dibuat DETERMINISTIK dari nama (`stm-<nama>`), jadi HP berbeda yang memigrasikan
 *    sub-task lama secara offline menghasilkan ID yang sama → tidak dobel setelah sinkron.
 *  - File ini sengaja hanya bergantung pada dexieDb & categoryEngine (dipakai inventoryEngine & taskEngine).
 */
import { db } from './dexieDb';
import { normalizeText } from './categoryEngine';
import type { MasterSubTask, SubtaskMaster, TaskMaster } from '@/types/database';

export function cleanSubtaskName(name: string): string {
  return (name || '').trim().replace(/\s+/g, ' ');
}

export function subtaskMasterIdForName(name: string): string {
  const slug = normalizeText(name)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `stm-${slug || 'x'}`;
}

/** Cari entri katalog berdasarkan nama (tanpa beda huruf besar/kecil). */
export function findSubtaskMasterByName(list: SubtaskMaster[], name: string): SubtaskMaster | undefined {
  const k = normalizeText(name);
  return list.find((m) => normalizeText(m.subtask_name) === k);
}

/**
 * Pastikan setiap sub-task di Master Task punya entri katalog & tautan `subtask_master_id`.
 * Idempoten; aman dipanggil berkali-kali (setelah simpan Master Task, saat tab Master Sub-task dibuka).
 * Return jumlah entri katalog baru.
 */
export async function ensureSubtaskCatalog(): Promise<number> {
  let created = 0;
  await db.transaction('rw', [db.subtask_masters, db.task_masters], async () => {
    const catalog = await db.subtask_masters.toArray();
    const tasks = (await db.task_masters.toArray()) as TaskMaster[];
    const now = new Date().toISOString();
    for (const t of tasks) {
      if (!t.subtasks?.length) continue;
      let changed = false;
      const next: MasterSubTask[] = [];
      for (const st of t.subtasks) {
        const name = cleanSubtaskName(st.name);
        if (!name) continue;
        // Tautan lama dipakai hanya bila namanya masih sama; nama diubah di Edit Task = pindah ke entri bernama itu
        const linked = st.subtask_master_id ? catalog.find((c) => c.subtask_master_id === st.subtask_master_id) : undefined;
        let entry =
          (linked && normalizeText(linked.subtask_name) === normalizeText(name) ? linked : undefined) ||
          findSubtaskMasterByName(catalog, name);
        if (!entry) {
          let id = subtaskMasterIdForName(name);
          if (catalog.some((c) => c.subtask_master_id === id)) id = `${id}-${Date.now().toString(36)}`;
          entry = { subtask_master_id: id, subtask_name: name, subtask_detail: null, created_at: now };
          await db.subtask_masters.put(entry);
          catalog.push(entry);
          created += 1;
        }
        if (st.subtask_master_id !== entry.subtask_master_id || st.name !== entry.subtask_name) {
          changed = true;
          next.push({ ...st, name: entry.subtask_name, subtask_master_id: entry.subtask_master_id });
        } else next.push(st);
      }
      if (changed) await db.task_masters.update(t.task_master_id, { subtasks: next });
    }
  });
  return created;
}
