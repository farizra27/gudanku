'use client';

/** 28 Des: Desainer Panel pagar, pintu, dan pintu garasi: bagi bidang, isian tiap bagian, dan rangka hollow. */
import React, { useState } from 'react';
import { ChevronDown, Copy, FlipHorizontal2, Maximize2, Minimize2, SplitSquareHorizontal, SplitSquareVertical, Spline, Trash2 } from 'lucide-react';
import type { LaserMotif, PanelFillKind, PanelMat, RabOpeningType, RabPane, RabPanelDesign, RabPanelFill } from '@/types/rab';
import { canSize, FILL_LABEL, FILL_MATS, fillOf, FRAME_SIZES, hasDir, hasGap, hasWidth, HOLLOW, hollowKg, hollowMm, hollowOf, isPanel, LASER_MM, mirrorDesign, newPanel, PANEL_MAT, PANEL_MAX, PANEL_MIN, panelLayout, PRESET_GROUP, type PresetGroup, presetsOf, removePanel, sectionBox, setFill, setPanelSize, splitPanel } from '@/lib/rab/rabPanel';
import { ColorField } from './RoomPaintSection';
import { PanelFace } from './PanelFace';
import { GrooveDots, GrooveEditor, GrooveTools, type DotSel } from './GrooveEditor';
import { DraftNumber } from './RabUi';
import { BOX, type Dot, FrameTools } from './FrameDots';
import { newGroove } from '@/lib/rab/rabGroove';
import { LASER_LABEL } from '@/lib/rab/rabLaser';
import { outlineOk } from '@/lib/rab/rabPanelShape';
import { leafSpans } from '@/lib/rab/rabLeaves';

const sel = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const btn = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0';
const num = `${sel} text-right tabular-nums`;
const cm = (m: number) => Math.round(m * 1000) / 10;

export function PanelDesigner({ t, put, readOnly }: { t: RabOpeningType; put: (p: Partial<RabOpeningType>) => void; readOnly: boolean }) {
  const on = isPanel(t);
  const toggle = (v: boolean) => {
    if (v === on) return;
    const old = t.panel;
    if (v) {
      const { off: _, ...keep } = old ?? newPanel(t);
      void _;
      put({ panel: keep });
    } else if (old) put({ panel: { ...old, off: true } });
  };
  return (
    <div className="flex flex-col gap-2" data-testid="panel-designer">
      <div className="grid grid-cols-2 gap-1 rounded-control border border-slate-200 bg-slate-100 p-1" role="group" aria-label="Tampilan daun">
        {[
          { v: false, l: 'Standar' },
          { v: true, l: 'Desain panel' },
        ].map((o) => (
          <button key={o.l} type="button" disabled={readOnly} aria-pressed={on === o.v} onClick={() => toggle(o.v)} className={`min-h-9 rounded-[6px] px-2 text-xs font-semibold ${on === o.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`} data-testid={o.v ? 'panel-on' : 'panel-off'}>
            {o.l}
          </button>
        ))}
      </div>
      {on && <Editor t={t} panel={t.panel} put={(panel, kusen) => put({ panel, ...(kusen && t.mat !== 'ALUMINIUM' ? { color: kusen } : {}) })} readOnly={readOnly} />}
    </div>
  );
}

function Editor({ t, panel, put, readOnly }: { t: RabOpeningType; panel: RabPanelDesign; put: (p: RabPanelDesign, kusen?: string) => void; readOnly: boolean }) {
  const [key, setKey] = useState('');
  // Daftar contoh terbuka hanya selama desainnya masih desain awal.
  const [fresh] = useState(() => JSON.stringify(panel) === JSON.stringify(newPanel(t)));
  const [big, setBig] = useState(false);
  /** Sedang menyunting garis luar rangka (dots), dan dot terpilihnya. */
  const [shaping, setShaping] = useState(false);
  const [corner, setCorner] = useState(0);
  const [bad, setBad] = useState(false);
  const [dot, setDot] = useState<DotSel>({ l: 0, p: 0 });
  const dims = { width: Number(t.width) || 1, height: Number(t.height) || 1 };
  const { rects } = panelLayout(panel.root, dims);
  const q = rects.find((x) => x.path.join('.') === key) ?? rects[0];
  const path = q.path;
  const [w, h] = [q.x1 - q.x0, q.z1 - q.z0];
  const f = fillOf(q.p.f);
  const root = (r: RabPane) => put({ ...panel, root: r });
  const fill = (p: Partial<RabPanelFill>) => root(setFill(panel.root, path, { ...(q.p.f ?? { k: 'BILAH' }), ...p }));
  const kind = (k: PanelFillKind) => {
    // Bahan & warna dipertahankan bila masih cocok; ukuran kembali ke bawaan jenisnya.
    const same = !!f.mat && FILL_MATS[k].includes(f.mat);
    root(setFill(panel.root, path, { k, ...(same ? { mat: f.mat, color: f.color } : {}), ...(hasDir(k) ? { dir: f.dir } : {}) }));
  };
  const split = (d: 'X' | 'Z') => {
    const r = splitPanel(panel.root, dims, path, d);
    root(r.root);
    setKey(r.path.join('.'));
  };
  const full = readOnly || rects.length >= PANEL_MAX;
  const fr = panel.frame;
  const box = sectionBox(panel, q, dims.width, dims.height);
  const groove = q.p.f?.groove;
  const free = f.k === 'PLAT' && groove?.mode === 'BEBAS';
  const woody = fr.mat === 'KAYU';
  const size = `${fr.w}x${fr.d}`;
  const shape = shaping && !readOnly;
  const pts: readonly Dot[] = fr.pts ?? BOX;
  const reshape = (p: readonly Dot[] | undefined) => {
    const ok = !p || outlineOk(p, dims.width, dims.height, fr.flush ? 0.01 : fr.w, leafSpans(t));
    setBad(!ok);
    if (ok) put({ ...panel, frame: { ...fr, pts: p?.map((q) => ({ x: q.x, z: q.z })) } });
  };
  const hollow = hollowOf(fr.w, fr.d);
  /** Ganti ukuran hollow; tebalnya ikut ke tebal terdekat yang dijual. */
  const setSize = (w0: number, d0: number) => {
    const mm = hollowMm(w0, d0).reduce((a, b) => (Math.abs(b - fr.mm) < Math.abs(a - fr.mm) ? b : a));
    put({ ...panel, frame: { ...fr, w: w0, d: d0, ...(woody ? {} : { mm }) } });
  };
  const groups = (Object.keys(PRESET_GROUP) as PresetGroup[]).map((g) => ({ g, list: presetsOf(t).filter((p) => p.g === g) })).filter((x) => x.list.length);
  return (
    <div className="flex flex-col gap-3 rounded-control border border-slate-200 bg-white p-2.5" data-testid="panel-editor">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-bold text-slate-900">Susunan panel ({rects.length} bagian)</span>
          <button type="button" className={btn} onClick={() => setBig(!big)} aria-pressed={big} data-testid="panel-big">
            {big ? <Minimize2 /> : <Maximize2 />} {big ? 'Perkecil' : 'Perbesar'}
          </button>
        </div>
        <PanelFace t={t} sel={path.join('.')} onPick={(p) => setKey(p.join('.'))} onRoot={readOnly || shape ? undefined : root} className={`mx-auto w-full ${big ? 'max-h-[72vh]' : 'max-h-72'}`}>
          {shape && <GrooveDots g={newGroove({ lines: [{ pts, closed: true }] })} box={{ x0: 0, x1: dims.width, z0: 0, z1: dims.height }} H={dims.height} W={dims.width} sel={{ l: 0, p: corner }} onSel={(s) => setCorner(s.p)} onChange={(g) => reshape(g.lines?.[0]?.pts)} />}
          {free && !readOnly && !shape && <GrooveDots g={groove!} box={box} H={dims.height} W={dims.width} sel={dot} onSel={setDot} onChange={(g) => fill({ groove: g })} />}
        </PanelFace>
        {!readOnly && (
          <button type="button" className={`${btn} ${shape ? '!border-slate-900 !bg-slate-900 !text-white' : ''}`} aria-pressed={shape} onClick={() => { setShaping(!shaping); setCorner(0); setBad(false); }} data-testid="frame-shape-btn">
            <Spline /> {shape ? 'Selesai atur bentuk rangka' : 'Atur bentuk rangka (dots)'}
          </button>
        )}
        {shape && <FrameTools pts={pts} W={dims.width} H={dims.height} at={corner} bad={bad} onAt={setCorner} onChange={reshape} />}
        <p className="text-xs text-slate-500">Dilihat dari luar. Klik satu bagian untuk mengaturnya{rects.length > 1 && !readOnly ? ', atau seret bulatan putih untuk menggeser pembaginya' : ''}.</p>
        {free && !readOnly && !shape && <GrooveTools g={groove!} box={box} dot={dot} onDot={setDot} onChange={(g) => fill({ groove: g })} />}
      </div>
      {!readOnly && (
        <details className="group rounded-control border border-slate-200" open={fresh || undefined} data-testid="panel-presets">
          <summary className="flex min-h-9 cursor-pointer items-center justify-between gap-2 px-2 text-xs font-semibold text-slate-800">
            Mulai dari contoh ({presetsOf(t).length})
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
          </summary>
          <p className="px-2 pb-1.5 text-xs text-slate-500">Contoh mengganti susunan yang sekarang.</p>
          {groups.map(({ g, list }) => (
          <div key={g} className="grid grid-cols-2 gap-1.5 p-2 pt-0">
            <span className="col-span-2 pt-1 text-xs font-bold text-slate-900">{PRESET_GROUP[g]}</span>
            {list.map((p) => (
              <button key={p.id} type="button" className={`${btn} flex-col !items-stretch`} onClick={() => { put(p.make(), p.kusen); setKey(''); setDot({ l: 0, p: 0 }); setShaping(false); }} data-testid={`panel-preset-${p.id}`}>
                <PanelFace t={{ ...t, panel: p.make() }} className="mx-auto !h-14 !w-full" />
                <span className="text-center font-medium leading-tight">{p.label}</span>
              </button>
            ))}
          </div>
          ))}
        </details>
      )}
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
        <div className="col-span-2 flex min-h-9 items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-900" data-testid="panel-title">
            Bagian {rects.indexOf(q) + 1} dari {rects.length}
          </span>
          {!readOnly && rects.length > 1 && (
            <button type="button" className={`${btn} !text-red-700 hover:bg-red-50`} title="Bagian di sebelahnya melebar mengisi tempatnya" onClick={() => { root(removePanel(panel.root, dims, path)); setKey(''); }} data-testid="panel-del">
              <Trash2 /> Hapus bagian
            </button>
          )}
        </div>
        <label className={lbl}>
          Lebar bagian (cm)
          <DraftNumber value={cm(w)} decimals={1} disabled={readOnly || !canSize(panel.root, path, 'X')} aria-label="Lebar bagian (cm)" data-testid="panel-w" onCommit={(v) => v > 0 && root(setPanelSize(panel.root, dims, path, 'X', v / 100))} className={num} />
        </label>
        <label className={lbl}>
          Tinggi bagian (cm)
          <DraftNumber value={cm(h)} decimals={1} disabled={readOnly || !canSize(panel.root, path, 'Z')} aria-label="Tinggi bagian (cm)" data-testid="panel-h" onCommit={(v) => v > 0 && root(setPanelSize(panel.root, dims, path, 'Z', v / 100))} className={num} />
        </label>
        {!readOnly && (
          <div className="col-span-2 grid grid-cols-2 gap-1.5">
            <button type="button" className={btn} disabled={full || w < 2 * PANEL_MIN} onClick={() => split('X')} data-testid="panel-split-X">
              <SplitSquareHorizontal /> Belah tegak
            </button>
            <button type="button" className={btn} disabled={full || h < 2 * PANEL_MIN} onClick={() => split('Z')} data-testid="panel-split-Z">
              <SplitSquareVertical /> Belah mendatar
            </button>
          </div>
        )}
        <label className={`${lbl} ${hasDir(f.k) ? '' : 'col-span-2'}`}>
          Isian
          <select className={sel} disabled={readOnly} value={f.k} data-testid="panel-kind" onChange={(e) => kind(e.target.value as PanelFillKind)}>
            {Object.entries(FILL_LABEL).map(([k, s]) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </select>
        </label>
        {hasDir(f.k) && (
          <label className={lbl}>
            Arah
            <select className={sel} disabled={readOnly} value={f.dir} data-testid="panel-dir" onChange={(e) => fill({ dir: e.target.value as 'H' | 'V' })}>
              <option value="H">Mendatar</option>
              <option value="V">Tegak</option>
            </select>
          </label>
        )}
        {hasWidth(f.k) && (
          <label className={`${lbl} ${hasGap(f.k) ? '' : 'col-span-2'}`}>
            {f.k === 'LASER' ? 'Ukuran motif (cm)' : f.k === 'PERFORASI' ? 'Ukuran lubang (cm)' : f.k === 'PAPAN' ? 'Lebar papan (cm)' : 'Lebar bilah (cm)'}
            <DraftNumber value={cm(f.w)} decimals={1} disabled={readOnly} aria-label="Lebar bilah, papan, atau lubang (cm)" data-testid="panel-bar" onCommit={(v) => v > 0 && fill({ w: Math.max(1, Math.min(50, v)) / 100 })} className={num} />
          </label>
        )}
        {hasGap(f.k) && (
          <label className={lbl}>
            {f.k === 'LASER' ? 'Sisa plat antar lubang (cm)' : f.k === 'PERFORASI' ? 'Jarak antar lubang (cm)' : 'Celah (cm)'}
            <DraftNumber value={cm(f.gap)} decimals={1} disabled={readOnly} aria-label="Celah (cm)" data-testid="panel-gap" onCommit={(v) => v >= 0 && fill({ gap: Math.min(50, v) / 100 })} className={num} />
          </label>
        )}
        {f.k === 'LASER' && (
          <>
            <label className={lbl}>
              Motif
              <select className={sel} disabled={readOnly} value={f.motif} data-testid="laser-motif" onChange={(e) => fill({ motif: e.target.value as LaserMotif })}>
                {Object.entries(LASER_LABEL).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Tebal plat
              <select className={sel} disabled={readOnly} value={f.mm} data-testid="laser-mm" onChange={(e) => fill({ mm: Number(e.target.value) })}>
                {[...new Set([...LASER_MM, f.mm!])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m.toLocaleString('id-ID')} mm
                  </option>
                ))}
              </select>
            </label>
            <p className="col-span-2 text-xs text-slate-500">Anjuran bengkel: plat 2 mm dengan rangka 4 × 6 cm tebal 1,6 mm. Untuk gerbang lebar, plat 3 mm dengan rangka 5 × 10 cm tebal 2 mm.</p>
          </>
        )}
        {f.mat && (
          <label className={`${lbl} col-span-2`}>
            Bahan
            <select className={sel} disabled={readOnly} value={f.mat} data-testid="panel-mat" onChange={(e) => fill({ mat: e.target.value as PanelMat, color: undefined })}>
              {FILL_MATS[f.k].map((m) => (
                <option key={m} value={m}>
                  {PANEL_MAT[m]}
                </option>
              ))}
            </select>
          </label>
        )}
        {f.mat && (
          <div className={`${lbl} col-span-2`}>
            Warna
            <ColorField value={f.color} placeholder="Bawaan" label="Warna isian" disabled={readOnly} testId="panel-color" onChange={(c) => fill({ color: c })} />
          </div>
        )}
        {f.k === 'KACA' && (
          <label className="col-span-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={f.frost} onChange={(e) => fill({ frost: e.target.checked || undefined })} data-testid="panel-frost" />
            Kaca buram
          </label>
        )}
        {f.k === 'PLAT' && <GrooveEditor g={groove} box={box} readOnly={readOnly} onDot={setDot} onChange={(g) => fill({ groove: g })} />}
        {!readOnly && rects.length > 1 && (
          <div className="col-span-2 grid grid-cols-2 gap-1.5">
            <button type="button" className={btn} onClick={() => root(setFill(panel.root, null, q.p.f ?? { k: 'BILAH' }))} data-testid="panel-fill-all">
              <Copy /> Isian ke semua bagian
            </button>
            <button type="button" className={btn} onClick={() => put(mirrorDesign(panel))} data-testid="panel-mirror">
              <FlipHorizontal2 /> Cerminkan susunan
            </button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
        <span className="col-span-2 text-xs font-bold text-slate-900">Rangka</span>
        <label className="col-span-2 inline-flex items-start gap-1.5 text-xs font-semibold text-slate-700">
          <input type="checkbox" className="mt-px h-4 w-4 shrink-0 accent-primary" disabled={readOnly} checked={!!fr.flush} onChange={(e) => put({ ...panel, frame: { ...fr, flush: e.target.checked || undefined } })} data-testid="panel-flush" />
          <span>
            Daun rata, rangka di dalam
            <span className="block font-normal text-slate-500">Rangkanya tidak terlihat, tetapi tetap dihitung di RAB. Platnya dihitung dua muka.</span>
          </span>
        </label>
        {woody ? (
          <label className={lbl}>
            Ukuran batang
            <select className={sel} disabled={readOnly} value={size} data-testid="panel-frame-size" onChange={(e) => { const [fw, fd] = e.target.value.split('x').map(Number); setSize(fw, fd); }}>
              {!FRAME_SIZES.some((s) => `${s.w}x${s.d}` === size) && <option value={size}>{`${cm(fr.w)} × ${cm(fr.d)} cm`}</option>}
              {FRAME_SIZES.map((s) => (
                <option key={`${s.w}x${s.d}`} value={`${s.w}x${s.d}`}>
                  {`${cm(s.w)} × ${cm(s.d)} cm`}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className={lbl}>
              Ukuran hollow
              <select className={sel} disabled={readOnly} value={hollow ? `${hollow.a}x${hollow.b}` : ''} data-testid="panel-frame-size" onChange={(e) => { const [a, b] = e.target.value.split('x').map((v) => Number(v) / 1000); if (b) setSize(...(fr.w > fr.d ? [b, a] as const : [a, b] as const)); }}>
                {!hollow && <option value="">{`${cm(fr.w)} × ${cm(fr.d)} cm`}</option>}
                {HOLLOW.map((s) => (
                  <option key={`${s.a}x${s.b}`} value={`${s.a}x${s.b}`}>
                    {`${(s.a / 10).toLocaleString('id-ID')} × ${(s.b / 10).toLocaleString('id-ID')} cm`}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Tebal hollow
              <select className={sel} disabled={readOnly} value={fr.mm} data-testid="panel-frame-mm" onChange={(e) => put({ ...panel, frame: { ...fr, mm: Number(e.target.value) } })}>
                {[...new Set([...hollowMm(fr.w, fr.d), fr.mm])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m.toLocaleString('id-ID')} mm
                  </option>
                ))}
              </select>
            </label>
            {fr.w !== fr.d && (
              <label className={`${lbl} col-span-2`}>
                Sisi yang terlihat dari depan
                <select className={sel} disabled={readOnly} value={fr.w > fr.d ? 'L' : 'S'} data-testid="panel-frame-side" onChange={() => setSize(fr.d, fr.w)}>
                  <option value="S">{`Sisi sempit, ${cm(Math.min(fr.w, fr.d)).toLocaleString('id-ID')} cm`}</option>
                  <option value="L">{`Sisi lebar, ${cm(Math.max(fr.w, fr.d)).toLocaleString('id-ID')} cm`}</option>
                </select>
              </label>
            )}
            <p className="col-span-2 text-xs text-slate-500" data-testid="panel-frame-kg">
              Berat ± {(Math.round(hollowKg(fr.w, fr.d, fr.mm, fr.mat as 'BESI' | 'ALUMINIUM') * 100) / 100).toLocaleString('id-ID')} kg per meter.{fr.mm < 1.2 ? ' Untuk rangka pagar dianjurkan paling tipis 1,2 mm.' : ''}
            </p>
          </>
        )}
        <label className={`${lbl} ${woody ? '' : 'col-span-2'}`}>
          Bahan rangka
          <select className={sel} disabled={readOnly} value={fr.mat} data-testid="panel-frame-mat" onChange={(e) => { const mat = e.target.value as RabPanelDesign['frame']['mat']; const wood = mat === 'KAYU'; put({ ...panel, frame: { ...fr, mat, ...(wood !== woody ? { color: fillOf({ k: 'BILAH', mat }).color } : {}) } }); }}>
            <option value="BESI">Besi</option>
            <option value="ALUMINIUM">Aluminium</option>
            <option value="KAYU">Kayu</option>
          </select>
        </label>
        <div className={`${lbl} col-span-2`}>
          Warna rangka
          <ColorField value={fr.color} placeholder="#3a3d42" label="Warna rangka" disabled={readOnly} testId="panel-frame-color" onChange={(c) => put({ ...panel, frame: { ...fr, color: c ?? '#3a3d42' } })} />
        </div>
      </div>
    </div>
  );
}
