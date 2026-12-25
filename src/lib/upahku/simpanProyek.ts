/**
 * UpahKu — membuat, mengubah, dan menghapus proyek di database proyek bersama (tabel `projects`, lewat sync_records).
 * Proyek buatan UpahKu bertanda origin_app = 'UPAHKU'. Proyek dari aplikasi lain hanya dibaca di sini.
 * Tiap tulisan didahului sinkron, supaya diperiksa terhadap data terbaru, dan langsung dikirim sesudahnya,
 * karena absen untuk proyek yang belum sampai ke server ditolak database.
 */
import type { AppDatabaseSnapshot, ProjectRecord } from '@/types/database';
import { db } from '@/lib/dexieDb';
import { createProject, loadFullSnapshot, updateProjectDetails } from '@/lib/inventoryEngine';
import { ORIGIN_LABEL, deleteSharedProject, gudankuUsage, projectOrigin, rabUsage } from '@/lib/projectShare';
import { runSyncCycle } from '@/lib/syncEngine';
import { bacaPemakaianProyek } from './data';
import { alasanTidakBisaHapus, bacaLuas, isianProyek, pasangUbahan, periksaProyek, type GalatProyek, type IsianProyek } from './proyek';

export const dariUpahku = (p: ProjectRecord) => projectOrigin(p) === 'UPAHKU';

/** Isian yang ditolak sesudah dibandingkan dengan data terbaru. */
export class GalatIsianProyek extends Error {
  constructor(readonly salah: GalatProyek) {
    super(Object.values(salah)[0]);
  }
}

async function dataTerbaru(): Promise<AppDatabaseSnapshot> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('Tidak ada sambungan internet. Coba lagi saat sinyal kembali.');
  const r = await runSyncCycle();
  if (!r.ok) throw new Error('Data proyek terbaru belum bisa diambil. Periksa sambungan internet, lalu coba lagi.');
  return loadFullSnapshot();
}

/** true = sudah sampai ke server. false = tersimpan di perangkat ini dan dikirim otomatis nanti. */
async function kirim(id: string): Promise<boolean> {
  // Sinkron yang sedang berjalan bisa sudah melewati tahap kirim, jadi dicoba dua kali
  for (let ke = 0; ke < 2; ke++) {
    const r = await runSyncCycle();
    if (r.ok && !(await db.sync_outbox.get(`projects|${id}`))) return true;
  }
  return false;
}

function milikUpahku(s: AppDatabaseSnapshot, id: string): ProjectRecord {
  const p = s.projects.find((x) => x.project_id === id);
  if (!p) throw new Error('Proyek ini sudah dihapus.');
  if (!dariUpahku(p)) throw new Error(`Proyek ini dibuat di ${ORIGIN_LABEL[projectOrigin(p)]}, jadi hanya bisa dilihat di UpahKu.`);
  return p;
}

export const namaTerpakai = (s: Pick<AppDatabaseSnapshot, 'projects' | 'warehouses'>, id: string | null) => [
  ...s.projects.filter((p) => p.project_id !== id).map((p) => p.project_name),
  ...(s.warehouses ?? []).map((w) => w.warehouse_name),
];

/** id null = proyek baru. awal = isian saat formulir dibuka. */
export async function simpanProyek(id: string | null, isian: IsianProyek, awal: IsianProyek): Promise<{ id: string; terkirim: boolean }> {
  const s = await dataTerbaru();
  const f = id ? pasangUbahan(isianProyek(milikUpahku(s, id), ''), awal, isian) : isian;
  const salah = periksaProyek(f, namaTerpakai(s, id));
  if (Object.keys(salah).length) throw new GalatIsianProyek(salah);
  const isi = {
    project_name: f.nama.trim(),
    owner_name: f.pemilik.trim(),
    address: f.alamat.trim(),
    google_maps_link: f.maps.trim() || null,
    land_area_m2: bacaLuas(f.luas),
    banner_photo_url: null, // saat mengubah, foto yang sudah ada tetap dipakai
    start_date: f.mulai,
    estimated_end_date: f.selesai || null,
  };
  let hasil = id;
  if (hasil) await updateProjectDetails(s, hasil, isi);
  else hasil = (await createProject(s, isi, { origin_app: 'UPAHKU' })).project_id;
  return { id: hasil, terkirim: await kirim(hasil) };
}

async function periksa(s: AppDatabaseSnapshot, p: ProjectRecord): Promise<string | null> {
  const [pakai, rab] = await Promise.all([bacaPemakaianProyek(p.project_id), rabUsage(p.project_id)]);
  return alasanTidakBisaHapus({ ...pakai, rab, gudanku: gudankuUsage(s, p).length > 0 });
}

/** null = boleh dihapus, selain itu alasannya. */
export async function periksaHapus(id: string): Promise<string | null> {
  const s = await dataTerbaru();
  return periksa(s, milikUpahku(s, id));
}

export async function hapusProyek(id: string): Promise<boolean> {
  const s = await dataTerbaru();
  const alasan = await periksa(s, milikUpahku(s, id)); // bisa baru saja dipakai owner lain
  if (alasan) throw new Error(alasan);
  await deleteSharedProject(s, id, 'UPAHKU');
  return kirim(id);
}
