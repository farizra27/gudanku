'use client';

/**
 * Revisi DWG 10 Des malam (Grup 6): Settings › Master Data › Master Finishing.
 * Ganti simbol bawaan furnitur & sanitasi/pemipaan (kran, wastafel, dll.) dengan file impor, atau tambah aset bebas.
 * Format: DXF, SVG, PNG/JPG. DWG perlu disimpan ulang sebagai DXF.
 */
import React, { useRef, useState } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { assetPrims, deleteAsset, importAssetFile, updateAsset, useFinishAssets } from '@/lib/rab/rabAssets';
import { CONCRETE_KINDS, FURNITURE_KINDS, FURNITURE_LABEL, FURNITURE_SIZE, furniturePrims1 } from '@/lib/rab/rabFurniture';
import { POINT_KINDS, POINT_LABEL } from '@/lib/rab/rabPlumbing';
import type { MasterFinishingAsset } from '@/types/rab';
import type { Prim } from '@/lib/rab/rabPlan';

const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums focus:border-primary focus:outline-none';
const ACCEPT = '.dxf,.svg,.png,.jpg,.jpeg,.webp,.dwg';

/** Pratinjau kecil primitif gambar. */
export function PrimPreview({ prims, image, size = 72 }: { prims: Prim[]; image?: string; size?: number }) {
  if (image) return <img src={image} alt="" className="h-[72px] w-[72px] rounded border border-slate-200 object-contain" style={{ width: size, height: size }} />;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of prims) {
    if (p.k === 'L') xs.push(p.x1, p.x2), ys.push(p.y1, p.y2);
    else if (p.k === 'A') xs.push(p.cx - p.r, p.cx + p.r), ys.push(p.cy - p.r, p.cy + p.r);
  }
  if (!xs.length) return <div className="grid place-items-center rounded border border-dashed border-slate-300 text-[0.625rem] text-slate-400" style={{ width: size, height: size }}>kotak</div>;
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(0.01, Math.max(...xs) - x0);
  const h = Math.max(0.01, Math.max(...ys) - y0);
  const pad = Math.max(w, h) * 0.08;
  const sw = Math.max(w, h) / 70;
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + pad * 2} ${h + pad * 2}`} width={size} height={size} className="rounded border border-slate-200 bg-white">
      {prims.map((p, i) =>
        p.k === 'L' ? (
          <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="#334155" strokeWidth={sw} />
        ) : p.k === 'A' ? (
          <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke="#334155" strokeWidth={sw} />
        ) : null
      )}
    </svg>
  );
}

const assetPreview = (a: MasterFinishingAsset) => <PrimPreview prims={assetPrims(a, 0, 0, a.w_m, a.l_m)} image={a.image} />;

function SizeInputs({ a }: { a: MasterFinishingAsset }) {
  const [w, setW] = useState(String(Math.round(a.w_m * 100)));
  const [l, setL] = useState(String(Math.round(a.l_m * 100)));
  React.useEffect(() => {
    setW(String(Math.round(a.w_m * 100)));
    setL(String(Math.round(a.l_m * 100)));
  }, [a.w_m, a.l_m]);
  const commit = (k: 'w_m' | 'l_m', v: string) => {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n) && n > 0) void updateAsset(a.asset_id, { [k]: n / 100 });
  };
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <label className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
        P (cm)
        <input className={inp} inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} onBlur={() => commit('w_m', w)} aria-label={`P ${a.name}`} />
      </label>
      <label className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
        L (cm)
        <input className={inp} inputMode="decimal" value={l} onChange={(e) => setL(e.target.value)} onBlur={() => commit('l_m', l)} aria-label={`L ${a.name}`} />
      </label>
    </div>
  );
}

function ImportButton({ label, target, w, l, onMsg }: { label: string; target?: string; w?: number; l?: number; onMsg: (m: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const a = await importAssetFile(f, { target, w_m: w, l_m: l });
            onMsg(`"${a.name}" diimpor (${a.format}).`);
          } catch (err) {
            onMsg(err instanceof Error ? err.message : 'Gagal mengimpor file.');
          }
        }}
      />
      <button type="button" className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={() => ref.current?.click()}>
        <Upload /> {label}
      </button>
    </>
  );
}

export function MasterFinishingPanel() {
  const { rows } = useFinishAssets();
  const [msg, setMsg] = useState('');
  const byTarget = new Map(rows.filter((r) => r.target).map((r) => [r.target!, r]));
  const free = rows.filter((r) => !r.target);
  const builtins: { target: string; label: string; group: string; prims: Prim[]; w: number; l: number }[] = [
    ...FURNITURE_KINDS.map((k) => ({ target: k, label: FURNITURE_LABEL[k], group: CONCRETE_KINDS.includes(k) ? 'Beton non-Struktur' : 'Furniture', prims: furniturePrims1({ id: 'p', kind: k, floor: 1, x: 0, y: 0 }).filter((p) => p.k !== 'T'), w: FURNITURE_SIZE[k][0], l: FURNITURE_SIZE[k][1] })),
    ...POINT_KINDS.map((k) => ({ target: k, label: POINT_LABEL[k], group: 'Sanitasi & Pemipaan', prims: [] as Prim[], w: 0.4, l: 0.4 })),
  ];
  const groups = [...new Set(builtins.map((b) => b.group))];
  return (
    <section className="flex flex-col gap-4" data-testid="master-finishing">
      <div>
        <h3 className="text-base font-bold text-slate-900">Master Finishing</h3>
        <p className="text-xs text-slate-500">
          Simbol gambar furnitur, sanitasi dan pemipaan di Editor DWG. Ganti dengan file DXF, SVG, PNG atau JPG; gambar di denah, PDF dan DXF ikut berubah (PNG/JPG tampil di kanvas, di PDF/DXF jadi bingkai). File DWG: simpan ulang sebagai DXF dulu. Gambar dari situs DWG/DXF online bisa diunduh lalu diimpor di sini.
        </p>
      </div>
      {msg && (
        <div className="rounded-control border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800" role="status">
          {msg}
        </div>
      )}
      {groups.map((g) => (
        <div key={g} className="flex flex-col gap-2">
          <h4 className="text-sm font-bold text-slate-800">{g}</h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {builtins
              .filter((b) => b.group === g)
              .map((b) => {
                const a = byTarget.get(b.target);
                return (
                  <div key={b.target} className="flex gap-3 rounded-card border border-slate-200 bg-white p-3" data-testid="finish-asset-row">
                    {a ? assetPreview(a) : <PrimPreview prims={b.prims} />}
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="text-sm font-bold text-slate-900">{b.label}</span>
                      <span className="text-[0.6875rem] text-slate-500">{a ? `Diganti: ${a.name} (${a.format})` : 'Simbol bawaan'}</span>
                      {a && <SizeInputs a={a} />}
                      <div className="flex flex-wrap gap-1.5">
                        <ImportButton label={a ? 'Ganti lagi' : 'Ganti (impor)'} target={b.target} w={b.w} onMsg={setMsg} />
                        {a && (
                          <button type="button" className="inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={() => void deleteAsset(a.asset_id)}>
                            <RotateCcw /> Kembalikan bawaan
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-800">Aset bebas</h4>
          <ImportButton label="Impor aset baru" onMsg={setMsg} />
        </div>
        <p className="text-xs text-slate-500">Aset bebas bisa ditaruh di denah lewat tab Finishing › Furnitur (pilih "Aset: …").</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {free.map((a) => (
            <div key={a.asset_id} className="flex gap-3 rounded-card border border-slate-200 bg-white p-3">
              {assetPreview(a)}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <input className={inp} defaultValue={a.name} onBlur={(e) => e.target.value.trim() && e.target.value !== a.name && void updateAsset(a.asset_id, { name: e.target.value.trim() })} aria-label="Nama aset" />
                <SizeInputs a={a} />
                <button type="button" className="inline-flex min-h-[32px] items-center gap-1 self-start rounded-full px-2 text-xs font-semibold text-red-700 hover:bg-red-50 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={() => void deleteAsset(a.asset_id)}>
                  <Trash2 /> Hapus
                </button>
              </div>
            </div>
          ))}
          {!free.length && <span className="text-xs text-slate-400">Belum ada aset bebas.</span>}
        </div>
      </div>
    </section>
  );
}
