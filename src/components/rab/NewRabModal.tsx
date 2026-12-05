'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, FilePlus2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { createRab } from '@/lib/rab/rabStore';
import { isItemRow } from '@/lib/rab/rabSheet';
import { computeTotals } from '@/lib/rab/rabCalc';
import { getPhases } from '@/lib/rab/gudangkuRead';
import { RabModal, Toggle, btnPrimary, btnSecondary, rp, selectCls } from './RabUi';

/**
 * + Buat RAB Baru — pilih proyek aktif/terjadwal. Opsi B: hanya header + tab fase bersih dari
 * Master Progres Kerja (tanpa item otomatis). Opsional: Salin dari RAB Proyek Lain + rasio luas tanah.
 */
export function NewRabModal({ onClose, presetProjectId }: { onClose: () => void; presetProjectId?: string | null }) {
  const router = useRouter();
  const { snapshot, activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [projectId, setProjectId] = useState(presetProjectId || '');
  const [copyOn, setCopyOn] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [scaleOn, setScaleOn] = useState(true);
  const [busy, setBusy] = useState(false);

  const activeHeaders = useMemo(() => (rab?.rab_headers || []).filter((h) => h.is_active_revision), [rab]);
  const hasRab = new Set(activeHeaders.map((h) => h.project_id));
  const projects = useMemo(
    () =>
      [...(snapshot?.projects || [])].sort((a, b) => {
        const rank = (s: string) => (s === 'BERJALAN' ? 0 : s === 'TERJADWAL' ? 1 : 2);
        return rank(a.status) - rank(b.status) || a.project_name.localeCompare(b.project_name);
      }),
    [snapshot]
  );
  const project = projects.find((p) => p.project_id === projectId);
  const sources = activeHeaders
    .filter((h) => h.project_id !== projectId)
    .map((h) => {
      const items = (rab?.rab_work_items || []).filter((i) => i.rab_id === h.id && isItemRow(i));
      return { h, p: snapshot?.projects.find((x) => x.project_id === h.project_id), count: items.length, total: computeTotals(h, items).grandTotal };
    });
  const source = sources.find((s) => s.h.id === sourceId);
  const ratio =
    project?.land_area_m2 && source?.p?.land_area_m2 ? Number(project.land_area_m2) / Number(source.p.land_area_m2) : null;
  const phaseCount = snapshot ? getPhases(snapshot).length : 0;

  const submit = async () => {
    if (!project) return;
    setBusy(true);
    const id = await run(
      () =>
        createRab({
          user: activeUser,
          project,
          copyFromRabId: copyOn ? sourceId || null : null,
          volumeRatio: copyOn && scaleOn && ratio ? ratio : null,
        }),
      `RAB baru untuk ${project.project_name} berhasil dibuat.`
    );
    setBusy(false);
    if (id) {
      onClose();
      router.push(`/rab/${id}`);
    }
  };

  return (
    <RabModal
      title="Buat RAB Baru"
      subtitle={`Lembar kosong ala Excel. Fase tiap baris ditebak otomatis dari ${phaseCount} fase di Master Progres Kerja.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${btnSecondary} w-full md:w-auto`} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={`${btnPrimary} w-full md:w-auto`} disabled={!project || busy || (copyOn && !sourceId)} onClick={() => void submit()}>
            <FilePlus2 /> Buat RAB
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Proyek *</span>
          <select className={selectCls} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">— Pilih proyek berjalan / terjadwal —</option>
            {projects.map((p) => {
              const taken = hasRab.has(p.project_id);
              const done = p.status === 'SELESAI';
              return (
                <option key={p.project_id} value={p.project_id} disabled={taken || done}>
                  {p.project_name} · {p.status === 'BERJALAN' ? 'Berjalan' : p.status === 'TERJADWAL' ? 'Terjadwal' : 'Selesai'}
                  {taken ? ' (sudah ada RAB)' : ''}
                </option>
              );
            })}
          </select>
          {project && (
            <span className="text-xs text-slate-500">
              Klien: {project.owner_name || '-'} · Luas tanah: {project.land_area_m2 ? `${project.land_area_m2} m²` : 'belum diisi'}
            </span>
          )}
        </label>

        <div className="rounded-card border border-slate-200 p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Copy className="h-4 w-4" /> Salin dari RAB Proyek Lain
              </div>
              <div className="text-xs text-slate-500">Menyalin semua baris pekerjaan & rincian modal dari RAB sumber.</div>
            </div>
            <Toggle checked={copyOn} onChange={setCopyOn} label="Salin dari RAB Proyek Lain" />
          </div>
          {copyOn && (
            <div className="mt-3 flex flex-col gap-3">
              <select className={selectCls} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <option value="">— Pilih RAB sumber —</option>
                {sources.map((s) => (
                  <option key={s.h.id} value={s.h.id}>
                    {s.p?.project_name || s.h.project_id} · {s.h.rab_code} · {s.count} baris · {rp(s.total)}
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-between gap-3 rounded-control bg-slate-50 p-3">
                <div className="text-xs text-slate-600">
                  <div className="font-semibold text-slate-800">Sesuaikan volume otomatis (rasio luas tanah)</div>
                  {ratio ? (
                    <>
                      Rasio {project?.land_area_m2} m² ÷ {source?.p?.land_area_m2} m² = <b>× {ratio.toLocaleString('id-ID', { maximumFractionDigits: 3 })}</b>.
                      Satuan ls / unit / titik / bh / set tidak diskalakan.
                    </>
                  ) : (
                    'Isi luas tanah di kedua proyek untuk memakai rasio.'
                  )}
                </div>
                <Toggle checked={scaleOn && Boolean(ratio)} disabled={!ratio} onChange={setScaleOn} label="Sesuaikan volume dengan rasio luas tanah" />
              </div>
            </div>
          )}
        </div>
      </div>
    </RabModal>
  );
}
