'use client';

/** Alat bantu harga per fase / seluruh proyek: Auto-Markup %, Bulatkan Harga RAB, Duplikat Blok Pekerjaan. */
import React, { useState } from 'react';
import { Layers, Percent, Sigma } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { applyMarkup, applyRounding, duplicateBlock } from '@/lib/rab/rabStore';
import type { RabHeader, RabWorkItem } from '@/types/rab';
import { DraftNumber, RabModal, btnPrimary, btnSecondary, inputCls, selectCls } from './RabUi';

type Scope = 'PHASE' | 'ALL';
const STEPS = [500, 1000, 5000];

export function PhaseToolsBar({
  header,
  phaseId,
  phaseName,
  allItems,
  allOnly = false,
}: {
  header: RabHeader;
  phaseId: string | null;
  phaseName: string;
  allItems: RabWorkItem[];
  /** Lembar ala Excel: alat harga selalu berlaku untuk seluruh RAB (tanpa pilihan fase / blok). */
  allOnly?: boolean;
}) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const [dlg, setDlg] = useState<null | 'markup' | 'round' | 'block'>(null);
  const [scope, setScope] = useState<Scope>(allOnly ? 'ALL' : 'PHASE');
  const [markup, setMarkup] = useState(25);
  const [step, setStep] = useState(1000);
  const [roundAfterMarkup, setRoundAfterMarkup] = useState(true);
  const blocks = Array.from(new Set(allItems.map((i) => i.block_group).filter((b): b is string => Boolean(b)))).sort();
  const [srcBlock, setSrcBlock] = useState('');
  const [newBlock, setNewBlock] = useState('');
  const target = scope === 'ALL' ? 'ALL' : phaseId;
  const scopeLabel = scope === 'ALL' ? 'seluruh proyek' : `fase ${phaseName}`;

  const ScopePick = () => allOnly ? null : (
    <div className="grid grid-cols-2 gap-1 rounded-control border border-slate-200 p-1">
      {(['PHASE', 'ALL'] as Scope[]).map((s) => (
        <button key={s} type="button" onClick={() => setScope(s)} className={`min-h-[40px] rounded-[5px] text-sm font-semibold ${scope === s ? 'bg-brand text-brand-fg' : 'text-slate-700'}`}>
          {s === 'PHASE' ? `Fase ${phaseName}` : 'Seluruh proyek'}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div className="grid grid-cols-3 gap-2 md:flex md:flex-wrap">
        <button type="button" className={`${btnSecondary} px-2 md:px-4`} onClick={() => setDlg('markup')}>
          <Percent /> <span className="truncate">Auto-Markup %</span>
        </button>
        <button type="button" className={`${btnSecondary} px-2 md:px-4`} onClick={() => setDlg('round')}>
          <Sigma /> <span className="truncate">Bulatkan Harga RAB</span>
        </button>
        {!allOnly && (
          <button type="button" className={`${btnSecondary} px-2 md:px-4`} onClick={() => setDlg('block')}>
            <Layers /> <span className="truncate">Duplikat Blok</span>
          </button>
        )}
      </div>

      {dlg === 'markup' && (
        <RabModal
          size="sm"
          title="Auto-Markup %"
          subtitle="Harga Satuan RAB = Harga Satuan RAP × (1 + markup). Baris dengan RAP Rp. 0 dilewati."
          onClose={() => setDlg(null)}
          footer={
            <button
              type="button"
              className={`${btnPrimary} w-full md:w-auto`}
              onClick={async () => {
                await run(() => applyMarkup(activeUser, header.id, target, markup, roundAfterMarkup ? step : 0), (n) => `Markup ${markup}% diterapkan ke ${n} baris (${scopeLabel}).`);
                setDlg(null);
              }}
            >
              Terapkan
            </button>
          }
        >
          <div className="flex flex-col gap-3">
            {ScopePick()}
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-600">Markup</span>
              <div className="flex h-11 items-center rounded-control border-[1.5px] border-slate-200 bg-white">
                <DraftNumber value={markup} decimals={2} aria-label="Markup persen" onCommit={setMarkup} className="h-full w-full bg-transparent px-3 text-right text-sm outline-none" />
                <span className="pr-3 text-sm text-slate-500">%</span>
              </div>
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-5 w-5" checked={roundAfterMarkup} onChange={(e) => setRoundAfterMarkup(e.target.checked)} />
              Sekalian bulatkan ke atas kelipatan
              <select className={`${selectCls} w-36`} value={step} onChange={(e) => setStep(Number(e.target.value))}>
                {STEPS.map((s) => (
                  <option key={s} value={s}>
                    Rp. {s.toLocaleString('id-ID')}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </RabModal>
      )}

      {dlg === 'round' && (
        <RabModal
          size="sm"
          title="Bulatkan Harga RAB (ROUNDUP)"
          subtitle="Membulatkan Harga Satuan RAB ke atas ke kelipatan yang dipilih."
          onClose={() => setDlg(null)}
          footer={
            <button
              type="button"
              className={`${btnPrimary} w-full md:w-auto`}
              onClick={async () => {
                await run(() => applyRounding(activeUser, header.id, target, step), (n) => `${n} harga dibulatkan ke kelipatan Rp. ${step.toLocaleString('id-ID')} (${scopeLabel}).`);
                setDlg(null);
              }}
            >
              Bulatkan
            </button>
          }
        >
          <div className="flex flex-col gap-3">
            {ScopePick()}
            <div className="grid grid-cols-3 gap-2">
              {STEPS.map((s) => (
                <button key={s} type="button" onClick={() => setStep(s)} className={`min-h-[44px] rounded-control border text-sm font-semibold ${step === s ? 'border-transparent bg-primary text-primary-fg' : 'border-slate-200 bg-white text-slate-800'}`}>
                  Rp. {s.toLocaleString('id-ID')}
                </button>
              ))}
            </div>
          </div>
        </RabModal>
      )}

      {dlg === 'block' && (
        <RabModal
          size="sm"
          title="Duplikat Blok Pekerjaan"
          subtitle="Menyalin semua baris dengan nama blok yang sama (mis. Kamar Mandi Lt. 1 → Lt. 2) dalam 1 klik, termasuk rincian modalnya."
          onClose={() => setDlg(null)}
          footer={
            <button
              type="button"
              className={`${btnPrimary} w-full md:w-auto`}
              disabled={!srcBlock || !newBlock.trim()}
              onClick={async () => {
                const n = await run(() => duplicateBlock(activeUser, header.id, srcBlock, newBlock), (c) => `${c} baris blok "${srcBlock}" disalin menjadi "${newBlock}".`);
                if (n) {
                  setDlg(null);
                  setNewBlock('');
                }
              }}
            >
              Duplikat Blok
            </button>
          }
        >
          {blocks.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada blok. Isi kolom kecil “Blok” di bawah Uraian pada baris-baris yang ingin dikelompokkan (mis. “Kamar Mandi Lt. 1”).</p>
          ) : (
            <div className="flex flex-col gap-3">
              <select className={selectCls} value={srcBlock} onChange={(e) => setSrcBlock(e.target.value)} aria-label="Blok sumber">
                <option value="">— Pilih blok sumber —</option>
                {blocks.map((b) => (
                  <option key={b} value={b}>
                    {b} ({allItems.filter((i) => i.block_group === b).length} baris)
                  </option>
                ))}
              </select>
              <input className={inputCls} placeholder="Nama blok baru (mis. Kamar Mandi Lt. 2)" value={newBlock} onChange={(e) => setNewBlock(e.target.value)} />
            </div>
          )}
        </RabModal>
      )}
    </>
  );
}
