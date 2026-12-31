'use client';

import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Save, Trash2, Upload } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { importGroups, parseRabFile, type ParsedImport } from '@/lib/rab/historicalImport';
import { deleteHistoricalImport, saveHistoricalImport, saveHistoricalImports } from '@/lib/rab/rabStore';
import { oldDate } from '@/lib/rab/rabPriceHistory';
import { RabModal, btnPrimary, btnSecondary, btnGhostSm, inputCls, rp, vol } from './RabUi';

/**
 * Impor Excel RAB Lama (Historical Excel Scraper) → rab_historical_imports + rab_work_masters.
 * Murni referensi harga & inflasi: TIDAK membuat draf RAB proyek aktif.
 */
export function ImportExcelModal({ onClose }: { onClose: () => void }) {
  const { activeUser, notify } = useAppData();
  const { rab, run } = useRabData();
  const [year, setYear] = useState<number>(new Date().getFullYear() - 1);
  const [oldName, setOldName] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [include, setInclude] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await parseRabFile(file);
      setParsed(res);
      setFileName(file.name);
      setInclude(Object.fromEntries(res.rows.map((r) => [r.key, r.include])));
      if (!oldName) setOldName(file.name.replace(/\.(xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' '));
      if (res.rows.length === 0) notify('Tidak ada baris pekerjaan yang terbaca. Pastikan kolom: No | Uraian Pekerjaan | Volume | Satuan | Harga Satuan | Total.', 'error');
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const selected = useMemo(() => (parsed?.rows || []).filter((r) => include[r.key]), [parsed, include]);

  // Satu file bisa memuat beberapa RAB lama (kolom Proyek & Tanggal).
  const groups = useMemo(() => importGroups(selected), [selected]);
  const multi = !!parsed?.rows.some((r) => r.project);
  const had = new Set((rab?.rab_historical_imports || []).map((i) => `${i.old_project_name}|${i.rab_date || i.rab_year}`));
  const fresh = groups.filter((g) => !had.has(`${g.project}|${g.date || g.year}`));
  const freshCount = fresh.reduce((a, g) => a + g.rows.length, 0);

  const saveMulti = async () => {
    setBusy(true);
    const n = await run(
      () =>
        saveHistoricalImports(
          activeUser,
          fresh.map((g) => ({
            meta: { rab_year: g.year, rab_date: g.date, old_project_name: g.project, file_name: fileName },
            rows: g.rows.map((r) => ({ work_name: r.work_name, phase_name: r.phase_name, unit: r.unit, unit_price: r.unit_price })),
          }))
        ),
      (count) => `${count} harga dari ${fresh.length} RAB lama ditambahkan ke Pustaka Harga.`
    );
    setBusy(false);
    if (n) {
      setParsed(null);
      setFileName(null);
      setOldName('');
    }
  };

  const save = async () => {
    if (multi) return saveMulti();
    setBusy(true);
    const n = await run(
      () =>
        saveHistoricalImport(
          activeUser,
          { rab_year: year, old_project_name: oldName, file_name: fileName },
          selected.map((r) => ({ work_name: r.work_name, phase_name: r.phase_name, unit: r.unit, unit_price: r.unit_price }))
        ),
      (count) => `${count} harga pekerjaan dari ${oldName} (${year}) berhasil ditambahkan ke Pustaka Harga.`
    );
    setBusy(false);
    if (n) {
      setParsed(null);
      setFileName(null);
      setOldName('');
    }
  };

  const imports = [...(rab?.rab_historical_imports || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <RabModal
      size="xl"
      title="Impor Excel RAB Lama"
      subtitle="Format kolom: No | Uraian Pekerjaan | Volume | Satuan | Harga Satuan | Total. Baris tanpa volume & harga dibaca sebagai judul fase. Kolom Proyek dan Tanggal boleh ditambahkan bila satu file berisi beberapa RAB."
      onClose={onClose}
      footer={
        parsed ? (
          <>
            <button type="button" className={`${btnSecondary} w-full md:w-auto`} onClick={() => setParsed(null)}>
              Batal Pratinjau
            </button>
            <button type="button" className={`${btnPrimary} w-full md:w-auto`} disabled={busy || (multi ? !fresh.length : selected.length === 0 || !oldName.trim() || !year)} onClick={() => void save()}>
              <Save /> Simpan {multi ? freshCount : selected.length} Harga ke Pustaka
            </button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <div className={`grid grid-cols-1 gap-3 ${multi ? '' : 'md:grid-cols-[160px_1fr_1fr]'}`}>
          {!multi && (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-600">Tahun RAB *</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className={inputCls}
                  value={year || ''}
                  onChange={(e) => setYear(Number(e.target.value.replace(/\D/g, '').slice(0, 4)))}
                  placeholder="2024"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-600">Nama Proyek Lama *</span>
                <input type="text" className={inputCls} value={oldName} onChange={(e) => setOldName(e.target.value)} placeholder="mis. Vila Canggu" />
              </label>
            </>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">File Excel / CSV</span>
            <span className={`${btnSecondary} relative cursor-pointer`}>
              <Upload /> {fileName || 'Pilih file .xlsx / .csv'}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="absolute inset-0 cursor-pointer opacity-0"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </span>
          </label>
        </div>

        {parsed && (
          <div className="flex flex-col gap-2">
            {multi && (
              <div className="rounded-card border border-slate-200" data-testid="import-groups">
                <p className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">File ini memuat {groups.length} RAB lama. Nama proyek dan tahunnya diambil dari kolom Proyek dan Tanggal.</p>
                <ul className="divide-y divide-slate-100">
                  {groups.map((g) => (
                    <li key={`${g.project}|${g.date || g.year}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 font-semibold text-slate-900">
                        {g.project} <span className="font-normal text-slate-500">· {oldDate(g.date || String(g.year))}</span>
                      </span>
                      <span className="shrink-0 text-xs text-slate-600">{fresh.includes(g) ? `${g.rows.length} harga` : 'Sudah pernah diimpor, dilewati'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{parsed.rows.length} baris pekerjaan</span>
              {!multi && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{parsed.phases.length} fase terdeteksi</span>}
              {!parsed.headerFound && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">Header tidak ditemukan: memakai urutan kolom standar</span>}
            </div>
            <div className="overflow-x-auto rounded-card border border-slate-200">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="w-10 px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua"
                        checked={selected.length === parsed.rows.length && parsed.rows.length > 0}
                        onChange={(e) => setInclude(Object.fromEntries(parsed.rows.map((r) => [r.key, e.target.checked])))}
                        className="h-4 w-4"
                      />
                    </th>
                    <th className="px-2 py-2 text-left">Fase</th>
                    <th className="px-2 py-2 text-left">Uraian Pekerjaan</th>
                    <th className="px-2 py-2 text-right">Volume</th>
                    <th className="px-2 py-2 text-left">Satuan</th>
                    <th className="px-2 py-2 text-right">Harga Satuan</th>
                    <th className="px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.map((r) => (
                    <tr key={r.key} className={`border-t border-slate-100 ${include[r.key] ? '' : 'opacity-50'}`}>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Sertakan ${r.work_name}`}
                          checked={Boolean(include[r.key])}
                          onChange={(e) => setInclude((p) => ({ ...p, [r.key]: e.target.checked }))}
                          className="h-4 w-4"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-xs text-slate-500">{r.phase_name || '-'}</td>
                      <td className="px-2 py-1.5 font-medium text-slate-900">{r.work_name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{vol(r.volume)}</td>
                      <td className="px-2 py-1.5">{r.unit}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{rp(r.unit_price)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{rp(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileSpreadsheet className="h-4 w-4" /> Riwayat Impor ({imports.length})
          </div>
          {imports.length === 0 ? (
            <p className="rounded-card border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">Belum ada RAB lama yang diimpor.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-card border border-slate-200">
              {imports.map((imp) => (
                <li key={imp.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {imp.old_project_name} · {oldDate(imp.rab_date || String(imp.rab_year))}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {imp.items_extracted} harga · {imp.file_name || '-'} · {new Date(imp.created_at).toLocaleDateString('id-ID')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`${btnGhostSm} text-red-700`}
                    onClick={() => void run(() => deleteHistoricalImport(activeUser, imp.id), `Data impor ${imp.old_project_name} dihapus.`)}
                  >
                    <Trash2 /> Hapus
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </RabModal>
  );
}
