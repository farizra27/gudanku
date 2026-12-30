/** Membaca data RAB. Terpisah dari rabStore supaya halaman daftar tidak ikut memuat seluruh hitungan denah. */
import { db } from '@/lib/dexieDb';
import { canUseRabApp } from '@/lib/roles';
import type { UserRecord } from '@/types/database';
import type { RabAddendum, RabAddendumItem, RabCompanionRule, RabDataSnapshot, RabHeader, RabHistoricalImport, RabRapBreakdown, RabWorkItem, RabWorkMaster } from '@/types/rab';
import { DEFAULT_COMPANION_RULES } from './rabDefaults';

const ALL = () => [
  db.rab_headers,
  db.rab_work_items,
  db.rab_rap_breakdowns,
  db.rab_historical_imports,
  db.rab_work_masters,
  db.rab_companion_rules,
  db.rab_addendums,
  db.rab_addendum_items,
];

export async function loadRabData(): Promise<RabDataSnapshot> {
  const [rab_headers, rab_work_items, rab_rap_breakdowns, rab_historical_imports, rab_work_masters, rab_companion_rules, rab_addendums, rab_addendum_items] =
    await Promise.all(ALL().map((t) => t.toArray()));
  return {
    rab_headers: rab_headers as RabHeader[],
    rab_work_items: rab_work_items as RabWorkItem[],
    rab_rap_breakdowns: rab_rap_breakdowns as RabRapBreakdown[],
    rab_historical_imports: rab_historical_imports as RabHistoricalImport[],
    rab_work_masters: rab_work_masters as RabWorkMaster[],
    rab_companion_rules: rab_companion_rules as RabCompanionRule[],
    rab_addendums: rab_addendums as RabAddendum[],
    rab_addendum_items: rab_addendum_items as RabAddendumItem[],
  };
}

/** Seed aturan saran bawaan (ID tetap, idempoten). Dipanggil dari HP Owner/Admin. */
export async function ensureDefaultCompanionRules(user: UserRecord | null) {
  if (!canUseRabApp(user)) return;
  // Hanya saat pustaka aturan masih kosong (aturan yang dihapus Owner tidak dibuat ulang),
  // dan sekali per perangkat (penanda lokal di localStorage, bukan tabel Gudangku).
  const FLAG = 'rab_default_rules_seeded';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(FLAG)) return;
  } catch {
    /* localStorage tidak tersedia: lanjut cek isi tabel */
  }
  if ((await db.rab_companion_rules.count()) === 0) {
    await db.rab_companion_rules.bulkPut(DEFAULT_COMPANION_RULES.map((r) => ({ ...r, is_system_default: true, created_at: new Date().toISOString() })));
  }
  try {
    localStorage.setItem(FLAG, '1');
  } catch {
    /* abaikan */
  }
}
