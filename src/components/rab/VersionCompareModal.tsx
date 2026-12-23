'use client';

/**
 * Revisi 16 Des (B6): Bandingkan versi RAB & impor baris dari versi lain (mis. versi Disetujui).
 * Batch 25: dua versi mana pun, selisih volume & harga per baris, subtotal per Bagian, urut selisih terbesar, unduh Excel.
 */
import React, { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, Download, List } from 'lucide-react';
import type { RabHeader, RabWorkItem } from '@/types/rab';
import { compareVersions, diffPct, compareXlsx, STATUS_LABEL, type CompareRow, type CompareStatus } from '@/lib/rab/rabCompare';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import { importItemsFrom } from '@/lib/rab/rabStore';
import { isApproved, rabDisplayName, versionLabel } from '@/lib/rab/rabVersions';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { RabModal, btnPrimary, rp, selectCls } from './RabUi';

const STATUS_CLS: Record<CompareStatus, string> = {
  SAMA: 'bg-slate-100 text-slate-600',
  BERUBAH: 'bg-amber-100 text-amber-800',
  BARU: 'bg-emerald-100 text-emerald-800',
  HILANG: 'bg-red-100 text-red-700',
};
const fmt = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 });
/** Selisih bertanda; di bawah setengah rupiah dianggap nol. */
const signed = (v: number, show: (x: number) => string) => (Math.abs(v) < 0.0005 ? show(0) : `${v > 0 ? '+' : '−'}${show(Math.abs(v))}`);
const rpDiff = (v: number) => signed(Math.abs(v) < 0.5 ? 0 : v, rp);
const tone = (v: number) => (v > 0.5 ? 'text-red-700' : v < -0.5 ? 'text-emerald-700' : 'text-slate-500');

/** Selisih rupiah + persen terhadap harga lama, ditulis di bawah Harga Terbaru. Merah = naik, hijau = turun. */
function Change({ a, b, testid }: { a: number; b: number; testid?: string }) {
  const d = b - a;
  const pct = diffPct(a, b);
  return (
    <div className={`text-[10px] font-normal tabular-nums ${tone(d)}`} data-testid={testid}>
      {Math.abs(d) < 0.5 ? 'Tetap' : `${rpDiff(d)}${pct === null ? '' : ` (${signed(pct, (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 }))}%)`}`}
    </div>
  );
}

export function VersionCompareModal({
  header,
  versions,
  items,
  project,
  tabId,
  readOnly,
  onClose,
}: {
  header: RabHeader;
  versions: RabHeader[];
  items: RabWorkItem[];
  project?: { owner_name?: string | null; project_name?: string | null } | null;
  tabId: string;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  /** Versi baru (kanan). Bawaan = versi yang sedang dibuka; impor baris hanya bisa ke versi itu. */
  const [baseId, setBaseId] = useState(header.id);
  const base = versions.find((v) => v.id === baseId) ?? header;
  const others = versions.filter((v) => v.id !== base.id);
  const def = others.find(isApproved) || others[others.length - 1];
  const [otherId, setOtherId] = useState<string>(def?.id || '');
  const [sort, setSort] = useState<'LEMBAR' | 'BESAR'>('LEMBAR');
  const [filter, setFilter] = useState<'BEDA' | 'SEMUA'>('BEDA');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const other = others.find((v) => v.id === otherId);
  const otherItems = useMemo(() => (rab?.rab_work_items || []).filter((i) => i.rab_id === otherId), [rab, otherId]);
  const baseItems = useMemo(() => (baseId === header.id ? items : (rab?.rab_work_items || []).filter((i) => i.rab_id === baseId)), [baseId, header.id, items, rab]);
  const cmp = useMemo(() => compareVersions(otherItems, baseItems), [otherItems, baseItems]);
  const canImport = !readOnly && baseId === header.id;
  const shown = (r: CompareRow) => filter === 'SEMUA' || r.status !== 'SAMA';
  const rows = cmp.rows.filter(shown);
  const groups =
    sort === 'BESAR'
      ? [{ name: '', totalA: 0, totalB: 0, diff: 0, rows: [...rows].sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff)) }]
      : cmp.sections.map((g) => ({ ...g, rows: g.rows.filter(shown) })).filter((g) => g.rows.length);
  const download = () => {
    const names = { project: project?.project_name || '', a: other ? versionLabel(other) : 'Versi lama', b: versionLabel(base) };
    downloadBlob(compareXlsx(cmp, names), `Banding_${`${names.project}-${names.a}-${names.b}`.replace(/[^\w.-]+/g, '_')}.xlsx`);
  };
  const importable = (r: CompareRow) => canImport && Boolean(r.a) && (r.status === 'HILANG' || r.status === 'BERUBAH');
  const doImport = async () => {
    const ids = cmp.rows.filter((r) => pick.has(r.key) && r.a).map((r) => r.a!.id);
    const n = await run(() => importItemsFrom(activeUser, header.id, ids, { tabId, heading: `Impor dari ${other ? versionLabel(other) : 'versi lain'}` }), `${ids.length} baris diimpor ke versi ini.`);
    if (n != null) setPick(new Set());
  };
  if (versions.length < 2)
    return (
      <RabModal size="md" title="Bandingkan & Impor Versi" onClose={onClose}>
        <p className="text-sm text-slate-600">Proyek ini baru punya satu versi. Buat versi baru dulu (tombol + di sebelah nama versi).</p>
      </RabModal>
    );
  return (
    <RabModal
      size="xl"
      title="Bandingkan & Impor Versi"
      subtitle={`Versi dibuka: ${rabDisplayName(header, project as never)}`}
      onClose={onClose}
      footer={
        canImport && (
          <button type="button" className={btnPrimary} disabled={!pick.size} onClick={() => void doImport()} data-testid="compare-import">
            Impor {pick.size || ''} baris terpilih ke versi ini
          </button>
        )
      }
    >
      <div className="flex flex-col gap-3" data-testid="version-compare">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">
            Versi lama
            <select className={selectCls} value={otherId} onChange={(e) => { setOtherId(e.target.value); setPick(new Set()); }} data-testid="compare-other">
              {others.map((v) => (
                <option key={v.id} value={v.id}>
                  {rabDisplayName(v, project as never)}
                  {isApproved(v) ? ' · Disetujui' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">
            Versi baru
            <select
              className={selectCls}
              value={baseId}
              onChange={(e) => {
                const id = e.target.value;
                // Memilih versi yang sama di kedua sisi = tukar tempat.
                if (id === otherId) setOtherId(baseId);
                setBaseId(id);
                setPick(new Set());
              }}
              data-testid="compare-base"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {rabDisplayName(v, project as never)}
                  {v.id === header.id ? ' · dibuka' : isApproved(v) ? ' · Disetujui' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-1 text-xs">
            {(['BEDA', 'SEMUA'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[32px] rounded-full px-3 font-semibold ${filter === f ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
                {f === 'BEDA' ? 'Hanya yang beda' : 'Semua baris'}
              </button>
            ))}
            <button type="button" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 font-semibold text-slate-700" onClick={() => setSort(sort === 'BESAR' ? 'LEMBAR' : 'BESAR')} data-testid="compare-sort">
              {sort === 'BESAR' ? <List className="h-3.5 w-3.5" /> : <ArrowDownWideNarrow className="h-3.5 w-3.5" />}
              {sort === 'BESAR' ? 'Urut per Bagian' : 'Selisih terbesar dulu'}
            </button>
            <button type="button" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 font-semibold text-slate-700" onClick={download} data-testid="compare-xlsx">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-control bg-slate-50 p-2.5">
            <div className="font-semibold text-slate-600">Harga Lama</div>
            <div className="text-base font-bold tabular-nums text-slate-900">{rp(cmp.totalA)}</div>
            <div className="text-slate-500">{other ? versionLabel(other) : '-'}</div>
          </div>
          <div className="rounded-control bg-slate-50 p-2.5">
            <div className="font-semibold text-slate-600">Harga Terbaru</div>
            <div className="text-base font-bold tabular-nums text-slate-900" data-testid="compare-new">{rp(cmp.totalB)}</div>
            <Change a={cmp.totalA} b={cmp.totalB} testid="compare-diff" />
            <div className="text-slate-500">
              {versionLabel(base)}
              {base.id === header.id ? ' (dibuka)' : ''}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Harga ke klien sebelum diskon dan pajak. <span className="font-semibold text-red-700">Merah</span> = harga naik, <span className="font-semibold text-emerald-700">hijau</span> = harga turun.
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4" data-testid="compare-why">
          {(
            [
              ['Volume berubah', cmp.byVolume - cmp.added - cmp.removed],
              ['Harga berubah', cmp.byPrice],
              ['Baris baru', cmp.added],
              ['Baris dihapus', cmp.removed],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className={`font-semibold tabular-nums ${tone(v)}`}>{rpDiff(v)}</dd>
            </div>
          ))}
        </dl>
        <div className="max-h-[55vh] overflow-auto rounded-control border border-slate-200">
          <table className="w-full text-xs" data-testid="compare-table">
            <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
              <tr>
                {canImport && <th className="w-8 p-2" />}
                <th className="p-2 font-semibold">Uraian</th>
                <th className="p-2 text-right font-semibold max-sm:hidden">Volume lama → baru</th>
                <th className="p-2 text-right font-semibold max-sm:hidden">Harga satuan lama → baru</th>
                <th className="p-2 text-right font-semibold">Harga Terbaru</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <React.Fragment key={g.name}>
                  {g.name && (
                    <tr className="border-t border-slate-200 bg-slate-50" data-testid="compare-section">
                      <td colSpan={canImport ? 2 : 1} className="p-2 font-bold text-slate-900">
                        {g.name}
                      </td>
                      <td colSpan={2} className="max-sm:hidden" />
                      <td className="whitespace-nowrap p-2 text-right tabular-nums">
                        <div className="font-bold text-slate-900">{rp(g.totalB)}</div>
                        <Change a={g.totalA} b={g.totalB} />
                      </td>
                    </tr>
                  )}
                  {g.rows.map((r) => (
                    <tr key={r.key} className="border-t border-slate-100 align-top" data-testid="compare-row" data-status={r.status}>
                      {canImport && (
                        <td className="p-2">
                          {importable(r) && (
                            <input
                              type="checkbox"
                              aria-label={`Impor ${r.name}`}
                              checked={pick.has(r.key)}
                              onChange={(e) => {
                                const n = new Set(pick);
                                if (e.target.checked) n.add(r.key);
                                else n.delete(r.key);
                                setPick(n);
                              }}
                            />
                          )}
                        </td>
                      )}
                      <td className="p-2">
                        <div className="font-semibold text-slate-800">{r.name}</div>
                        {r.oldName && <div className="text-slate-500">Dulu: {r.oldName}</div>}
                        <span className={`mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_CLS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                        {!g.name && <span className="ml-1.5 text-slate-500">{r.section}</span>}
                        {/* HP: volume & harga satuan ditulis di bawah uraian supaya kolom harga tidak terjepit. */}
                        <div className="mt-1 tabular-nums text-slate-600 sm:hidden">
                          {r.a ? fmt(r.volA) : '–'} → {r.b ? fmt(r.volB) : '–'} {r.unit}
                          <br />
                          {r.a ? rp(r.priceA) : '–'} → {r.b ? rp(r.priceB) : '–'}
                        </div>
                      </td>
                      <td className="p-2 text-right tabular-nums max-sm:hidden">
                        {r.a ? fmt(r.volA) : '–'} → {r.b ? fmt(r.volB) : '–'} {r.unit}
                        {r.status === 'BERUBAH' && Math.abs(r.volB - r.volA) > 1e-6 && <div className="font-semibold text-slate-900" data-testid="compare-dvol">{signed(r.volB - r.volA, fmt)} {r.unit}</div>}
                      </td>
                      <td className="p-2 text-right tabular-nums max-sm:hidden">
                        {r.a ? rp(r.priceA) : '–'} → {r.b ? rp(r.priceB) : '–'}
                        {r.status === 'BERUBAH' && Math.abs(r.priceB - r.priceA) > 1e-6 && <div className="font-semibold text-slate-900">{rpDiff(r.priceB - r.priceA)}</div>}
                      </td>
                      <td className="whitespace-nowrap p-2 text-right tabular-nums">
                        <div className="font-semibold text-slate-900">{rp(r.totalB)}</div>
                        <Change a={r.totalA} b={r.totalB} testid="compare-change" />
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-slate-500">
                    Tidak ada perbedaan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!canImport ? (
          <p className="text-[11px] text-slate-500">{baseId === header.id ? 'Versi yang dibuka hanya baca, jadi tidak bisa menerima impor. Buka versi lain (bukan yang Disetujui) untuk mengimpor.' : 'Impor baris hanya bisa ke versi yang sedang dibuka. Pilih versi itu di “Versi baru”.'}</p>
        ) : (
          <p className="text-[11px] text-slate-500">Centang baris yang belum ada atau berubah, lalu Impor: baris dari versi pembanding disalin (dengan rinciannya) ke akhir tab ini di bawah judul &quot;Impor dari …&quot;.</p>
        )}
      </div>
    </RabModal>
  );
}
