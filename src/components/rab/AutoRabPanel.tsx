'use client';

/**
 * Tahap H: Saran RAB lengkap (di bawah Ringkasan bangunan, bukan di tabel utama).
 * Pengguna memilih bagian yang dipakai, lalu "Pakai ke lembar RAB" menambahkan baris Bagian + item.
 */
import React, { useMemo, useState } from 'react';
import { Boxes, CheckCircle2, ClipboardList, ListTree, PaintRoller, RefreshCw, Ruler, Sparkles, Zap } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { formatRupiah } from '@/lib/inventoryEngine';
import { buildAutoRab, makePriceFinder, sectionTotal } from '@/lib/rab/autoRab';
import { fmt } from '@/lib/rab/rabRooms';
import { addMissingRows, addPaintPrep, appendDraftSections, applyAutoVolumes, missingPaintPrep, updateRabFromDwg, updateSite } from '@/lib/rab/rabStore';
import { estimateGone, sheetDraft } from '@/lib/rab/rabSheetStyle';
import { samePartsText, syncSpec } from '@/lib/rab/rabFold';
import { syncCoats } from '@/lib/rab/rabPaintCoats';
import { syncWallName } from '@/lib/rab/rabWallMat';
import { missingRows } from '@/lib/rab/rabMissing';
import { panelGone } from '@/lib/rab/rabPanel';
import { tileSync } from '@/lib/rab/rabFloorTile';
import { UpdateRabModal } from './UpdateRabModal';
import { MaterialNeedsPanel } from './MaterialNeedsPanel';
import { CompactRows } from './CompactRows';
import { OldPriceFill } from './OldPriceFill';
import { volumeInUnit } from '@/lib/rab/rabUnitConv';
import type { RabHeader, RabItemPart, RabWorkItem } from '@/types/rab';
import { btnPrimary, btnSecondary } from './RabUi';
import { useMaterialSpecs } from '@/lib/rab/materialSpecs';

export function AutoRabPanel({ header, rows, readOnly }: { header: RabHeader; rows: RabWorkItem[]; readOnly: boolean }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const site = header.site;
  const priceOf = useMemo(() => makePriceFinder(rab?.rab_work_masters || [], rab?.rab_work_items || [], header.id, rab?.rab_historical_imports || []), [rab, header.id]);
  const specs = useMaterialSpecs();
  // Hitungan rinci (untuk bahan) dan bentuk gaya RAB lama yang masuk ke lembar.
  const raw = useMemo(() => (site ? buildAutoRab(site, priceOf, specs) : []), [site, priceOf, specs]);
  const sections = useMemo(() => (site ? sheetDraft(raw, site, rows.flatMap((r) => r.dwg_source_ref || []), priceOf) : []), [raw, site, rows, priceOf]);
  const [off, setOff] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState(false);
  const [needs, setNeeds] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  // DWG Notulen 01 T2: status sinkron tiap baris saran terhadap baris RAB yang sudah ditambahkan.
  const inSheet = useMemo(() => {
    const m = new Map<string, RabWorkItem>();
    for (const it of rows) if (it.dwg_source_ref) m.set(it.dwg_source_ref, it);
    return m;
  }, [rows]);
  const [updated, setUpdated] = useState<{ vol: number; add: number } | null>(null);
  const [pick, setPick] = useState(false);

  if (!sections.length) return null;
  const rowState = (ref?: string, volume?: number, name = '', parts?: RabItemPart[]) => {
    const it = ref ? inSheet.get(ref) : undefined;
    if (!it) return null;
    return { it, outdated: Math.abs(Number(it.volume) - (volumeInUnit(it, Number(volume)) ?? Number(it.volume))) >= 0.005 || syncCoats(it.work_name, name) != null || syncWallName(it.work_name, name) != null || syncSpec(it, parts) != null || (!!name && !samePartsText(it.detail, parts)) };
  };
  const syncedCount = sections.reduce((a, s) => a + s.rows.filter((r) => rowState(r.ref, r.volume)).length, 0);
  // Batch 22: ukuran keramik baru yang belum ada di lembar & ukuran lama yang tidak dipakai lagi.
  const tiles = tileSync(rows.map((r) => r.dwg_source_ref), sections);
  const gateGone = panelGone(rows.map((r) => r.dwg_source_ref), sections);
  const estGone = estimateGone(rows, sections);
  const tileGone = rows.filter((r) => (estGone.has(r.dwg_source_ref || '') || tiles.gone.has(r.dwg_source_ref || '') || gateGone.has(r.dwg_source_ref || '')) && Number(r.volume) > 0).length;
  const outdatedCount = sections.reduce((a, s) => a + s.rows.filter((r) => rowState(r.ref, r.volume, r.name, r.parts)?.outdated).length, 0) + tiles.add.length + tileGone;
  // Pekerjaan denah yang belum ada di lembar; keramik ukuran baru sudah ditangani tileSync.
  const tileAdd = new Set(tiles.add.map((r) => r.ref));
  const missing = inSheet.size
    ? missingRows(rows, sections)
        .map((s) => ({ ...s, rows: s.rows.filter((m) => !tileAdd.has(m.row.ref)) }))
        .filter((s) => s.rows.length)
    : [];
  const missingCount = missing.reduce((a, s) => a + s.rows.length, 0);
  const chosen = sections.filter((s) => !off.has(s.key));
  const total = chosen.reduce((a, s) => a + sectionTotal(s), 0);
  const items = chosen.reduce((a, s) => a + s.rows.length, 0);
  const noPrice = chosen.reduce((a, s) => a + s.rows.filter((r) => !r.price).length, 0);
  const existing = rows.filter((r) => (r.row_type || 'ITEM') === 'ITEM' && r.work_name.trim()).length;

  const apply = () =>
    run(async () => {
      const n = await appendDraftSections(activeUser, header.id, chosen);
      await applyAutoVolumes(header.id);
      setDone(n);
    }, `Saran RAB ditambahkan ke lembar (${chosen.length} bagian)`);

  const prep = readOnly ? [] : missingPaintPrep(rows);
  const doPrep = () => run(() => addPaintPrep(activeUser, header.id), 'Pengamplasan & cat alkali ditambahkan sebelum cat dinding. Harganya masih kosong.');

  const doUpdate = (refs: Set<string>) => {
    const add = missing.map((s) => ({ ...s, rows: s.rows.filter((m) => refs.has(m.row.ref!)) }));
    setPick(false);
    return run(async () => {
      const vol = await updateRabFromDwg(activeUser, header.id, sections);
      const n = refs.size ? await addMissingRows(activeUser, header.id, add, sections.map((s) => s.key)) : 0;
      setUpdated({ vol, add: n });
    }, refs.size ? `RAB diperbarui dari denah, ${refs.size} pekerjaan ditambahkan` : 'Volume RAB diperbarui dari DWG');
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border-2 border-primary/50 bg-white p-4 shadow-sm" data-testid="auto-rab">
      <div className="flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch" data-testid="auto-rab-sync">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-amber-500" /> Saran RAB lengkap
            </h3>
            {syncedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800" data-testid="sync-badge">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Sudah Masuk ke Penawaran Klien (RAB) · {syncedCount} item
              </span>
            )}
            {missingCount > 0 && !readOnly && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800" data-testid="missing-count">
                {missingCount} pekerjaan belum ada di lembar
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Disusun otomatis dari ruangan, denah dan struktur: {chosen.length} bagian · {items} item · <b className="text-slate-800">{formatRupiah(total)}</b>
            {noPrice > 0 && <span className="text-amber-700"> · {noPrice} item belum ada harganya</span>}
          </p>
        </div>
        {outdatedCount + missingCount > 0 && !readOnly && (
          <button type="button" className={`${btnSecondary} shrink-0 max-sm:w-full max-sm:justify-center`} onClick={() => (missingCount ? setPick(true) : void doUpdate(new Set()))} data-testid="update-rab">
            <RefreshCw /> Update RAB{outdatedCount > 0 ? ` (${outdatedCount})` : ''}
          </button>
        )}
      </div>

      {tiles.add.length > 0 && !readOnly && (
        <p className="rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="tile-new-rows">
          Keramik baru belum ada di lembar: {tiles.add.map((r) => r.name!.replace(/^Pasang /, '')).join(', ')}. Tekan Update RAB untuk menambahkannya di bawah baris keramik yang ada, lalu cek harganya.
        </p>
      )}
      {prep.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-amber-200 bg-amber-50 px-3 py-2" data-testid="paint-prep">
          <p className="min-w-0 flex-1 text-xs text-amber-900">
            Lembar RAB sudah berisi cat dinding, tetapi belum ada pengamplasan / cat alkali sebelumnya. Baris baru masuk tanpa harga, jadi total tidak berubah sampai Anda mengisinya.
          </p>
          <button type="button" className={`${btnSecondary} max-sm:w-full max-sm:justify-center`} onClick={doPrep} data-testid="add-paint-prep">
            <PaintRoller /> Tambahkan sebelum cat
          </button>
        </div>
      )}

      {!readOnly && <CompactRows rabId={header.id} rows={rows} />}
      {!readOnly && <OldPriceFill rabId={header.id} rows={rows} />}

      <div className="flex flex-wrap gap-1.5">
        {sections.map((s) => {
          const on = !off.has(s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setOff((cur) => {
                  const n = new Set(cur);
                  if (n.has(s.key)) n.delete(s.key);
                  else n.add(s.key);
                  return n;
                })
              }
              className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-400 line-through'}`}
            >
              {s.title.replace(/^Pekerjaan /, '')}
            </button>
          );
        })}
      </div>

      {/* Revisi 15 Des: keterangan di atas tombol Pakai ke Lembar RAB */}
      <div className="flex flex-col gap-2">
        <p className="text-xs text-slate-500">
          <Zap className="inline h-3 w-3 text-amber-500" /> ikut berubah bila ruangan diubah · <Ruler className="inline h-3 w-3 text-sky-600" /> dihitung sekali dari denah (bisa diketik ulang).
          Harga dari RAB aplikasi, lalu dari Excel RAB lama proyek terakhir (ditandai Cek Harga).
          {existing > 0 && ` Lembar sudah berisi ${existing} item; saran ditambahkan di bawahnya.`}
        </p>
        {/* Update 22 Des: Kebutuhan Material & Lihat rincian sejajar tombol Pakai, rata kanan. */}
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <button type="button" className={`${btnPrimary} max-sm:w-full max-sm:justify-center`} onClick={apply} disabled={!chosen.length}>
              <ClipboardList /> Pakai ke lembar RAB
            </button>
          )}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:ml-0 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
            <button type="button" className={`${btnSecondary} max-sm:px-2`} onClick={() => setNeeds((v) => !v)} aria-expanded={needs} data-testid="material-needs-btn">
              <Boxes /> Kebutuhan Material
            </button>
            <button type="button" className={`${btnSecondary} max-sm:px-2`} onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="auto-rab-detail">
              <ListTree /> {open ? 'Tutup rincian' : 'Lihat rincian'}
            </button>
          </div>
        </div>
      </div>
      {needs && site && (
        <MaterialNeedsPanel site={site} sections={raw.filter((s) => !off.has(s.key))} readOnly={readOnly} onMat={(m) => void run(() => updateSite(activeUser, header.id, { ...site, wall_mat: m }, site))} />
      )}
      {open && (
        <div className="overflow-x-auto rounded-card border border-slate-200">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-2 py-1.5 font-semibold">Uraian</th>
                <th className="px-2 py-1.5 text-right font-semibold">Volume</th>
                <th className="px-2 py-1.5 font-semibold">Satuan</th>
                <th className="px-2 py-1.5 text-right font-semibold">Harga satuan</th>
                <th className="px-2 py-1.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {chosen.map((s, si) => (
                <React.Fragment key={s.key}>
                  <tr className="border-t border-slate-200 bg-slate-100/70 font-bold text-slate-900">
                    <td className="px-2 py-1.5" colSpan={4}>
                      {String.fromCharCode(65 + si)}. {s.title}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{formatRupiah(sectionTotal(s))}</td>
                  </tr>
                  {s.rows.map((r, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-2 py-1.5">
                        <span className="mr-1 text-slate-400">{i + 1}.</span>
                        {r.name}
                        {(() => {
                          const st = rowState(r.ref, r.volume, r.name, r.parts);
                          return st ? (
                            <span
                              className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.outdated ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}
                              title={st.outdated ? `Di RAB: ${st.it.work_name}, ${fmt(Number(st.it.volume))} ${r.unit}. Hitungan DWG terbaru: ${r.name}, ${fmt(r.volume)} ${r.unit}. Tekan Update RAB.` : undefined}
                            >
                              {st.outdated ? 'Perlu Update RAB' : 'Sudah Masuk ke Penawaran Klien (RAB)'}
                            </span>
                          ) : null;
                        })()}
                        <div className="text-xs text-slate-500" data-testid="formula-text">
                          Rumus: {r.explain}
                        </div>
                        {r.parts && (
                          <div className="text-xs text-slate-500" data-testid="draft-parts">
                            Sudah termasuk: {r.parts.map((p) => `${p.name.replace(/\s*\(.*$/, '').toLowerCase()} ${fmt(p.volume)} ${p.unit}`).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums" title={r.explain}>
                        <span className="inline-flex items-center gap-1">
                          {r.source === 'AUTO' ? <Zap className="h-3.5 w-3.5 text-amber-500" aria-label="otomatis" /> : r.source === 'RUMUS' ? <Ruler className="h-3.5 w-3.5 text-sky-600" aria-label="dari denah" /> : null}
                          {fmt(r.volume)}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">{r.unit}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" title={r.priceFrom || 'Belum ada harga di Master Pekerjaan / RAB lama'}>
                        {r.price ? formatRupiah(r.price) : <span className="text-amber-700">isi nanti</span>}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.price ? formatRupiah(r.price * r.volume) : '-'}</td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
              <tr className="border-t-2 border-slate-300 font-bold">
                <td className="px-2 py-2" colSpan={4}>
                  Jumlah
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{formatRupiah(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {pick && <UpdateRabModal missing={missing} outdated={outdatedCount} onApply={(refs) => void doUpdate(refs)} onClose={() => setPick(false)} />}
      {updated != null && (
        <p className="text-sm font-semibold text-emerald-700">
          {updated.vol} baris RAB diperbarui volumenya{updated.add > 0 && `, ${updated.add} pekerjaan ditambahkan`} (harga satuan yang ada tidak diubah).
        </p>
      )}
      {done != null && <p className="text-sm font-semibold text-emerald-700">{done} baris ditambahkan ke lembar RAB. Buka Menu → Penawaran Klien untuk melihatnya.</p>}
    </section>
  );
}
