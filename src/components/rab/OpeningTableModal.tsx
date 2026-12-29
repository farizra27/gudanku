'use client';

/**
 * Tabel Pintu & Jendela: diedit langsung seperti lembar kerja dan ikut ke denah, 3D & RAB (datanya sama).
 * Hitungannya di rabOpeningTable.ts, dipakai juga oleh Gambar Kerja & Excel.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, FileSpreadsheet, MapPin, X } from 'lucide-react';
import type { DoorVariant, RabOpeningType, RabSiteModel, SwingDir, SwingHand, WindowVariant } from '@/types/rab';
import { ALU_BLACK, ALU_WHITE } from '@/lib/rab/rab3d';
import { cornerRows } from '@/lib/rab/rabCornerGlass';
import { floorName } from '@/lib/rab/rabFloors';
import { GARAGE_MODEL, isGarage } from '@/lib/rab/rabGarage';
import { panesFrom } from '@/lib/rab/rabWindowPanes';
import { cmOf, codeTaken, DOOR_MODEL, HAND_NOTE, mirrorNote, openingRows, openingXlsx, patchType, placeSummary, setTypeSwing, setUnitSwing, setUnitType, sillSummary, swingLabel, swingParts, WINDOW_MODEL, type OpeningRow, type OpeningUnit } from '@/lib/rab/rabOpeningTable';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import { btnGhostSm, btnSecondary, DraftNumber, DraftText } from './RabUi';

const cell = 'h-9 w-full rounded-control border border-transparent bg-transparent px-2 text-sm text-slate-900 hover:border-slate-200 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:hover:border-transparent';
const th = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2 py-2 text-left text-xs font-semibold text-slate-600';
const td = 'border-b border-slate-100 px-1 py-1 align-middle';
const HANDS: [SwingHand, SwingDir][] = [['LEFT', 'IN'], ['RIGHT', 'IN'], ['LEFT', 'OUT'], ['RIGHT', 'OUT']];

/** Pilihan arah tanpa kembar (mis. double swing hanya ke dalam / ke luar). */
const swingOpts = (t: RabOpeningType) => {
  const seen = new Set<string>();
  return HANDS.flatMap(([h, d]) => {
    const s = swingLabel(t, h, d);
    return s === '-' || seen.has(s) ? [] : (seen.add(s), [{ v: `${h}|${d}`, s }]);
  });
};
const valOf = (t: RabOpeningType, h: SwingHand, d: SwingDir) => swingOpts(t).find((o) => o.s === swingLabel(t, h, d))?.v ?? '';

export function OpeningTableModal({ site, readOnly, projectName, onSave, onGo, onClose }: { site: RabSiteModel; readOnly: boolean; projectName?: string; onSave: (s: RabSiteModel) => void; /** Editor DWG: tunjukkan unit ini di denah. */ onGo?: (u: OpeningUnit) => void; onClose: () => void }) {
  const latest = useRef(site);
  useEffect(() => {
    latest.current = site;
  }, [site]);
  const save = (f: (s: RabSiteModel) => RabSiteModel) => {
    const next = f(latest.current);
    latest.current = next;
    setErr('');
    onSave(next);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  // Isian yang ditolak dipasang ulang supaya kembali ke nilai semula.
  const [bad, setBad] = useState(0);
  const refuse = (m: string) => {
    setErr(m);
    setBad((n) => n + 1);
  };
  const rows = useMemo(() => openingRows(site), [site]);
  const corner = useMemo(() => cornerRows(site), [site]);
  const used = rows.filter((q) => q.n > 0);
  const unused = rows.filter((q) => q.n === 0);
  const sum = (k: 'PINTU' | 'JENDELA') => used.filter((q) => q.type.kind === k).reduce((a, q) => a + q.n, 0);
  const put = (id: string, p: Partial<RabOpeningType>) => save((s) => patchType(s, id, p));

  const setCode = (q: OpeningRow, v: string) => {
    const code = v.trim();
    if (!code) return refuse('Kode tidak boleh kosong.');
    if (codeTaken(latest.current, q.type.id, code)) return refuse(`Kode ${code} sudah dipakai tipe lain.`);
    setErr('');
    put(q.type.id, { code });
  };
  const size = (q: OpeningRow, k: 'width' | 'height', v0: number) => {
    // Baris pintu garasi yang turun mengikuti lantai: yang diubah tetap tinggi tipenya (tanpa bagian yang turun).
    const v = k === 'height' ? v0 - q.sink * 100 : v0;
    if (v < 20 || v > 1000) return refuse('Ukuran daun antara 20 dan 1.000 cm.');
    setErr('');
    put(q.type.id, { [k]: Math.round(v * 10) / 1000 });
  };

  const table = (list: OpeningRow[], placed: boolean) => (
    <table className={`w-full ${placed ? 'min-w-[82rem]' : 'min-w-[64rem]'} border-separate border-spacing-0 text-sm`}>
      <thead>
        <tr>
          <th className={`${th} left-0 z-20`}>Kode</th>
          <th className={th}>Nama</th>
          <th className={th}>Model</th>
          <th className={`${th} text-right`}>Lebar daun</th>
          <th className={`${th} text-right`}>Tinggi daun</th>
          <th className={th} title="Ukuran luar kusen = bolongan dinding">Kusen luar</th>
          <th className={`${th} text-right`}>Ambang bawah</th>
          <th className={th}>Bahan</th>
          <th className={th}>Arah bukaan</th>
          {placed && <th className={`${th} text-right`}>Jumlah</th>}
          {placed && <th className={th}>Letak</th>}
        </tr>
      </thead>
      <tbody>
        {list.map((q) => {
          const t = q.type;
          const door = t.kind === 'PINTU';
          const opts = swingOpts(t);
          const vals = new Set(q.units.map((u) => valOf(t, u.hand, u.dir)));
          const on = open === q.key;
          return (
            <React.Fragment key={q.key}>
              <tr data-testid="opening-row">
                <td className={`${td} sticky left-0 z-[5] min-w-[5rem] bg-white`}>
                  <DraftText key={bad} className={`${cell} font-bold`} value={t.code} disabled={readOnly} onCommit={(v) => setCode(q, v)} aria-label={`Kode ${t.code}`} data-testid="ot-code" />
                </td>
                <td className={`${td} min-w-[10rem]`}>
                  <DraftText className={cell} value={t.name} disabled={readOnly || q.sink !== 0} onCommit={(v) => put(t.id, { name: v.trim() || t.name })} aria-label={`Nama ${t.code}`} />
                </td>
                <td className={`${td} min-w-[11.5rem]`}>
                  <select className={cell} disabled={readOnly} value={isGarage(t) ? t.door_variant || 'SECTIONAL' : door ? t.door_variant || 'SWING' : t.window_variant || 'STANDARD'} aria-label={`Model ${t.code}`} data-testid="ot-model" onChange={(e) => put(t.id, door ? { door_variant: e.target.value as DoorVariant } : { window_variant: e.target.value as WindowVariant, ...(e.target.value === 'CUSTOM' && !t.panes ? { panes: panesFrom(t) } : {}) })}>
                    {Object.entries(isGarage(t) ? GARAGE_MODEL : door ? DOOR_MODEL : WINDOW_MODEL).map(([k, s]) => (
                      <option key={k} value={k}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={`${td} w-24`}>
                  <DraftNumber key={bad} className={`${cell} text-right tabular-nums`} decimals={1} value={Math.round(t.width * 1000) / 10} disabled={readOnly} onCommit={(v) => size(q, 'width', v)} aria-label={`Lebar daun ${t.code}`} data-testid="ot-w" />
                </td>
                <td className={`${td} w-24`}>
                  <DraftNumber key={bad} className={`${cell} text-right tabular-nums`} decimals={1} value={Math.round(t.height * 1000) / 10} disabled={readOnly} onCommit={(v) => size(q, 'height', v)} aria-label={`Tinggi daun ${t.code}`} data-testid="ot-h" />
                </td>
                <td className={`${td} whitespace-nowrap px-2 tabular-nums text-slate-700`} data-testid="ot-frame">
                  {cmOf(q.fw)} × {cmOf(q.fh)}
                </td>
                <td className={`${td} w-24`}>
                  {q.sill == null || t.to_floor ? (
                    <span className="block px-2 text-right text-slate-500">{q.sill == null ? '-' : '0'}</span>
                  ) : (
                    <DraftNumber className={`${cell} text-right tabular-nums`} decimals={1} value={Math.round(q.sill * 1000) / 10} disabled={readOnly} onCommit={(v) => put(t.id, { sill: Math.max(0, v) / 100 })} aria-label={`Ambang bawah ${t.code}`} title={sillSummary(q).includes('/') ? `Per letak: ${sillSummary(q)} cm` : undefined} data-testid="ot-sill" />
                  )}
                </td>
                <td className={`${td} min-w-[11rem]`}>
                  <select
                    className={cell}
                    disabled={readOnly}
                    value={t.mat === 'ALUMINIUM' ? (t.color === ALU_WHITE ? 'PUTIH' : 'HITAM') : 'KAYU'}
                    aria-label={`Bahan ${t.code}`}
                    data-testid="ot-mat"
                    onChange={(e) => put(t.id, e.target.value === 'KAYU' ? { mat: undefined, color: undefined, leaf_color: undefined } : { mat: 'ALUMINIUM', color: e.target.value === 'PUTIH' ? ALU_WHITE : ALU_BLACK, leaf_color: undefined, design_id: undefined })}
                  >
                    <option value="KAYU">Kayu</option>
                    <option value="HITAM">Aluminium hitam</option>
                    <option value="PUTIH">Aluminium putih</option>
                  </select>
                </td>
                <td className={`${td} min-w-[14.5rem]`}>
                  {opts.length ? (
                    <select className={cell} disabled={readOnly} value={vals.size > 1 ? '' : ([...vals][0] ?? valOf(t, t.swing_hand ?? 'LEFT', t.swing_dir ?? 'IN'))} aria-label={`Arah bukaan ${t.code}`} data-testid="ot-swing" onChange={(e) => { const [h, d] = e.target.value.split('|') as [SwingHand, SwingDir]; save((s) => setTypeSwing(s, t.id, h, d)); }}>
                      {vals.size > 1 && (
                        <option value="" disabled>
                          Beragam
                        </option>
                      )}
                      {opts.map((o) => (
                        <option key={o.v} value={o.v}>
                          {o.s}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="px-2 text-slate-500">-</span>
                  )}
                </td>
                {placed && (
                  <>
                    <td className={`${td} px-2 text-right font-bold tabular-nums`} data-testid="ot-n">
                      {q.n.toLocaleString('id-ID')}
                    </td>
                    <td className={`${td} min-w-[14rem]`}>
                      <button type="button" className="flex min-h-[36px] w-full items-center gap-1 rounded-control px-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:hover:bg-transparent" disabled={!q.units.length} aria-expanded={on} onClick={() => setOpen(on ? null : q.key)} data-testid="ot-open">
                        {q.units.length > 0 && (on ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />)}
                        <span className={on ? '' : 'line-clamp-2'}>{placeSummary(site, q)}</span>
                      </button>
                    </td>
                  </>
                )}
              </tr>
              {on && (
                <tr>
                  <td colSpan={11} className="border-b border-slate-200 bg-slate-50 p-2">
                    <ul className="sticky left-2 flex max-w-[calc(100vw-3rem)] flex-col gap-1.5 sm:max-w-3xl">
                      {q.units.map((u) => (
                        <UnitLine key={u.key} site={site} q={q} u={u} rows={rows} readOnly={readOnly} save={save} onGo={onGo && (() => onGo(u))} />
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
        {placed && corner.map((c) => (
          <tr key={c.code} data-testid="opening-corner">
            <td className={`${td} sticky left-0 z-[5] bg-white px-3 font-bold`}>{c.code}</td>
            <td className={`${td} px-3`} colSpan={6}>
              {c.name}
            </td>
            <td className={`${td} px-3`}>Aluminium {c.white ? 'putih' : 'hitam'}</td>
            <td className={`${td} px-3 text-slate-500`}>-</td>
            <td className={`${td} px-2 text-right font-bold tabular-nums`}>{c.n.toLocaleString('id-ID')}</td>
            <td className={`${td} px-2 text-xs text-slate-700`}>{c.parts.join('; ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/50 sm:p-4" role="dialog" aria-modal="true" aria-label="Tabel Pintu & Jendela" data-testid="opening-table">
      <div className="flex h-[100dvh] w-full max-w-[96rem] flex-col gap-3 overflow-hidden bg-white p-3 shadow-xl sm:h-auto sm:max-h-[94dvh] sm:rounded-sheet sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Tabel Pintu &amp; Jendela</h3>
            <p className="text-xs text-slate-600" data-testid="opening-table-sum">
              {sum('PINTU')} pintu, {sum('JENDELA')} jendela{corner.length ? `, ${corner.reduce((a, c) => a + c.n, 0)} kaca sudut` : ''}. Ukuran dalam cm.{readOnly ? '' : ' Ubah di tabel, denah dan RAB ikut berubah.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" className={`${btnSecondary} max-sm:px-3`} disabled={!used.length && !corner.length} onClick={() => downloadBlob(openingXlsx(site, projectName || 'Proyek'), `Daftar Kusen ${projectName || ''}.xlsx`.replace(/[\\/:*?"<>|]/g, '-').replace(' .', '.'))} data-testid="opening-table-xlsx">
              <FileSpreadsheet /> <span className="max-sm:hidden">Unduh Excel</span>
              <span className="sm:hidden">Excel</span>
            </button>
            <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
              <X />
            </button>
          </div>
        </div>
        {err && (
          <p role="alert" className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {err}
          </p>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <section className="flex flex-col gap-2" data-testid="opening-used">
            <h4 className="text-sm font-bold text-slate-900">Terpasang di denah</h4>
            {used.length || corner.length ? (
              <div className="overflow-x-auto rounded-card border border-slate-200">{table(used, true)}</div>
            ) : (
              <p className="rounded-card border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">Belum ada pintu atau jendela di denah. Seret dari tab Bukaan &amp; Pagar di Editor DWG, tabelnya terisi sendiri.</p>
            )}
          </section>
          <section className="flex flex-col gap-2" data-testid="opening-unused">
            <h4 className="text-sm font-bold text-slate-900">
              Belum terpasang {unused.length > 0 && <span className="font-medium text-slate-500">({unused.length} tipe)</span>}
            </h4>
            {unused.length > 0 ? (
              <div className="overflow-x-auto rounded-card border border-slate-200">{table(unused, false)}</div>
            ) : (
              <p className="text-sm text-slate-600">Semua tipe pintu dan jendela sudah terpasang.</p>
            )}
          </section>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Kusen luar = daun + kusen 5 cm. {HAND_NOTE} {mirrorNote(site)} Tabel ini juga tercetak di Gambar Kerja.
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}

function UnitLine({ site, q, u, rows, readOnly, save, onGo }: { site: RabSiteModel; q: OpeningRow; u: OpeningUnit; rows: OpeningRow[]; readOnly: boolean; save: (f: (s: RabSiteModel) => RabSiteModel) => void; onGo?: () => void }) {
  const t = q.type;
  const p = swingParts(t);
  const opts = swingOpts(t);
  const sel = 'h-9 rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-50';
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5" data-testid="opening-unit">
      <span className="min-w-0 flex-1 basis-48 text-xs text-slate-700">
        <b className="text-sm text-slate-900">{u.room.name}</b>
        {u.n > 1 ? ` × ${u.n} unit` : ''}
        <span className="block">
          {floorName(site, u.floor)}, dinding {u.side}, {cmOf(u.off)} cm dari ujung{u.through ? `, tembus ke ${u.through}` : ''}
        </span>
      </span>
      <select className={sel} disabled={readOnly} value={t.id} aria-label={`Tipe di ${u.room.name}`} data-testid="unit-type" onChange={(e) => save((s) => setUnitType(s, u, e.target.value))}>
        {rows
          .filter((r, i, a) => r.type.kind === t.kind && a.findIndex((x) => x.type.id === r.type.id) === i)
          .map((r) => (
            <option key={r.type.id} value={r.type.id}>
              {r.type.code} · {cmOf(r.type.width)} × {cmOf(r.type.height - r.sink)}
            </option>
          ))}
      </select>
      {opts.length > 0 && (p.hand || p.dir) && (
        <select className={sel} disabled={readOnly} value={valOf(t, u.hand, u.dir)} aria-label={`Arah bukaan di ${u.room.name}`} data-testid="unit-swing" onChange={(e) => { const [hand, dir] = e.target.value.split('|') as [SwingHand, SwingDir]; save((s) => setUnitSwing(s, u, hand, dir)); }}>
          {opts.map((o) => (
            <option key={o.v} value={o.v}>
              {o.s}
            </option>
          ))}
        </select>
      )}
      {onGo && (
        <button type="button" className={btnGhostSm} onClick={onGo} data-testid="unit-go">
          <MapPin /> Lihat di denah
        </button>
      )}
    </li>
  );
}
