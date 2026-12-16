'use client';

/**
 * Revisi 16 Des (B6): Bandingkan versi RAB & impor baris dari versi lain (mis. versi Disetujui).
 */
import React, { useMemo, useState } from 'react';
import type { RabHeader, RabWorkItem } from '@/types/rab';
import { compareVersions, type CompareStatus } from '@/lib/rab/rabCompare';
import { importItemsFrom } from '@/lib/rab/rabStore';
import { isApproved, rabDisplayName, versionLabel } from '@/lib/rab/rabVersions';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { RabModal, btnPrimary, rp, selectCls } from './RabUi';

const STATUS: Record<CompareStatus, { label: string; cls: string }> = {
  SAMA: { label: 'Sama', cls: 'bg-slate-100 text-slate-600' },
  BERUBAH: { label: 'Berubah', cls: 'bg-amber-100 text-amber-800' },
  BARU: { label: 'Baru', cls: 'bg-emerald-100 text-emerald-800' },
  HILANG: { label: 'Tidak ada di versi ini', cls: 'bg-red-100 text-red-700' },
};
const fmt = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 });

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
  project?: { owner_name?: string | null } | null;
  tabId: string;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const others = versions.filter((v) => v.id !== header.id);
  const def = others.find(isApproved) || others[others.length - 1];
  const [otherId, setOtherId] = useState<string>(def?.id || '');
  const [filter, setFilter] = useState<'BEDA' | 'SEMUA'>('BEDA');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const other = others.find((v) => v.id === otherId);
  const otherItems = useMemo(() => (rab?.rab_work_items || []).filter((i) => i.rab_id === otherId), [rab, otherId]);
  const cmp = useMemo(() => compareVersions(otherItems, items), [otherItems, items]);
  const rows = cmp.rows.filter((r) => filter === 'SEMUA' || r.status !== 'SAMA');
  const importable = (r: (typeof cmp.rows)[number]) => !readOnly && Boolean(r.a) && (r.status === 'HILANG' || r.status === 'BERUBAH');
  const doImport = async () => {
    const ids = cmp.rows.filter((r) => pick.has(r.key) && r.a).map((r) => r.a!.id);
    const n = await run(() => importItemsFrom(activeUser, header.id, ids, { tabId, heading: `Impor dari ${other ? versionLabel(other) : 'versi lain'}` }), `${ids.length} baris diimpor ke versi ini.`);
    if (n != null) setPick(new Set());
  };
  if (!others.length)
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
        !readOnly && (
          <button type="button" className={btnPrimary} disabled={!pick.size} onClick={() => void doImport()} data-testid="compare-import">
            Impor {pick.size || ''} baris terpilih ke versi ini
          </button>
        )
      }
    >
      <div className="flex flex-col gap-3" data-testid="version-compare">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">
            Bandingkan dengan
            <select className={selectCls} value={otherId} onChange={(e) => { setOtherId(e.target.value); setPick(new Set()); }} data-testid="compare-other">
              {others.map((v) => (
                <option key={v.id} value={v.id}>
                  {rabDisplayName(v, project as never)}
                  {isApproved(v) ? ' · Disetujui' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-1 text-xs">
            {(['BEDA', 'SEMUA'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[32px] rounded-full px-3 font-semibold ${filter === f ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
                {f === 'BEDA' ? 'Hanya yang beda' : 'Semua baris'}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-control bg-slate-50 p-2">
            <div className="text-slate-500">{other ? versionLabel(other) : '-'}</div>
            <div className="font-bold tabular-nums text-slate-900">{rp(cmp.totalA)}</div>
          </div>
          <div className="rounded-control bg-slate-50 p-2">
            <div className="text-slate-500">{versionLabel(header)} (dibuka)</div>
            <div className="font-bold tabular-nums text-slate-900">{rp(cmp.totalB)}</div>
          </div>
          <div className={`rounded-control p-2 ${cmp.totalB - cmp.totalA > 0 ? 'bg-red-50' : 'bg-emerald-50'}`}>
            <div className="text-slate-500">Selisih (sebelum diskon/pajak)</div>
            <div className="font-bold tabular-nums text-slate-900" data-testid="compare-diff">
              {cmp.totalB - cmp.totalA >= 0 ? '+' : '−'}
              {rp(Math.abs(cmp.totalB - cmp.totalA))}
            </div>
          </div>
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-control border border-slate-200">
          <table className="w-full text-xs" data-testid="compare-table">
            <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
              <tr>
                {!readOnly && <th className="w-8 p-2" />}
                <th className="p-2 font-semibold">Uraian</th>
                <th className="p-2 text-right font-semibold">Volume lama → dibuka</th>
                <th className="p-2 text-right font-semibold">Harga satuan lama → dibuka</th>
                <th className="p-2 text-right font-semibold">Selisih jumlah</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-slate-100 align-top" data-testid="compare-row" data-status={r.status}>
                  {!readOnly && (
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
                    <span className={`mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {r.a ? fmt(r.volA) : '–'} → {r.b ? fmt(r.volB) : '–'} {r.unit}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {r.a ? rp(r.priceA) : '–'} → {r.b ? rp(r.priceB) : '–'}
                  </td>
                  <td className={`p-2 text-right font-semibold tabular-nums ${r.totalB - r.totalA > 0 ? 'text-red-700' : r.totalB - r.totalA < 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {r.totalB - r.totalA >= 0 ? '+' : '−'}
                    {rp(Math.abs(r.totalB - r.totalA))}
                  </td>
                </tr>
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
        {readOnly ? (
          <p className="text-[11px] text-slate-500">Versi yang dibuka hanya baca, jadi tidak bisa menerima impor. Buka versi lain (bukan yang Disetujui) untuk mengimpor.</p>
        ) : (
          <p className="text-[11px] text-slate-500">Centang baris yang belum ada atau berubah, lalu Impor: baris dari versi pembanding disalin (dengan rinciannya) ke akhir tab ini di bawah judul &quot;Impor dari …&quot;.</p>
        )}
      </div>
    </RabModal>
  );
}
