/**
 * Susunan MEP & pekerjaan tambahan untuk lembar klien (31 Des), mengikuti RAB lama:
 * - harga titik listrik sudah termasuk kabel; lampu, saklar, dan stop kontaknya dihitung per buah;
 * - pipa per meter tiap diameter (knee & T masuk ke rincian pipa, lihat rabFold.ts);
 * - gambar kerja, IMB/PBG, benangan & tali air, dan pembersihan akhir.
 * Yang belum digambar memakai taksiran dan penjelasannya diawali "Taksiran". Menu Belanja tetap memakai hitungan buildAutoRab.
 */
import type { RabSiteModel, RabWorkItem } from '@/types/rab';
import { dwgRefOf, isWet, type DraftRow, type DraftSection, type PriceHint } from './autoRab';
import { calcView } from './rabAreaRoom';
import { gangOf } from './rabElec';
import { foldDraft } from './rabFold';
import { hasPlumbing } from './rabPlumbing';
import { parentUnitSite, rabUnitMultiplier } from './rabUnitRab';

const r2 = (v: number) => Math.round(v * 100) / 100;
const f = (v: number) => r2(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const EST = 'Taksiran: ';

/** Baris yang volumenya masih taksiran karena belum digambar di denah. */
export const isEstimate = (it: Pick<RabWorkItem, 'volume_formula_text' | 'dwg_source_ref'>) => !!it.dwg_source_ref && (it.volume_formula_text || '').startsWith(EST);

/** Taksiran di lembar yang sudah diganti gambar (kuncinya tidak disarankan lagi): volumenya menjadi 0 supaya tidak dobel. */
export function estimateGone(rows: Pick<RabWorkItem, 'volume_formula_text' | 'dwg_source_ref'>[], sections: { rows: { ref?: string }[] }[]): Set<string> {
  const live = new Set(sections.flatMap((s) => s.rows.map((r) => r.ref)));
  return new Set(rows.filter((r) => isEstimate(r) && !live.has(r.dwg_source_ref!)).map((r) => r.dwg_source_ref!));
}

type PriceOf = (name: string, unit: string) => PriceHint | null;

/** Saran RAB dalam susunan lembar klien: MEP & pekerjaan tambahan, lalu rinciannya diringkas. */
export function sheetDraft(raw: DraftSection[], site: RabSiteModel, inSheet: Iterable<string> = [], priceOf: PriceOf = () => null): DraftSection[] {
  const have = new Set(inSheet);
  return foldDraft(withMep(raw, calcView(site), have, priceOf), have, priceOf);
}

function withMep(raw: DraftSection[], site: RabSiteModel, have: Set<string>, priceOf: PriceOf): DraftSection[] {
  if (!raw.length) return raw;
  const out = raw.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) }));
  const sec = (k: string) => out.find((s) => s.key === k);
  const mk = (key: string, name: string, unit: string, volume: number, explain: string, o: { ref?: string; free?: boolean } = {}): DraftRow[] => {
    if (!(volume > 0)) return [];
    const p = o.free ? null : priceOf(name, unit);
    return [{ ref: o.ref || dwgRefOf(key, name), type: 'ITEM', name, unit, volume: r2(volume), source: 'RUMUS', explain, price: p?.price || 0, priceFrom: p?.from || null }];
  };
  /** Jumlah di denah, termasuk unit duplikat ber-RAB (sama dengan buildAutoRab). */
  const m = rabUnitMultiplier(site);
  const parent = m === 1 ? null : calcView(parentUnitSite(site));
  const total = (count: (s: RabSiteModel) => number) => count(site) + (parent ? (m - 1) * count(parent) : 0);
  const rooms = (re: RegExp) => total((s) => s.rooms.filter((r) => re.test(r.name) && !isWet(r.name) && !/balkon|teras|carport|garasi|tangga|gudang/i.test(r.name)).length);
  const km = total((s) => s.rooms.filter((r) => isWet(r.name)).length);

  const add = (key: string, rows: DraftRow[]) => {
    const s = sec(key);
    if (s) s.rows.push(...rows.filter((r) => !s.rows.some((x) => x.ref === r.ref)));
  };

  // Persiapan
  add('PERSIAPAN', [
    ...mk('PERSIAPAN', 'Gambar kerja', 'set', 1, '1 set'),
    ...mk('PERSIAPAN', 'Pengurusan IMB / PBG & iuran (oleh pemilik)', 'ls', 1, 'Ditanggung pemilik, jadi Rp. 0. Bila Anda yang mengurus, hapus "(oleh pemilik)" lalu isi harganya.', { free: true }),
  ]);
  // Dinding: bila lembar tidak punya baris dinding, benangan juga tidak perlu.
  if (sec('DINDING')?.rows.length) add('DINDING', mk('DINDING', 'Benangan & tali air', 'ls', 1, 'lumpsum'));

  // Sanitasi
  const J = sec('SANITASI');
  if (J) {
    const drawn = hasPlumbing(site);
    J.rows = J.rows.flatMap((r): DraftRow[] => {
      const pipe = /^Pipa air kotor \/ bekas (.+)$/.exec(r.name);
      if (pipe) return [{ ...r, name: `Pipa air ${pipe[1].startsWith('4') ? 'kotor' : 'bekas'} ${pipe[1]}` }];
      if (drawn || have.has(r.ref || '')) {
        // Lembar lama yang memakai baris taksiran lama: barisnya tetap, hanya ditandai taksiran.
        return !drawn && /^Instalasi pipa/.test(r.name) ? [{ ...r, explain: EST + r.explain }] : [est(r, !drawn && !/^(Pipa|Knee|T \(tee\)|Ball)/.test(r.name))];
      }
      if (r.name === 'Instalasi pipa air bersih')
        return [
          ...mk('SANITASI', 'Pipa air bersih 1"', "m'", r.volume * 2, `${EST}± 2 m jalur utama tiap titik air (${f(r.volume)} titik), belum digambar`),
          ...mk('SANITASI', 'Pipa air bersih ½"', "m'", r.volume * 3, `${EST}± 3 m cabang tiap titik air (${f(r.volume)} titik: ${r.explain}), belum digambar`),
        ];
      if (r.name === 'Instalasi pipa air kotor & bekas')
        return [
          ...mk('SANITASI', 'Pipa air kotor 4"', "m'", r.volume / 2, `${EST}separuh dari ${f(r.volume)} m (${r.explain}), WC ke septictank, belum digambar`, { ref: 'SANITASI|pipa air kotor / bekas 4"' }),
          ...mk('SANITASI', 'Pipa air bekas 3"', "m'", r.volume / 2, `${EST}separuh dari ${f(r.volume)} m (${r.explain}), belum digambar`, { ref: 'SANITASI|pipa air kotor / bekas 3"' }),
        ];
      return [est(r, !/^(Pipa|Knee|T \(tee\)|Ball|Tower|Tandon)/i.test(r.name))];
    });
  }

  // Listrik
  const K = sec('LISTRIK');
  if (K) {
    const isTitik = (n: string) => K.rows.find((r) => r.name === n);
    for (const r of K.rows) if (/^Instalasi (titik lampu|saklar|stop kontak)$/.test(r.name) && (/perkiraan/.test(r.explain) || !/dari denah/.test(r.explain))) r.explain = EST + r.explain;
    for (const r of K.rows) if (/^Panel MCB/.test(r.name)) r.explain = `${EST}panel belum digambar`;
    const vol = (n: string) => isTitik(n)?.volume || 0;
    // Lampu: titik tanpa gambar lampu dihitung sebagai downlight.
    const drawnLamps = K.rows.filter((r) => /^Lampu /.test(r.name) && r.unit === 'bh').reduce((a, r) => a + r.volume, 0);
    const lampEst = vol('Instalasi titik lampu') - drawnLamps;
    if (lampEst > 0) {
      const same = K.rows.find((r) => r.name === 'Lampu Downlight Tanam');
      if (same) Object.assign(same, { volume: r2(same.volume + lampEst), explain: `${EST}${same.explain} + ${f(lampEst)} titik yang lampunya belum digambar` });
      else K.rows.push(...mk('LISTRIK', 'Lampu Downlight Tanam', 'bh', lampEst, `${EST}1 buah tiap titik lampu yang belum digambar`));
    }
    // Saklar per jenis.
    const gang = (n: number) => total((s) => [...s.rooms, ...(s.calc_area_rooms || [])].reduce((a, r) => a + (r.elec || []).filter((d) => d.kind === 'SAKLAR' && gangOf(d) === n).length, 0));
    const g = [1, 2, 3, 4].map(gang);
    const swEst = Math.max(0, vol('Instalasi saklar') - g.reduce((a, b) => a + b, 0));
    add('LISTRIK', [
      ...mk('LISTRIK', 'Saklar tunggal', 'bh', g[0] + swEst, swEst > 0 ? `${EST}${g[0] ? `${g[0]} dari denah + ` : ''}${f(swEst)} untuk ruangan yang saklarnya belum digambar` : `${g[0]} saklar 1 tombol di denah`),
      ...mk('LISTRIK', 'Saklar seri (2 tombol)', 'bh', g[1], `${g[1]} saklar 2 tombol di denah`),
      ...mk('LISTRIK', 'Saklar triple', 'bh', g[2], `${g[2]} saklar 3 tombol di denah`),
      ...mk('LISTRIK', 'Saklar kuadrupel', 'bh', g[3], `${g[3]} saklar 4 tombol di denah`),
    ]);
    const sk = isTitik('Instalasi stop kontak');
    if (sk) add('LISTRIK', mk('LISTRIK', 'Stop kontak', 'bh', sk.volume, sk.explain.startsWith(EST) ? `${EST}1 buah tiap titik stop kontak` : '1 buah tiap titik stop kontak'));
    // Titik daya alat.
    const beds = rooms(/tidur|kamar/i);
    const ac = isTitik('Instalasi stop kontak AC');
    if (!ac) add('LISTRIK', mk('LISTRIK', 'Instalasi stop kontak AC', 'titik', beds, `${EST}1 titik tiap kamar tidur (${beds}), belum digambar`));
    const tv = rooms(/tidur|kamar|keluarga|tamu|tengah/i);
    add('LISTRIK', [
      ...mk('LISTRIK', 'Instalasi titik TV', 'titik', tv, `${EST}1 titik tiap kamar tidur, ruang tamu & ruang keluarga`),
      ...mk('LISTRIK', 'Stop kontak TV', 'bh', tv, `${EST}1 buah tiap titik TV`),
      ...mk('LISTRIK', 'Instalasi titik exhaust fan', 'titik', km, `${EST}1 titik tiap kamar mandi`),
      ...mk('LISTRIK', 'Exhaust fan kamar mandi', 'bh', km, `${EST}1 buah tiap kamar mandi`),
    ]);
    const wh = J?.rows.find((r) => r.name === 'Water heater')?.volume || 0;
    const pump = (J?.rows || []).filter((r) => /^Pompa (tarik|dorong)/.test(r.name)).reduce((a, r) => a + r.volume, 0);
    add('LISTRIK', [...mk('LISTRIK', 'Instalasi titik water heater', 'titik', wh, `${f(wh)} water heater di denah`), ...mk('LISTRIK', 'Instalasi titik pompa air', 'titik', pump, `${f(pump)} pompa di denah`)]);
    // Harga titik sudah termasuk kabelnya.
    for (const r of K.rows) if (/^Instalasi .*(titik|saklar|stop kontak)/.test(r.name) && !/LED/.test(r.name)) r.name += ' (termasuk kabel)';
  }

  out.push({ key: 'AKHIR', title: 'Pekerjaan Akhir', rows: mk('AKHIR', 'Pembersihan akhir', 'ls', 1, 'lumpsum') });
  return out;
}

const est = (r: DraftRow, on: boolean): DraftRow => (on ? { ...r, explain: EST + r.explain } : r);

