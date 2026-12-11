/**
 * QA 11 Des 2026: versi/draft RAB. Satu proyek boleh punya banyak versi (header RAB); semuanya bisa
 * diedit. Nama tampil = [nama versi inputan user] [nama owner] [tanggal buat dd mmm yyyy].
 */
import type { ProjectRecord } from '@/types/database';
import type { RabHeader } from '@/types/rab';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** dd mmm yyyy, bulan teks Indonesia (mis. 11 Des 2026). */
export function fmtDateDmy(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Nama versi inputan user (tanpa owner/tanggal). Data lama: label revisi lama atau "Versi n". */
export function versionLabel(h: RabHeader): string {
  return (h.revision_label || '').trim() || `Versi ${h.revision_no}`;
}

/** Nama RAB lengkap: [nama versi] [nama owner] [dd mmm yyyy]. */
export function rabDisplayName(h: RabHeader, project?: Pick<ProjectRecord, 'owner_name'> | null): string {
  return [versionLabel(h), (project?.owner_name || '').trim(), fmtDateDmy(h.created_at)].filter(Boolean).join(' ');
}

export function isApproved(h: RabHeader): boolean {
  return h.status === 'LOCKED' || Boolean(h.approved_at);
}

/** Semua versi satu proyek, urut tanggal buat (lama → baru). */
export function projectVersions(headers: RabHeader[], projectId: string): RabHeader[] {
  return headers
    .filter((h) => h.project_id === projectId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.revision_no - b.revision_no);
}

/**
 * Versi utama untuk kartu Dashboard: versi disetujui terbaru; bila belum ada, versi yang terakhir
 * diubah (sedang dikerjakan).
 */
export function primaryVersion(versions: RabHeader[]): { header: RabHeader | null; approved: boolean } {
  const approved = versions.filter(isApproved).sort((a, b) => (b.approved_at || b.locked_at || '').localeCompare(a.approved_at || a.locked_at || ''));
  if (approved.length) return { header: approved[0], approved: true };
  const latest = [...versions].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0] || null;
  return { header: latest, approved: false };
}

export const MAIN_TAB_ID = 'main';

/** Tab lembar RAB; minimal Tab 1. */
export function sheetTabs(h: RabHeader): { id: string; name: string }[] {
  const t = h.tabs && h.tabs.length ? h.tabs : [];
  return t.some((x) => x.id === MAIN_TAB_ID) ? t : [{ id: MAIN_TAB_ID, name: 'Tab 1' }, ...t];
}

export function rowTabId(r: { tab_id?: string | null }): string {
  return r.tab_id || MAIN_TAB_ID;
}
