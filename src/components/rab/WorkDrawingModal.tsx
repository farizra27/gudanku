'use client';

/** Batch 20: jendela "Gambar Kerja" — pilih lembar, isi kop, skala, letak potongan, lalu unduh satu PDF berkop. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, X } from 'lucide-react';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import type { RabRapBreakdown, RabSiteModel, RabWorkSheet } from '@/types/rab';
import type { AcRow } from '@/lib/rab/rabElecCalc';
import { btnGhostSm, btnPrimary, DraftNumber } from './RabUi';
import { GROUP_LABEL, GROUPS, SHEET_KINDS, SHEETS, type SheetGroup, type SheetKind } from './workSheetKinds';

const SOIL_DEFAULT = 150;
const SDS_DEFAULT = 0.75;
/** Sama dengan SITE_DEFAULT di rabSiteSun.ts (dimuat hanya saat membuat PDF). */
const LAND_DEFAULT = { lat: -5.1, rain: 120, rain_month: 250 };
const SCALE_OPT = [25, 50, 75, 100, 125, 150, 200];
const KOP: { k: 'company' | 'owner' | 'location' | 'drawn' | 'checked' | 'rev' | 'sign_ars' | 'sign_str' | 'sign_mep'; label: string; hint: string }[] = [
  { k: 'company', label: 'Nama perusahaan', hint: 'Judul kop, boleh kosong' },
  { k: 'owner', label: 'Pemilik', hint: 'Nama pemilik proyek' },
  { k: 'location', label: 'Lokasi', hint: 'Alamat proyek' },
  { k: 'drawn', label: 'Digambar', hint: 'Nama juru gambar' },
  { k: 'checked', label: 'Diperiksa', hint: 'Nama pemeriksa' },
];
const SIGN: typeof KOP = [
  { k: 'sign_ars', label: 'Arsitek', hint: 'Penanggung jawab arsitektur' },
  { k: 'sign_str', label: 'Ahli struktur', hint: 'Penanggung jawab struktur' },
  { k: 'sign_mep', label: 'Ahli MEP', hint: 'Penanggung jawab listrik & air' },
  { k: 'rev', label: 'Revisi', hint: '0' },
];
const STATUS: NonNullable<RabWorkSheet['status']>[] = ['DRAF', 'UNTUK DIPERIKSA', 'UNTUK DIBANGUN', 'TERBANGUN'];
const field = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 focus:border-primary focus:outline-none';
const lbl = 'flex flex-col gap-1 text-xs font-semibold text-slate-600';
const chip = (on: boolean) =>
  `inline-flex min-h-[32px] items-center rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;

export function WorkDrawingModal({ site, title, projectName, onSite, onClose }: { site: RabSiteModel; title: string; projectName?: string; onSite?: (s: RabSiteModel) => void; onClose: () => void }) {
  const [name, setName] = useState(projectName || title);
  const [ws, setWs] = useState<RabWorkSheet>(site.work_sheet || {});
  const [kinds, setKinds] = useState<SheetKind[]>(() => { const l = SHEET_KINDS.filter((k) => !site.work_sheet?.off?.includes(k)); return l.length ? l : [...SHEET_KINDS]; });
  const [open2, setOpen2] = useState<SheetGroup | null>('ARS');
  const [more, setMore] = useState(false);
  const [mono, setMono] = useState(false);
  const [shade, setShade] = useState(true);
  const [furn, setFurn] = useState(true);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [auto, setAuto] = useState<{ x: number; y: number } | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  // Letak potongan otomatis ditampilkan sebagai nilai awal.
  useEffect(() => {
    let live = true;
    void import('./workDrawing').then((m) => live && setAuto(m.autoCuts(site)));
    return () => {
      live = false;
    };
  }, [site]);
  // Isian AC per ruangan: dihitung ulang tiap isian berubah.
  const [landOpen, setLandOpen] = useState(false);
  const [acOpen, setAcOpen] = useState(false);
  const [ac, setAc] = useState<{ rows: AcRow[]; pks: string[]; people: number } | null>(null);
  useEffect(() => {
    if (!acOpen) return;
    let live = true;
    void Promise.all([import('@/lib/rab/rabElecCalc'), import('@/lib/rab/rabWaterCalc')]).then(([e, w]) => live && setAc({ rows: e.acRows(site, ws), pks: e.AC_SIZES.map((x) => x.pk), people: w.peopleOf(site, ws) }));
    return () => {
      live = false;
    };
  }, [acOpen, site, ws]);
  const setRoomAc = (id: string, p: { people?: number; pk?: string }) => {
    const next = Object.fromEntries(Object.entries({ ...ws.ac?.[id], ...p }).filter(([, v]) => v !== undefined));
    const all = { ...ws.ac, [id]: next };
    if (!Object.keys(next).length) delete all[id];
    set({ ac: Object.keys(all).length ? all : undefined });
  };
  const set = (p: Partial<RabWorkSheet>) => {
    setDone('');
    setWs((w) => ({ ...w, ...p }));
  };
  const clean = useMemo(() => {
    const off = SHEET_KINDS.filter((k) => !kinds.includes(k));
    return Object.fromEntries(Object.entries({ ...ws, off: off.length ? off : undefined }).filter(([, v]) => v !== undefined && v !== '')) as RabWorkSheet;
  }, [ws, kinds]);
  const toggle = (list: SheetKind[], on: boolean) => {
    setDone('');
    setKinds((l) => (on ? [...new Set([...l, ...list])] : l.filter((k) => !list.includes(k))));
  };

  const run = async () => {
    setErr('');
    setDone('');
    setBusy('Menyiapkan');
    try {
      const { workDrawingPdf } = await import('./workDrawing');
      const r = await workDrawingPdf(site, name.trim() || title, { kinds: SHEET_KINDS.filter((k) => kinds.includes(k)), ws: clean, mono, shade, furn }, (s) => open.current && setBusy(s));
      if (!open.current) return;
      downloadBlob(new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), `Gambar Kerja ${name.trim() || title}.pdf`.replace(/[\\/:*?"<>|]/g, '-'));
      setDone(`${r.sheets.length} lembar ${ws.paper ?? 'A3'} terunduh.`);
      // Isian kop diingat di RAB ini.
      if (onSite && JSON.stringify(clean) !== JSON.stringify(site.work_sheet || {})) onSite({ ...site, work_sheet: Object.keys(clean).length ? clean : undefined });
    } catch (e) {
      console.error('[Gambar kerja] gagal', e);
      if (open.current) setErr(e instanceof Error ? e.message : 'Gagal membuat gambar kerja.');
    } finally {
      if (open.current) setBusy('');
    }
  };

  const excel = async () => {
    setErr('');
    setDone('');
    setBusy('Menyiapkan');
    try {
      const [{ buyXlsx }, { db }] = await Promise.all([import('@/lib/rab/rabBuyList'), import('@/lib/dexieDb')]);
      const blob = buyXlsx(site, name.trim() || title, (await db.rab_rap_breakdowns.toArray()) as RabRapBreakdown[]);
      if (!open.current) return;
      downloadBlob(blob, `Daftar Belanja ${name.trim() || title}.xlsx`.replace(/[\\/:*?"<>|]/g, '-'));
      setDone('Excel daftar belanja terunduh.');
    } catch (e) {
      console.error('[Daftar belanja] gagal', e);
      if (open.current) setErr(e instanceof Error ? e.message : 'Gagal membuat Excel daftar belanja.');
    } finally {
      if (open.current) setBusy('');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Gambar Kerja" data-testid="workdraw-modal">
      <div className="flex w-full max-w-xl flex-col gap-3 rounded-sheet bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Gambar Kerja · PDF berkop &amp; berskala</h3>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {GROUPS.map((g) => {
            const list = SHEETS.filter((x) => x.g === g);
            const n = list.filter((x) => kinds.includes(x.k)).length;
            const on = open2 === g;
            return (
              <section key={g} className="rounded-card border border-slate-200">
                <div className="flex min-h-[44px] items-center gap-2.5 px-3">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={n === list.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < list.length; }} disabled={!!busy} onChange={() => toggle(list.map((x) => x.k), n < list.length)} aria-label={`Semua lembar ${GROUP_LABEL[g]}`} data-testid={`workdraw-all-${g}`} />
                  <button type="button" className="flex min-h-[44px] flex-1 items-center justify-between gap-2 text-left" aria-expanded={on} onClick={() => setOpen2(on ? null : g)} data-testid={`workdraw-group-${g}`}>
                    <b className="text-sm text-slate-900">{GROUP_LABEL[g]}</b>
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      {n} dari {list.length}
                      <ChevronDown className={`h-4 w-4 transition-transform ${on ? 'rotate-180' : ''}`} />
                    </span>
                  </button>
                </div>
                {on && (
                  <div className="grid grid-cols-1 gap-1.5 border-t border-slate-100 p-2 sm:grid-cols-2">
                    {list.map((x) => (
                      <label key={x.k} className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-card border px-3 py-2 ${kinds.includes(x.k) ? 'border-primary bg-primary/10' : 'border-slate-200'}`}>
                        <input type="checkbox" className="h-4 w-4 accent-primary" checked={kinds.includes(x.k)} disabled={!!busy} onChange={() => toggle([x.k], !kinds.includes(x.k))} data-testid={`workdraw-${x.k}`} />
                        <span className="flex flex-col">
                          <b className="text-sm text-slate-900">{x.label}</b>
                          <span className="text-xs text-slate-500">{x.note}</span>
                        </span>
                      </label>
                    ))}
                    {g === 'BLJ' && (
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <button type="button" className={`${btnGhostSm} self-start`} onClick={() => void excel()} disabled={!!busy} data-testid="workdraw-excel">
                          <Download /> Unduh Excel daftar belanja
                        </button>
                        <span className="text-xs text-slate-500">Nomor barang sama dengan denah letak. Harga diambil dari rincian modal di RAB Anda, sisanya dikosongkan untuk diisi.</span>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
          <p className="text-xs text-slate-500">Lembar hanya dibuat bila isinya ada di denah, misalnya tanpa tangga berarti tanpa lembar tangga.</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className={`${lbl} col-span-2`}>
            Nama proyek
            <input className={field} value={name} onChange={(e) => { setDone(''); setName(e.target.value); }} data-testid="workdraw-name" />
          </label>
          {KOP.map((x) => (
            <label key={x.k} className={`${lbl} ${x.k === 'company' ? 'col-span-2' : ''}`}>
              {x.label}
              <input className={field} value={ws[x.k] || ''} placeholder={x.hint} onChange={(e) => set({ [x.k]: e.target.value })} data-testid={`workdraw-${x.k}`} />
            </label>
          ))}
          <label className={lbl}>
            Kertas
            <select className={field} value={ws.paper ?? 'A3'} onChange={(e) => set({ paper: e.target.value as 'A3' | 'A4' })} data-testid="workdraw-paper">
              <option value="A3">A3 mendatar</option>
              <option value="A4">A4 mendatar</option>
            </select>
          </label>
          <label className={lbl}>
            Skala
            <select className={field} value={ws.scale ?? ''} onChange={(e) => set({ scale: Number(e.target.value) || undefined })} data-testid="workdraw-scale">
              <option value="">Otomatis (terbesar yang muat)</option>
              {SCALE_OPT.map((v) => (
                <option key={v} value={v}>
                  1 : {v}
                </option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Status gambar
            <select className={field} value={ws.status ?? 'DRAF'} onChange={(e) => set({ status: e.target.value === 'DRAF' ? undefined : (e.target.value as RabWorkSheet['status']) })} data-testid="workdraw-status">
              {STATUS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={`${btnGhostSm} self-end`} aria-expanded={more} onClick={() => setMore(!more)} data-testid="workdraw-more">
            Tanda tangan &amp; revisi
            <ChevronDown className={more ? 'rotate-180' : ''} />
          </button>
          {more &&
            SIGN.map((x) => (
              <label key={x.k} className={lbl}>
                {x.label}
                <input className={field} value={ws[x.k] || ''} placeholder={x.hint} onChange={(e) => set({ [x.k]: e.target.value })} data-testid={`workdraw-${x.k}`} />
              </label>
            ))}
          {kinds.includes('S_HITUNG') && (
            <>
              <label className={lbl}>
                Daya dukung tanah (kN/m²)
                <DraftNumber className={field} value={ws.soil ?? SOIL_DEFAULT} decimals={0} onCommit={(v) => set({ soil: v > 0 && v !== SOIL_DEFAULT ? v : undefined })} data-testid="workdraw-soil" />
              </label>
              <label className={lbl}>
                Gempa SDS (g)
                <DraftNumber className={field} value={ws.sds ?? SDS_DEFAULT} decimals={2} onCommit={(v) => set({ sds: v > 0 && Math.abs(v - SDS_DEFAULT) > 0.004 ? v : undefined })} data-testid="workdraw-sds" />
              </label>
              <p className="col-span-2 text-xs text-slate-500">Dua angka ini masih perkiraan. Ganti dengan hasil uji tanah dan peta gempa lokasi Anda.</p>
            </>
          )}
          {kinds.some((k) => k.startsWith('T_')) && (
            <div className="col-span-2 rounded-card border border-slate-200">
              <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left" aria-expanded={landOpen} onClick={() => setLandOpen(!landOpen)} data-testid="workdraw-land">
                <b className="text-sm text-slate-900">Lintang, hujan &amp; batas KDB</b>
                <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${landOpen ? 'rotate-180' : ''}`} />
              </button>
              {landOpen && (
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 p-3">
                  <label className={lbl}>
                    Lintang (° selatan)
                    <DraftNumber className={field} value={-(ws.lat ?? LAND_DEFAULT.lat)} decimals={2} onCommit={(v) => set({ lat: Math.abs(v + LAND_DEFAULT.lat) < 0.005 || Math.abs(v) > 60 ? undefined : -v })} data-testid="workdraw-lat" />
                  </label>
                  <label className={lbl}>
                    Hujan lebat sehari (mm)
                    <DraftNumber className={field} value={ws.rain ?? LAND_DEFAULT.rain} decimals={0} onCommit={(v) => set({ rain: v > 0 ? v : undefined })} data-testid="workdraw-rain" />
                  </label>
                  <label className={lbl}>
                    Hujan sebulan (mm)
                    <DraftNumber className={field} value={ws.rain_month ?? LAND_DEFAULT.rain_month} decimals={0} onCommit={(v) => set({ rain_month: v > 0 ? v : undefined })} data-testid="workdraw-rain-month" />
                  </label>
                  {([['kdb', 'Batas KDB (%)', 0], ['klb', 'Batas KLB', 2], ['kdh', 'Batas KDH (%)', 0]] as const).map(([k, s, d]) => (
                    <label key={k} className={lbl}>
                      {s}
                      <DraftNumber className={field} value={ws[k] ?? 0} decimals={d} onCommit={(v) => set({ [k]: v > 0 ? v : undefined })} data-testid={`workdraw-${k}`} />
                    </label>
                  ))}
                  <p className="col-span-2 text-xs text-slate-500">Lintang bawaan sama dengan mode 3D, dan angka hujannya masih perkiraan. Batas 0 berarti belum diisi. Arah utara mengikuti kompas denah.</p>
                </div>
              )}
            </div>
          )}
          {(kinds.includes('M_DAYA') || kinds.includes('M_PANEL') || kinds.includes('M_AIR')) && (
            <div className="col-span-2 rounded-card border border-slate-200">
              <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left" aria-expanded={acOpen} onClick={() => setAcOpen(!acOpen)} data-testid="workdraw-ac">
                <b className="text-sm text-slate-900">Penghuni &amp; AC tiap ruang</b>
                <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${acOpen ? 'rotate-180' : ''}`} />
              </button>
              {acOpen && ac && (
                <div className="flex flex-col gap-2 border-t border-slate-100 p-3">
                  <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-600">
                    Jumlah penghuni rumah
                    <DraftNumber className={`${field} !w-20`} value={ac.people} decimals={0} onCommit={(v) => set({ people: v > 0 ? v : undefined })} data-testid="workdraw-people" />
                  </label>
                  {ac.rows.length > 0 && (
                    <div className="grid grid-cols-[minmax(0,1fr)_4rem_7.5rem] items-center gap-x-2 gap-y-1.5 text-xs">
                      <span className="font-semibold text-slate-500">Ruang</span>
                      <span className="font-semibold text-slate-500">Orang</span>
                      <span className="font-semibold text-slate-500">AC</span>
                      {ac.rows.map((r) => (
                        <React.Fragment key={r.room.id}>
                          <span className="flex min-w-0 flex-col">
                            <b className="truncate text-sm text-slate-900">{r.room.name}</b>
                            <span className="truncate text-slate-500">{r.btu.toLocaleString('id-ID')} BTU/jam{r.sockets ? '' : ', belum ada stopkontak AC'}</span>
                          </span>
                          <DraftNumber className={field} value={r.people} decimals={0} onCommit={(v) => setRoomAc(r.room.id, { people: v > 0 && v !== 2 ? v : undefined })} aria-label={`Jumlah orang ${r.room.name}`} />
                          <select className={field} value={r.own ? r.pick.size.pk : ''} onChange={(e) => setRoomAc(r.room.id, { pk: e.target.value || undefined })} aria-label={`PK AC ${r.room.name}`} data-testid={`workdraw-pk-${r.room.id}`}>
                            <option value="">{r.own ? 'Ikut saran' : `Saran ${r.pick.n > 1 ? `${r.pick.n} × ` : ''}${r.pick.size.pk} PK`}</option>
                            {ac.pks.map((p) => (
                              <option key={p} value={p}>
                                {p} PK
                              </option>
                            ))}
                          </select>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-500">Daya AC hanya dihitung untuk ruang yang sudah punya stopkontak AC.</p>
                </div>
              )}
            </div>
          )}
          {kinds.includes('POTONGAN') && auto && (
            <>
              <label className={lbl}>
                Garis potong A–A, X di denah (m)
                <DraftNumber className={field} value={ws.cut_x ?? auto.x} decimals={2} onCommit={(v) => set({ cut_x: Math.abs(v - auto.x) < 0.005 ? undefined : v })} data-testid="workdraw-cut-x" />
              </label>
              <label className={lbl}>
                Garis potong B–B, Y di denah (m)
                <DraftNumber className={field} value={ws.cut_y ?? auto.y} decimals={2} onCommit={(v) => set({ cut_y: Math.abs(v - auto.y) < 0.005 ? undefined : v })} data-testid="workdraw-cut-y" />
              </label>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(shade)} aria-pressed={shade} onClick={() => setShade(!shade)}>
            Arsir warna
          </button>
          <button type="button" className={chip(furn)} aria-pressed={furn} onClick={() => setFurn(!furn)}>
            Perabot
          </button>
          <button type="button" className={chip(mono)} aria-pressed={mono} onClick={() => setMono(!mono)} data-testid="workdraw-mono">
            Hitam-putih
          </button>
        </div>
        <p className="text-xs text-slate-500">Cetak dengan ukuran asli (100%, tanpa &quot;sesuaikan halaman&quot;) supaya skalanya tepat. Kalau skala pilihan tidak muat, dipakai skala berikutnya yang muat.</p>
        {err && (
          <p className="text-xs font-semibold text-red-600" role="alert">
            {err}
          </p>
        )}
        {done && (
          <p className="text-xs font-semibold text-emerald-700" role="status" data-testid="workdraw-done">
            {done}
          </p>
        )}
        <button type="button" className={btnPrimary} onClick={() => void run()} disabled={!!busy || !kinds.length} data-testid="workdraw-run">
          <Download /> {busy ? `${busy}…` : 'Unduh gambar kerja'}
        </button>
      </div>
    </div>
  );
}
