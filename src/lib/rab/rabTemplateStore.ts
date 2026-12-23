/** Daftar template ruangan & rumah (Dexie `rab_templates`, disinkron lewat sync_records seperti data RAB lain). */
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { db } from '@/lib/dexieDb';
import type { RabSiteModel, RabTemplate, RabTemplateKind } from '@/types/rab';
import { rabUid } from './rabStore';
import { templateSize } from './rabTemplate';

export async function saveTemplate(kind: RabTemplateKind, name: string, site: RabSiteModel, userId?: string | null): Promise<RabTemplate> {
  const now = new Date().toISOString();
  const rows = await db.rab_templates.toArray();
  const taken = new Set(rows.map((r) => r.name.toLowerCase()));
  const base = name.trim() || 'Template';
  let n = base;
  for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${base} (${k})`;
  // Lewat JSON supaya isian kosong (undefined) tidak ikut tersimpan.
  const row: RabTemplate = JSON.parse(JSON.stringify({ id: rabUid(), kind, name: n, site, ...templateSize(site), created_by: userId ?? null, created_at: now, updated_at: now }));
  await db.rab_templates.put(row);
  return row;
}

/** Ganti isi template dengan denah baru; nama tetap. */
export async function updateTemplateSite(id: string, site: RabSiteModel): Promise<void> {
  await db.rab_templates.update(id, JSON.parse(JSON.stringify({ site, ...templateSize(site), updated_at: new Date().toISOString() })));
}
export async function renameTemplate(id: string, name: string): Promise<void> {
  if (name.trim()) await db.rab_templates.update(id, { name: name.trim(), updated_at: new Date().toISOString() });
}
export async function deleteTemplate(id: string): Promise<void> {
  await db.rab_templates.delete(id);
}

export function useTemplates(): RabTemplate[] | null {
  const [rows, setRows] = useState<RabTemplate[] | null>(null);
  useEffect(() => {
    const sub = liveQuery(() => db.rab_templates.toArray()).subscribe({
      next: (r) => setRows(r.sort((a, b) => b.updated_at.localeCompare(a.updated_at))),
      error: () => setRows([]),
    });
    return () => sub.unsubscribe();
  }, []);
  return rows;
}
