/** Cari di seluruh RaB.Ku: proyek, pekerjaan di lembar RAB, harga di Pustaka Harga, dan menu. Penjelasan (Pustaka) digabung di jendelanya. */
import type { ProjectRecord } from '@/types/database';
import type { RabDataSnapshot } from '@/types/rab';
import { importAt } from './autoRab';
import { normalizeWorkName } from './rabCalc';
import { oldDate } from './rabPriceHistory';
import { isItemRow } from './rabSheet';
import { primaryVersion, projectVersions, versionLabel } from './rabVersions';

export interface AppHit {
  id: string;
  title: string;
  sub?: string;
  /** Angka di kanan (total atau harga). */
  right?: string;
  href: string;
}
export interface AppHitGroup {
  name: string;
  hits: AppHit[];
  total: number;
}
interface Entry extends AppHit {
  group: string;
  hay: string;
  t: string;
  /** Baris yang sama di versi lain hanya tampil sekali. */
  same?: string;
}

const MENUS: [string, string, string, string][] = [
  ['Daftar Proyek & RAB', 'Semua proyek, ringkasan, dan aktifitas terakhir', '/rab', 'beranda dashboard home'],
  ['Buat RAB Baru', 'RAB untuk proyek berjalan atau terjadwal', '/rab?aksi=baru', 'tambah bikin salin'],
  ['DWG Editor', 'Denah tiap proyek', '/rab/dwg', 'gambar rumah 3d'],
  ['Impor Excel RAB Lama', 'Mengisi Pustaka Harga dari RAB lama', '/rab?aksi=impor', 'import xlsx csv'],
  ['Pustaka Harga', 'Semua harga pekerjaan yang tersimpan', '/rab?aksi=pustaka', 'daftar harga satuan'],
  ['Aturan Saran Item', 'Item yang diingatkan saat menyusun modal', '/rab?aksi=aturan', 'saran pendukung nat'],
  ['Pustaka', 'Penjelasan semua fitur RaB.Ku dan DWG Editor', '/rab/pustaka', 'bantuan panduan cara tutorial help'],
  ['Patch Note', 'Riwayat perubahan aplikasi', '/settings/patch-note', 'update versi terbaru'],
  ['Settings', 'Tampilan, akun, dan Master Data', '/settings', 'pengaturan setelan tema font'],
];

const rp = (v: number) => `Rp. ${Math.round(v).toLocaleString('id-ID')}`;
const vol = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** `canSee` = proyek yang boleh dibuka akun ini. */
export function appSearchIndex(rab: RabDataSnapshot, projects: ProjectRecord[], canSee: (projectId: string) => boolean): Entry[] {
  const out: Entry[] = [];
  const add = (e: Omit<Entry, 'hay' | 't'>, extra = '') => out.push({ ...e, t: normalizeWorkName(e.title), hay: normalizeWorkName(`${e.title} ${e.sub || ''} ${extra}`) });
  const rows = new Map<string, typeof rab.rab_work_items>();
  for (const r of rab.rab_work_items) {
    const l = rows.get(r.rab_id);
    if (l) l.push(r);
    else rows.set(r.rab_id, [r]);
  }
  for (const p of projects) {
    if (!canSee(p.project_id)) continue;
    const versions = projectVersions(rab.rab_headers, p.project_id);
    const { header } = primaryVersion(versions);
    const place = [p.owner_name, p.address].filter(Boolean).join(' · ');
    add(
      { group: 'Proyek', id: `p:${p.project_id}`, title: p.project_name, sub: [place, header ? '' : 'belum ada RAB'].filter(Boolean).join(' · '), href: header ? `/rab/${header.id}` : `/rab?aksi=baru&proyek=${encodeURIComponent(p.project_id)}` },
      versions.map((v) => v.rab_code).join(' ')
    );
    // Versi utama lebih dulu; baris yang sama di versi lain tidak diulang.
    for (const h of header ? [header, ...versions.filter((v) => v !== header)] : [])
      for (const r of rows.get(h.id) || []) {
        if (!r.work_name.trim() || !isItemRow(r)) continue;
        const price = Number(r.unit_price_rab) || 0;
        add({
          group: 'Pekerjaan',
          id: `r:${r.id}`,
          title: r.work_name.trim(),
          sub: `${p.project_name}${versions.length > 1 ? ` · ${versionLabel(h)}` : ''} · ${vol(Number(r.volume) || 0)} ${r.unit}`,
          right: price ? `${rp(price)} /${r.unit}` : 'Rp. 0',
          href: `/rab/${h.id}?baris=${encodeURIComponent(r.id)}`,
          same: `${p.project_id}|${normalizeWorkName(r.work_name)}|${r.unit}`,
        });
      }
  }
  const files = new Map(rab.rab_historical_imports.map((i) => [i.id, i]));
  const names = new Map(projects.map((p) => [p.project_id, p.project_name]));
  for (const { m, at } of rab.rab_work_masters
    .filter((m) => Number(m.unit_price) > 0 && !(m.project_id && names.has(m.project_id) && !canSee(m.project_id)))
    .map((m) => ({ m, at: importAt(files.get(m.import_id || ''), m.reference_year) }))
    .sort((a, b) => b.at.localeCompare(a.at)))
    add({
      group: 'Harga',
      id: `m:${m.id}`,
      title: m.work_name,
      sub: [files.get(m.import_id || '')?.old_project_name || names.get(m.project_id || ''), oldDate(at)].filter(Boolean).join(' · '),
      right: `${rp(Number(m.unit_price))} /${m.unit}`,
      href: `/rab?aksi=pustaka&kata=${encodeURIComponent(m.work_name)}`,
    });
  for (const [title, sub, href, kw] of MENUS) add({ group: 'Menu', id: `x:${href}`, title, sub, href }, kw);
  return out;
}

const ORDER = ['Menu', 'Proyek', 'Pekerjaan', 'Harga'];

/** Semua kata harus cocok. Nama yang diawali kata yang diketik lebih dulu, lalu nama yang memuat semuanya. */
export function appSearch(index: Entry[], q: string, perGroup = 6): AppHitGroup[] {
  const words = normalizeWorkName(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const start = words.join(' ');
  const rank = (e: Entry) => (e.t.startsWith(start) ? 0 : words.every((w) => e.t.includes(w)) ? 1 : 2);
  return ORDER.flatMap((name) => {
    const seen = new Set<string>();
    const hits = index
      .filter((e) => e.group === name && words.every((w) => e.hay.includes(w)) && (!e.same || (!seen.has(e.same) && seen.add(e.same))))
      .map((e, i) => ({ e, i, s: rank(e) }))
      .sort((a, b) => a.s - b.s || a.i - b.i)
      .map((x) => x.e);
    return hits.length ? [{ name, hits: hits.slice(0, perGroup), total: hits.length }] : [];
  });
}

