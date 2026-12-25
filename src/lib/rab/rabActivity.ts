/** Aktifitas Terakhir di menu utama RaB.Ku: disusun dari waktu yang sudah tercatat di proyek, versi RAB, addendum & impor. */
import type { ProjectRecord } from '@/types/database';
import type { RabAddendum, RabHeader, RabHistoricalImport } from '@/types/rab';
import { fmtDateDmy, isApproved, versionLabel } from './rabVersions';

export type ActivityKind = 'PROYEK' | 'RAB_BARU' | 'RAB_UBAH' | 'DENAH' | 'SETUJU' | 'ADDENDUM' | 'IMPOR';
export interface Activity {
  key: string;
  kind: ActivityKind;
  at: string;
  title: string;
  /** Nama proyek atau file. */
  what: string;
  note?: string;
  href?: string;
}

interface Src {
  projects: ProjectRecord[];
  headers: RabHeader[];
  addendums: RabAddendum[];
  imports: RabHistoricalImport[];
  /** Waktu baris RAB terakhir diubah per RAB. */
  rowsAt: Map<string, string>;
}

/** Ubahan dalam rentang ini setelah dibuat dianggap bagian dari pembuatannya. */
const FRESH_MS = 60_000;

/** Hanya kejadian terakhir dari tiap jenis, yang terbaru di depan. */
export function recentActivity({ projects, headers, addendums, imports, rowsAt }: Src): Activity[] {
  const byId = new Map(projects.map((p) => [p.project_id, p]));
  const out: Activity[] = projects.filter((p) => p.created_at).map((p) => ({ key: `p${p.project_id}`, kind: 'PROYEK', at: p.created_at, title: 'Proyek dibuat', what: p.project_name, note: p.owner_name || undefined }));
  const mine = new Map<string, RabHeader>();
  for (const h of headers) {
    const p = byId.get(h.project_id);
    if (!p) continue;
    mine.set(h.id, h);
    const base = { what: p.project_name, note: versionLabel(h), href: `/rab/${h.id}` };
    out.push({ ...base, key: `n${h.id}`, kind: 'RAB_BARU', at: h.created_at, title: 'RAB dibuat' });
    const done = h.approved_at || h.locked_at;
    if (isApproved(h) && done) out.push({ ...base, key: `s${h.id}`, kind: 'SETUJU', at: done, title: 'RAB disetujui' });
    const rows = rowsAt.get(h.id) || '';
    // Ubahan denah punya barisnya sendiri; RAB dianggap ikut berubah hanya bila barisnya memang berubah.
    const head = h.updated_at === h.site_at ? '' : h.updated_at || '';
    const at = rows > head ? rows : head;
    if (h.site_at && Date.parse(h.site_at) - Date.parse(h.created_at) > FRESH_MS) out.push({ ...base, key: `d${h.id}`, kind: 'DENAH', at: h.site_at, title: 'Denah Rumah diubah' });
    if (at && Date.parse(at) - Date.parse(h.created_at) > FRESH_MS && at !== done) out.push({ ...base, key: `u${h.id}`, kind: 'RAB_UBAH', at, title: 'RAB diubah' });
  }
  for (const a of addendums) {
    const h = mine.get(a.rab_id);
    if (h) out.push({ key: `a${a.id}`, kind: 'ADDENDUM', at: a.approved_at || a.created_at, title: a.approved_at ? 'Addendum disetujui' : 'Addendum dibuat', what: byId.get(h.project_id)!.project_name, note: a.title || a.addendum_code, href: `/rab/${h.id}` });
  }
  for (const i of imports) out.push({ key: `i${i.id}`, kind: 'IMPOR', at: i.created_at, title: 'Harga lama diimpor', what: i.old_project_name, note: `${i.items_extracted} harga · ${i.rab_year}` });
  const seen = new Set<ActivityKind>();
  return out.sort((a, b) => b.at.localeCompare(a.at)).filter((a) => !seen.has(a.kind) && !!seen.add(a.kind));
}

/** "Baru saja", "12 menit lalu", "3 jam lalu", "2 hari lalu", lalu tanggal. */
export function timeAgo(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'Baru saja';
  if (min < 60) return `${min} menit lalu`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} jam lalu`;
  if (min < 60 * 24 * 7) return `${Math.floor(min / 60 / 24)} hari lalu`;
  return fmtDateDmy(iso);
}
