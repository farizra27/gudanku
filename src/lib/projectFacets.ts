/**
 * Revisi 25 Des 2026: Pemilik Rumah sebagai kategori, Lokasi (kecamatan Denpasar & Badung), dan Tingkat Rumah.
 * Dipakai form proyek serta filter Daftar Proyek RaB.Ku.
 */
import type { ProjectRecord } from '@/types/database';
import type { RabSiteModel } from '@/types/rab';

export const DISTRICTS: { city: string; names: string[] }[] = [
  { city: 'Kota Denpasar', names: ['Denpasar Barat', 'Denpasar Selatan', 'Denpasar Timur', 'Denpasar Utara'] },
  { city: 'Kabupaten Badung', names: ['Abiansemal', 'Kuta', 'Kuta Selatan', 'Kuta Utara', 'Mengwi', 'Petang'] },
];

/** Nama desa/kelurahan/kawasan yang hanya berada di satu kecamatan (untuk menebak dari alamat). */
const PLACES: Record<string, string[]> = {
  'Denpasar Barat': ['padangsambian', 'tegal harum', 'tegal kertha'],
  'Denpasar Selatan': ['pemogan', 'pedungan', 'sesetan', 'serangan', 'sidakarya', 'panjer', 'renon', 'sanur'],
  'Denpasar Timur': ['sumerta', 'kesiman', 'penatih'],
  'Denpasar Utara': ['peguyangan', 'ubung', 'tonja'],
  Abiansemal: ['sibang', 'mambal', 'bongkasa', 'darmasaba', 'blahkiuh', 'sangeh', 'jagapati'],
  Kuta: ['kedonganan', 'tuban', 'legian', 'seminyak'],
  'Kuta Selatan': ['pecatu', 'ungasan', 'kutuh', 'jimbaran', 'tanjung benoa', 'nusa dua', 'uluwatu'],
  'Kuta Utara': ['kerobokan', 'canggu', 'dalung', 'tibubeneng'],
  Mengwi: ['munggu', 'pererenan', 'sempidi', 'buduk', 'tumbak bayuh', 'lukluk'],
  Petang: ['pelaga', 'carangsari', 'sulangai'],
};

const norm = (s: string) => ` ${(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Kecamatan yang terbaca di alamat. Nama kecamatan lengkap didahulukan, lalu nama desa, lalu "Kuta" saja. */
export function detectDistrict(address: string | null | undefined): string | null {
  const a = norm(address || '');
  const all = DISTRICTS.flatMap((d) => d.names);
  const exact = all.filter((n) => n !== 'Kuta').find((n) => a.includes(norm(n)));
  if (exact) return exact;
  for (const [d, places] of Object.entries(PLACES)) if (places.some((p) => a.includes(norm(p)))) return d;
  return a.includes(' kuta ') ? 'Kuta' : null;
}

export const districtOf = (p: Pick<ProjectRecord, 'district' | 'address'>): string | null => p.district || detectDistrict(p.address);

/** Jumlah lantai rumah dari denah (basement & rooftop tidak dihitung). 0 = belum ada denah. */
export function storeysOfSite(site: Pick<RabSiteModel, 'rooms' | 'rooftop'> | null | undefined): number {
  const roof = site?.rooftop?.floor;
  return (site?.rooms || []).reduce((m, r) => {
    const f = r.floor ?? 1;
    return f === roof || r.area ? m : Math.max(m, f);
  }, 0);
}

export const storeysOf = (p: Pick<ProjectRecord, 'storeys'>, site?: Pick<RabSiteModel, 'rooms' | 'rooftop'> | null): number => p.storeys || storeysOfSite(site);

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
/** Kunci pemilik: beda huruf besar/kecil & spasi dianggap orang yang sama. */
export const ownerKey = (name: string | null | undefined) => clean(name || '').toLowerCase();

export interface OwnerCategory {
  key: string;
  name: string;
  count: number;
  projects: string[];
  /** Semua proyeknya dibuat Staff RaB.Ku: Access Permission selalu Public. */
  staffOnly: boolean;
}

/** Daftar Pemilik Rumah dari semua proyek, terbanyak dulu. */
export function ownerCategories(projects: Pick<ProjectRecord, 'owner_name' | 'project_name' | 'created_role'>[]): OwnerCategory[] {
  const m = new Map<string, OwnerCategory>();
  for (const p of projects) {
    const key = ownerKey(p.owner_name);
    if (!key || key === '-') continue;
    const c = m.get(key) || { key, name: clean(p.owner_name), count: 0, projects: [], staffOnly: true };
    c.count += 1;
    c.projects.push(p.project_name);
    if (p.created_role !== 'STAFF_RAB') c.staffOnly = false;
    m.set(key, c);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'));
}

/** Samakan ejaan dengan pemilik yang sudah ada supaya tidak menjadi dua kategori. */
export function canonicalOwner(name: string, owners: OwnerCategory[]): string {
  return owners.find((o) => o.key === ownerKey(name))?.name || clean(name);
}
