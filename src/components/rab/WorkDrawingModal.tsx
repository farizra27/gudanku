'use client';

/** Batch 20: jendela "Gambar Kerja" — pilih lembar, isi kop, skala, letak potongan, lalu unduh satu PDF berkop. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import type { RabSiteModel, RabWorkSheet } from '@/types/rab';
import { btnGhostSm, btnPrimary, DraftNumber } from './RabUi';

type Kind = 'DENAH' | 'TAMPAK' | 'POTONGAN' | 'LISTRIK' | 'KUSEN' | 'TABEL';
const KINDS: { k: Kind; label: string; note: string }[] = [
  { k: 'DENAH', label: 'Denah', note: 'tiap lantai, dengan ukuran' },
  { k: 'TAMPAK', label: 'Tampak', note: 'depan, belakang, kanan, kiri' },
  { k: 'POTONGAN', label: 'Potongan', note: 'A–A memanjang, B–B melintang' },
  { k: 'LISTRIK', label: 'Denah listrik', note: 'titik, kabel, dan keterangan' },
  { k: 'KUSEN', label: 'Detail kusen', note: 'pintu, jendela, pagar' },
  { k: 'TABEL', label: 'Tabel pintu & jendela', note: 'ukuran, jumlah, bahan, letak' },
];
const SCALE_OPT = [25, 50, 75, 100, 125, 150, 200];
const KOP: { k: 'company' | 'owner' | 'location' | 'drawn' | 'checked'; label: string; hint: string }[] = [
  { k: 'company', label: 'Nama perusahaan', hint: 'Judul kop, boleh kosong' },
  { k: 'owner', label: 'Pemilik', hint: 'Nama pemilik proyek' },
  { k: 'location', label: 'Lokasi', hint: 'Alamat proyek' },
  { k: 'drawn', label: 'Digambar', hint: 'Nama juru gambar' },
  { k: 'checked', label: 'Diperiksa', hint: 'Nama pemeriksa' },
];
const field = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 focus:border-primary focus:outline-none';
const lbl = 'flex flex-col gap-1 text-xs font-semibold text-slate-600';
const chip = (on: boolean) =>
  `inline-flex min-h-[32px] items-center rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;

export function WorkDrawingModal({ site, title, projectName, onSite, onClose }: { site: RabSiteModel; title: string; projectName?: string; onSite?: (s: RabSiteModel) => void; onClose: () => void }) {
  const [name, setName] = useState(projectName || title);
  const [ws, setWs] = useState<RabWorkSheet>(site.work_sheet || {});
  const [kinds, setKinds] = useState<Kind[]>(KINDS.map((x) => x.k));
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
  const set = (p: Partial<RabWorkSheet>) => {
    setDone('');
    setWs((w) => ({ ...w, ...p }));
  };
  const clean = useMemo(() => Object.fromEntries(Object.entries(ws).filter(([, v]) => v !== undefined && v !== '')) as RabWorkSheet, [ws]);

  const run = async () => {
    setErr('');
    setDone('');
    setBusy('Menyiapkan');
    try {
      const { workDrawingPdf } = await import('./workDrawing');
      const r = await workDrawingPdf(site, name.trim() || title, { kinds: KINDS.map((x) => x.k).filter((k) => kinds.includes(k)), ws: clean, mono, shade, furn }, (s) => open.current && setBusy(s));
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

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Gambar Kerja" data-testid="workdraw-modal">
      <div className="flex w-full max-w-xl flex-col gap-3 rounded-sheet bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Gambar Kerja · PDF berkop &amp; berskala</h3>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {KINDS.map((x) => (
            <label key={x.k} className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-card border px-3 py-2 ${kinds.includes(x.k) ? 'border-primary bg-primary/10' : 'border-slate-200'}`}>
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={kinds.includes(x.k)} disabled={!!busy} onChange={() => { setDone(''); setKinds((l) => (l.includes(x.k) ? l.filter((k) => k !== x.k) : [...l, x.k])); }} data-testid={`workdraw-${x.k}`} />
              <span className="flex flex-col">
                <b className="text-sm text-slate-900">{x.label}</b>
                <span className="text-xs text-slate-500">{x.note}</span>
              </span>
            </label>
          ))}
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
