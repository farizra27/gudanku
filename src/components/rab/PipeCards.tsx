'use client';
/** Kartu pengaturan ball valve & sisi pipa terpilih (kanvas DWG). */
import React from 'react';
import { ArrowRight, GitBranchPlus, LogIn, LogOut, Plus, RotateCcw, Trash2, TrendingDown, X } from 'lucide-react';
import { usePipeSite } from '@/lib/rab/rabPipeWork';
import type { RabPipeValve, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import type { Rect } from '@/lib/rab/rabPlan';
import { floorKey, layoutSite } from '@/lib/rab/rabPlan';
import { floorWallH } from '@/lib/rab/rabElevation';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { sideHoles } from '@/lib/rab/rabElecEdit';
import { houseOf } from '@/lib/rab/rabPipeRoute';
import { isSlim, pipeNetOf, wallPoint, type NetFit, type NetKind, type NetPath } from '@/lib/rab/rabPipeNet';
import { BOX_COLOR, BOX_LABEL, boxOfRun, boxPipes, padBox, patchBox, pipeBoxes, wrapPipes } from '@/lib/rab/rabPipeBox';
import { addVent, dropPoint, elevRange, INCH_LABEL, pointInch, ventsOf } from '@/lib/rab/rabPlumbing';
import { patchValve, resetPipe, setAddInch, valveEdit } from '@/lib/rab/rabPipeShift';
import { knotAxes, knotKey, pathLen, removeCut, runInWall, runKey, tryAddCut, tryMove, tryMoveKnot, tryValve, tryWall, VALVE_EDGE } from '@/lib/rab/rabPipeDrag';
import { accFloor, accLabel, accZ, hasZ, marginsOf, putAcc, snapAcc, zLinked, type Acc } from '@/lib/rab/rabPipeSnap';
import type { V3 } from '@/lib/rab/rabPipeShift';
import { floorName } from '@/lib/rab/rabFloors';
import { rabUid } from '@/lib/rab/rabStore';
import { DraftNumber } from './RabUi';
import { lampField } from './LampCards';
import { RoofDrainFields } from './RoofDrainFields';
import { LinkRow } from './UniversalControls';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const ghost = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50';
const cm = (m: number) => Math.round(m * 1000) / 10;
const NET_LABEL: Record<NetKind, string> = { BERSIH: 'air bersih', KOTOR: 'air kotor', HUJAN: 'air hujan' };
/** Elevasi ball valve terendah (m). */
const VALVE_LOW = 0.1;

const Head = ({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) => (
  <div className="flex items-center gap-1">
    <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
      {title} <span className="font-medium text-slate-500">· {sub}</span>
    </p>
    <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={onClose}>
      <X size={16} />
    </button>
  </div>
);

const m2 = (m: number) => m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ukuran, ujung awal, tujuan & panjang jalur pipa yang lewat di sini. */
function PathInfo({ inch, len, paths, path, onPath }: { inch: string; len?: number; paths: NetPath[]; path: NetPath | null; onPath: (id: string) => void }) {
  const cell = 'rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5';
  // Beberapa jalur lewat sisi yang sama: pilih yang ingin dilihat.
  const pick = paths.length > 1 && path;
  const many = pick && new Set(paths.map((p) => p.to)).size > 1 ? 'to' : 'from';
  return (
    <div className="flex flex-col gap-2" data-testid="pipe-path-info">
      <div className="grid grid-cols-3 gap-1.5">
        {[
          ['Ukuran pipa', INCH_LABEL[inch] ?? inch, 'pipe-info-inch'],
          ...(len != null ? [['Panjang sisi', `${m2(len)} m`, 'pipe-info-side']] : []),
          ...(path ? [['Awal ke tujuan', `${m2(path.len)} m`, 'pipe-info-len']] : []),
        ].map(([l, v, id]) => (
          <div key={id} className={cell}>
            <div className="text-xs text-slate-600">{l}</div>
            <b className="block text-sm font-bold tabular-nums text-slate-900" data-testid={id}>
              {v}
            </b>
          </div>
        ))}
      </div>
      {path && (
        <div className={`${cell} flex items-center gap-2 text-xs`}>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Ujung awal
            </span>
            <b className="block font-semibold text-slate-900" data-testid="pipe-info-from">
              {path.from}
            </b>
          </span>
          <ArrowRight size={14} className="shrink-0 text-slate-400" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-green-600" /> Tujuan
            </span>
            <b className="block font-semibold text-slate-900" data-testid="pipe-info-to">
              {path.to}
            </b>
          </span>
        </div>
      )}
      {pick && (
        <label className={lbl}>
          {many === 'to' ? `Pipa ini menuju ${paths.length} tujuan` : `Pipa ini menampung ${paths.length} asal`}
          <select className={lampField} value={path.id} onChange={(e) => onPath(e.target.value)} data-testid="pipe-path-pick">
            {paths.map((p) => (
              <option key={p.id} value={p.id}>
                {many === 'to' ? p.to : p.from} · {m2(p.len)} m
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export function PipeNetCard({ site, sel, pos, paths, path, onPath, more = [], multi = false, onMulti, onMore, readOnly, error, note, onError, onSite, onSelect, onRemove, onBranch, onDrop, onClose }: { site: RabSiteModel; sel: string; pos: Map<string, Rect>; paths: NetPath[]; path: NetPath | null; onPath: (id: string) => void; /** Sisi pipa lain yang ikut dipilih. */ more?: string[]; multi?: boolean; onMulti?: (v: boolean) => void; onMore?: (l: string[]) => void; readOnly: boolean; error: string; /** Kabar dari sistem (bukan penolakan). */ note?: string; onError: (t: string) => void; onSite: (s: RabSiteModel) => void; onSelect: (key: string) => void; /** Hapus sisi terpilih sampai pertigaan terdekat. */ onRemove: () => void; /** Tambah pipa dari sisi ini. */ onBranch: () => void; /** Hapus pipa tambahan (RabPipeMove.id). */ onDrop: (id: string) => void; onClose: () => void }) {
  const net = pipeNetOf(site);
  /** Isian yang ditolak kembali ke angka semula. */
  const [tick, setTick] = React.useState(0);
  const fail = (t: string) => {
    onError(t);
    setTick((n) => n + 1);
  };
  const body = () => {
    if (sel.startsWith('V|')) {
      const f = net.fits.find((x) => x.type === 'VALVE' && x.key === sel.slice(2));
      if (!f) return null;
      return (
        <>
          <ValveFields key={tick} site={site} f={f} pos={pos} readOnly={readOnly} onSite={onSite} onError={fail} onClose={onClose} />
          <PathInfo inch={f.inch} paths={paths} path={path} onPath={onPath} />
        </>
      );
    }
    if (sel.startsWith('C|')) {
      const c = net.cuts.find((x) => x.id === sel.slice(2));
      if (!c) return null;
      const seg = net.segs.find((s) => net.runs.some((r) => r.id === s.run && r.ax === c.ax && [r.a, r.b].some((q) => Math.hypot(q[0] - c.at[0], q[1] - c.at[1], q[2] - c.at[2]) < 0.02)));
      return (
        <>
          <Head title="Sudut pipa tambahan" sub={seg ? `air ${seg.kind === 'BERSIH' ? 'bersih' : seg.kind === 'HUJAN' ? 'hujan' : 'kotor'}` : ''} onClose={onClose} />
          {seg && <PathInfo inch={seg.inch} paths={paths} path={path} onPath={onPath} />}
          <p className="text-xs text-slate-500">Seret titiknya untuk menggeser sudut di sepanjang pipa. Klik salah satu sisi di sebelahnya, lalu seret, untuk membelokkan pipa di sini.</p>
          {!readOnly && (
            <button type="button" className={ghost} onClick={() => (onError(''), onSite(removeCut(site, c.id)), onClose())} data-testid="pipe-cut-remove">
              <Trash2 size={14} /> Hapus sudut
            </button>
          )}
        </>
      );
    }
    if (sel.startsWith('K|')) {
      const k = net.knots.find((x) => knotKey(x) === sel);
      if (!k) return null;
      const free = knotAxes(net, k);
      const base = k.under ? 0 : (houseOf(site).base.get(k.floor) ?? 0);
      const go = (d: V3) => {
        const r = tryMoveKnot(site, k, d, rabUid);
        if ('error' in r) return fail(r.error);
        onError('');
        onSite(r.site);
        onSelect(r.key);
      };
      return (
        <>
          <Head title={k.arms > 2 ? 'Pertigaan pipa (T)' : 'Sudut pipa (knee)'} sub={`${NET_LABEL[k.kind]} ${INCH_LABEL[k.inch] ?? k.inch}`} onClose={onClose} />
          <PathInfo inch={k.inch} paths={paths} path={path} onPath={onPath} />
          <div className="grid grid-cols-2 gap-2">
            {free.includes(0) && (
              <label className={lbl}>
                Geser ke kanan (cm)
                <DraftNumber key={`x${tick}`} value={0} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => v && go([v / 100, 0, 0])} className={lampField} aria-label="Geser sudut ke kanan (cm)" data-testid="pipe-knot-dx" />
              </label>
            )}
            {free.includes(1) && (
              <label className={lbl}>
                Geser ke bawah (cm)
                <DraftNumber key={`y${tick}`} value={0} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => v && go([0, v / 100, 0])} className={lampField} aria-label="Geser sudut ke bawah (cm)" data-testid="pipe-knot-dy" />
              </label>
            )}
            {free.includes(2) && (
              <label className={lbl}>
                Elevasi dari {k.under ? 'muka tanah' : 'lantai'} (cm)
                <DraftNumber key={`z${tick}`} value={cm(k.at[2] - base)} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => go([0, 0, v / 100 - (k.at[2] - base)])} className={lampField} aria-label="Elevasi sudut (cm)" data-testid="pipe-knot-z" />
              </label>
            )}
          </div>
          <p className="text-xs text-slate-500">Seret titiknya di denah atau 3D. Sisi pipa yang bertemu di sini ikut bergeser dan tetap siku.</p>
        </>
      );
    }
    if (sel.startsWith('B|')) return <BoxFields site={site} id={sel.slice(2)} readOnly={readOnly} onSite={onSite} onError={onError} onClose={onClose} />;
    const run = net.runs.find((r) => runKey(r) === sel);
    if (!run) return null;
    const segs = net.segs.filter((s) => s.run === run.id);
    if (!segs.length) return null;
    const big = segs.reduce((a, s) => (Number(s.inch) > Number(a.inch) ? s : a));
    const slim = segs.every((s) => isSlim(s.inch)) && segs.some((s) => !s.under);
    const walled = slim && runInWall(site, net, run);
    const mv = site.pipe_edits?.moves?.find((m) => m.id === run.mv);
    const drain = run.net === 'HUJAN' && run.ax === 2 ? site.plumbing?.points.find((q) => q.kind === 'ROOF_DRAIN' && net.drains.has(q.id) && Math.hypot(q.x - run.a[0], q.y - run.a[1]) < 0.04 && run.b[2] > net.drains.get(q.id)!.knee) : undefined;
    const own = run.add ? site.pipe_edits?.moves?.find((m) => m.id === run.add) : undefined;
    // Pipa miring: elevasi yang ditulis adalah ujung rendahnya.
    const [zLow, zHigh] = run.see ? [Math.min(run.see[0][2], run.see[1][2]), Math.max(run.see[0][2], run.see[1][2])] : [run.a[2], run.a[2]];
    const fall = run.ax !== 2 && zHigh - zLow > 0.002 ? zHigh - zLow : 0;
    const n = site.pipe_edits?.moves?.length || 0;
    const floorZ = big.under ? 0 : (houseOf(site).base.get(big.floor) ?? 0);
    const shift = (dx: number, dy: number, dz = 0) => {
      const r = tryMove(site, run, [dx, dy, dz] as V3, rabUid());
      if ('error' in r) return fail(r.error);
      onError('');
      onSite(r.site);
      onSelect(r.key);
    };
    const done = (r: ReturnType<typeof tryAddCut>) => {
      if ('error' in r) return fail(r.error);
      onError('');
      onSite(r.site);
      onSelect(r.key);
    };
    return (
      <>
        <Head title={`Pipa ${NET_LABEL[big.kind]} ${INCH_LABEL[big.inch] ?? big.inch}`} sub={`${run.add ? 'pipa tambahan, ' : ''}${run.ax === 2 ? 'sisi tegak' : 'sisi mendatar'}`} onClose={onClose} />
        <PathInfo inch={big.inch} len={run.b[run.ax] - run.a[run.ax]} paths={paths} path={path} onPath={onPath} />
        {fall > 0 && (
          <div className="flex items-center gap-2 rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600" data-testid="pipe-info-slope">
            <TrendingDown size={14} className="shrink-0 text-slate-500" />
            <span>
              Miring <b className="text-slate-900">{(Math.round((fall / (run.b[run.ax] - run.a[run.ax])) * 1000) / 10).toLocaleString('id-ID')}%</b> ke arah {path?.to ?? 'pembuangan'}, turun <b className="tabular-nums text-slate-900">{cm(fall).toLocaleString('id-ID')} cm</b>
            </span>
          </div>
        )}
        {own?.add && (
          <label className={lbl}>
            Ukuran pipa tambahan
            <select className={lampField} disabled={readOnly} value={own.add.inch} onChange={(e) => (!isSlim(e.target.value) && runInWall(site, net, run) ? fail('Hanya pipa ½" dan ¾" yang bisa masuk ke dinding.') : (onError(''), onSite(setAddInch(site, own.id, e.target.value))))} data-testid="pipe-add-size">
              {Object.keys(INCH_LABEL).sort((a, b) => Number(a) - Number(b)).map((k) => (
                <option key={k} value={k}>
                  {INCH_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        {drain && <RoofDrainFields site={site} q={drain} readOnly={readOnly} onSite={onSite} />}
        {run.lock ? (
          <p className="text-xs text-slate-500">Sambungan ini mengikuti alatnya. Geser alatnya untuk memindahkan pipa ini.</p>
        ) : (
        <>
        <div className="grid grid-cols-2 gap-2">
          {run.ax !== 2 && (
            <label className={lbl}>
              Elevasi {fall ? 'ujung rendah ' : ''}dari {big.under ? 'muka tanah' : 'lantai'} (cm)
              <DraftNumber key={`z${tick}`} value={cm(zLow - floorZ)} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => shift(0, 0, v / 100 - (zLow - floorZ))} className={lampField} aria-label="Elevasi pipa (cm)" data-testid="pipe-run-z" />
            </label>
          )}
          {run.ax !== 0 && (
            <label className={lbl}>
              Geser ke kanan (cm)
              <DraftNumber key={`x${tick}`} value={cm(mv?.dx ?? 0)} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => shift(v / 100 - (mv?.dx ?? 0), 0)} className={lampField} aria-label="Geser ke kanan (cm)" data-testid="pipe-run-dx" />
            </label>
          )}
          {run.ax !== 1 && (
            <label className={lbl}>
              Geser ke bawah (cm)
              <DraftNumber key={`y${tick}`} value={cm(mv?.dy ?? 0)} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => shift(0, v / 100 - (mv?.dy ?? 0))} className={lampField} aria-label="Geser ke bawah (cm)" data-testid="pipe-run-dy" />
            </label>
          )}
        </div>
        <p className="text-xs text-slate-500">Seret sisi pipa di denah atau 3D. Bagian yang menabrak kolom, balok, pondasi, atau tangga otomatis diberi knee.</p>
        {!readOnly && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={ghost} onClick={() => done(tryAddCut(site, run, rabUid()))} data-testid="pipe-run-add">
              <Plus size={14} /> Tambah sudut
            </button>
            {run.net !== 'ANGIN' && (
              <button type="button" className={ghost} onClick={onBranch} data-testid="pipe-run-branch">
                <GitBranchPlus size={14} /> Tambah cabang
              </button>
            )}
            {slim && (
              <button type="button" className={ghost} onClick={() => done(tryWall(site, run, rabUid(), !walled))} data-testid="pipe-run-wall">
                {walled ? <LogOut size={14} /> : <LogIn size={14} />} {walled ? 'Keluarkan dari dinding' : 'Masukkan ke dinding'}
              </button>
            )}
            <button type="button" className={ghost} onClick={onRemove} data-testid="pipe-run-remove">
              <Trash2 size={14} /> Hapus sisi
            </button>
            {run.add && (
              <button type="button" className={ghost} onClick={() => onDrop(run.add!)} data-testid="pipe-add-drop">
                <Trash2 size={14} /> Hapus pipa tambahan
              </button>
            )}
          </div>
        )}
        </>
        )}
        {!readOnly && (
          <WrapFields
            site={site}
            sel={sel}
            more={more}
            multi={multi}
            onMulti={onMulti}
            onMore={onMore}
            boxed={boxOfRun(site, run)?.id}
            seen={segs.some((s) => !s.hid && !s.under)}
            onWrap={(mat) => {
              const r = wrapPipes(site, [sel, ...more], mat, rabUid());
              if ('error' in r) return fail(r.error);
              onError('');
              onSite(r.site);
              onSelect(r.key);
            }}
            onOpen={(id) => onSelect(`B|${id}`)}
          />
        )}
        {!readOnly && n > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mv && (
              <button type="button" className={ghost} onClick={() => (onSite(resetPipe(site, mv.id)), onClose())} data-testid="pipe-run-reset">
                <RotateCcw size={14} /> Kembalikan sisi ini
              </button>
            )}
            <button type="button" className={ghost} onClick={() => (onSite(resetPipe(site, null)), onClose())} data-testid="pipe-run-reset-all">
              <RotateCcw size={14} /> Kembalikan semua ({n})
            </button>
          </div>
        )}
      </>
    );
  };
  const inner = body();
  if (!inner && !error && !note) return null;
  return (
    <div className="flex flex-col gap-2 p-1.5" data-testid="pipe-net-card">
      {inner}
      {note && !error && (
        <p role="status" className="rounded-control bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-800" data-testid="pipe-net-note">
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-control bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-700" data-testid="pipe-net-error">
          {error}
        </p>
      )}
    </div>
  );
}

const chip = (on: boolean) => `min-h-[36px] rounded-control border px-2.5 py-1.5 text-left text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;
const MATS = ['PAPAN', 'BETON'] as const;

/** Tutup pipa yang terlihat: satu pipa, atau beberapa pipa berdekatan sekaligus. */
function WrapFields({ site, sel, more, multi, onMulti, onMore, boxed, seen, onWrap, onOpen }: { site: RabSiteModel; sel: string; more: string[]; multi: boolean; onMulti?: (v: boolean) => void; onMore?: (l: string[]) => void; boxed?: string; seen: boolean; onWrap: (m: (typeof MATS)[number]) => void; onOpen: (id: string) => void }) {
  if (boxed && !more.length)
    return (
      <button type="button" className={ghost} onClick={() => onOpen(boxed)} data-testid="pipe-box-open">
        Atur pembungkus pipa ini
      </button>
    );
  if (!seen) return null;
  const n = 1 + more.length;
  const names = new Map(pipeNetOf(site).runs.map((r) => [runKey(r), r]));
  const lost = [sel, ...more].some((k) => !names.has(k));
  return (
    <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-2.5" data-testid="pipe-wrap">
      <p className="text-xs font-semibold text-slate-800">Tutup {n > 1 ? `${n} pipa` : 'pipa ini'} dengan</p>
      <div className="grid grid-cols-2 gap-1.5">
        {MATS.map((m) => (
          <button key={m} type="button" disabled={lost} className={chip(false)} onClick={() => onWrap(m)} data-testid={`pipe-wrap-${m}`}>
            {BOX_LABEL[m]}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600">{multi ? 'Klik pipa lain yang ikut dibungkus.' : 'Beberapa pipa sekaligus: Shift + klik pipa terdekat, di denah atau 3D.'}</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={multi} className={chip(multi)} onClick={() => onMulti?.(!multi)} data-testid="pipe-wrap-multi">
          {multi ? 'Selesai memilih' : 'Pilih pipa lain'}
        </button>
        {more.length > 0 && (
          <button type="button" className={chip(false)} onClick={() => onMore?.([])}>
            Kosongkan pilihan
          </button>
        )}
      </div>
    </div>
  );
}

/** Pembungkus pipa terpilih: bahan, ukuran, jarak tiap sisi, warna & hitungannya. */
function BoxFields({ site, id, readOnly, onSite, onError, onClose }: { site: RabSiteModel; id: string; readOnly: boolean; onSite: (s: RabSiteModel) => void; onError: (t: string) => void; onClose: () => void }) {
  const box = site.pipe_boxes?.find((b) => b.id === id);
  if (!box) return null;
  const parts = pipeBoxes(site).filter((p) => p.id === id);
  const names = boxPipes(site, box);
  const cell = 'rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5';
  const p = parts[0];
  const sum = (f: (x: (typeof parts)[number]) => number) => parts.reduce((a, x) => a + f(x), 0);
  const side = p ? { 0: ['depan', 'belakang', 'bawah', 'atas'], 1: ['kiri', 'kanan', 'bawah', 'atas'], 2: ['kiri', 'kanan', 'atas', 'bawah'] }[p.ax] : [];
  return (
    <>
      <Head title="Pembungkus pipa" sub={names.length > 1 ? `${names.length} pipa` : (names[0] ?? 'pipanya sudah tidak ada')} onClose={onClose} />
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Bahan pembungkus">
        {MATS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={box.mat === m} disabled={readOnly} className={chip(box.mat === m)} onClick={() => onSite(patchBox(site, id, { mat: m }))} data-testid={`pipe-box-mat-${m}`}>
            {BOX_LABEL[m]}
          </button>
        ))}
      </div>
      {p ? (
        <>
          <div className="grid grid-cols-3 gap-1.5" data-testid="pipe-box-info">
            {[
              ['Penampang', p.ax === 2 ? `${Math.round((p.b[0] - p.a[0]) * 100)} × ${Math.round((p.b[1] - p.a[1]) * 100)} cm` : `${Math.round((p.ax ? p.b[0] - p.a[0] : p.b[1] - p.a[1]) * 100)} × ${Math.round((p.b[2] - p.a[2]) * 100)} cm`],
              [p.ax === 2 ? 'Tinggi' : 'Panjang', `${m2(sum((x) => x.b[x.ax] - x.a[x.ax]))} m`],
              ['Luas bidang', `${m2(sum((x) => x.area))} m²`],
            ].map(([l, v]) => (
              <div key={l} className={cell}>
                <div className="text-xs text-slate-600">{l}</div>
                <b className="block text-sm font-bold tabular-nums text-slate-900">{v}</b>
              </div>
            ))}
          </div>
          {names.length > 1 && <p className={`${cell} text-xs text-slate-700`}>{names.join(' · ')}</p>}
          <div className="grid grid-cols-2 gap-2">
            {side.map((s, i) => (
              <label key={s} className={lbl}>
                Jarak {s} dari pipa (cm)
                <DraftNumber value={cm(p.pad[i])} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && onSite(padBox(site, id, i, v / 100))} className={lampField} aria-label={`Jarak sisi ${s} dari pipa (cm)`} data-testid={`pipe-box-pad-${i}`} />
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            {box.mat === 'PAPAN' ? 'Rangka hollow + papan fiber semen + cat.' : 'Kawat ayam + cor beton + plesteran + acian + cat.'} Sisi yang dekat dinding otomatis menyambung ke dinding. Seret badannya untuk menggeser bersama pipanya.
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-500">Pipanya sekarang tertanam atau sudah tidak ada, jadi pembungkus ini tidak digambar.</p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex min-h-[36px] items-center gap-2 text-xs font-semibold text-slate-600">
            Warna cat
            <input type="color" value={box.color || BOX_COLOR} onChange={(e) => onSite(patchBox(site, id, { color: e.target.value }))} className="h-8 w-10 rounded-control border border-slate-200 bg-white p-0.5" data-testid="pipe-box-color" />
          </label>
          {box.pad && (
            <button type="button" className={ghost} onClick={() => onSite(patchBox(site, id, { pad: undefined }))}>
              <RotateCcw size={14} /> Ukuran otomatis
            </button>
          )}
          <button type="button" className={ghost} onClick={() => (onError(''), onSite(patchBox(site, id, null)), onClose())} data-testid="pipe-box-remove">
            <Trash2 size={14} /> Buka pembungkus
          </button>
        </div>
      )}
    </>
  );
}

function ValveFields({ site, f, pos, readOnly, onSite, onError, onClose }: { site: RabSiteModel; f: NetFit; pos: Map<string, Rect>; readOnly: boolean; onSite: (s: RabSiteModel) => void; onError: (t: string) => void; onClose: () => void }) {
  const key = f.key!;
  const own = valveEdit(site, key);
  const reset = own && !readOnly && (
    <button type="button" className={ghost} onClick={() => (onError(''), onSite(patchValve(site, key, null)))} data-testid="valve-reset">
      <RotateCcw size={14} /> Kembali otomatis
    </button>
  );
  const s = f.spot;
  if (!s)
    return (
      <>
        <Head title={`Ball valve ${INCH_LABEL[f.inch] ?? f.inch}`} sub={f.why ?? ''} onClose={onClose} />
        <label className={lbl}>
          Jarak dari tower di sepanjang pipa (cm)
          <DraftNumber value={cm(f.t ?? 0)} decimals={1} disabled={readOnly} onCommit={(v) => onSite(patchValve(site, key, { t: Math.max(0.08, Math.min(pathLen(f) - 0.08, v / 100)) }))} className={lampField} aria-label="Jarak dari tower (cm)" data-testid="valve-t" />
        </label>
        <p className="text-xs text-slate-500">Seret di denah atau 3D untuk menggesernya di sepanjang pipa.</p>
        {reset}
      </>
    );
  const r = site.rooms.find((x) => x.id === s.room);
  const w = r && wallPoint(site, houseOf(site), s.room, s.side, s.off);
  if (!r || !w) return null;
  const uni = site.universal?.valve_z;
  const linked = uni != null && !own?.z_free;
  const put = (p: Partial<RabPipeValve>) => {
    const n = tryValve(site, key, s, p);
    if ('error' in n) return onError(n.error);
    onError('');
    onSite(n.site);
  };
  const top = floorWallH(site, floorKey(r)) - 0.2;
  const zOf = (v: number) => Math.max(VALVE_LOW, Math.min(top, v));
  return (
    <>
      <Head title={`Ball valve ${INCH_LABEL[f.inch] ?? f.inch}`} sub={f.why ?? ''} onClose={onClose} />
      <ValveWall site={site} f={f} len={w.len} pos={pos} readOnly={readOnly} lockZ={linked} top={top} onPut={put} />
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Dinding {r.name}
          <select
            className={lampField}
            disabled={readOnly}
            value={s.side}
            onChange={(e) => {
              const side = Number(e.target.value);
              const len = wallPoint(site, houseOf(site), s.room, side, 0)?.len ?? 0;
              // Tempat kosong terdekat dari tengah dinding itu.
              for (let k = 0; k <= len; k += 0.05)
                for (const off of [len / 2 + k, len / 2 - k]) {
                  if (off < VALVE_EDGE || off > len - VALVE_EDGE) continue;
                  const n = tryValve(site, key, s, { side, off: Math.round(off * 1000) / 1000 });
                  if ('site' in n) {
                    onError('');
                    onSite(n.site);
                    return;
                  }
                }
              onError('Tidak ada tempat kosong untuk ball valve di dinding itu.');
            }}
            data-testid="valve-side"
          >
            {roomSideLabels(r, site).map((nm, i) => (
              <option key={i} value={i} disabled={r.sides[i] === 'TERBUKA'}>
                {nm}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Muka dinding
          <select className={lampField} disabled={readOnly} value={s.out ? 'OUT' : 'IN'} onChange={(e) => put({ out: e.target.value === 'OUT' ? true : undefined })} data-testid="valve-face">
            <option value="IN">Dalam ruangan</option>
            <option value="OUT">Luar ruangan</option>
          </select>
        </label>
        <label className={lbl}>
          Jarak dari sudut (cm)
          <DraftNumber value={cm(s.off)} decimals={1} disabled={readOnly} onCommit={(v) => put({ off: Math.max(VALVE_EDGE, Math.min(w.len - VALVE_EDGE, v / 100)) })} className={lampField} aria-label="Jarak dari sudut (cm)" data-testid="valve-off" />
        </label>
        <label className={lbl}>
          Elevasi (cm)
          <DraftNumber value={cm(s.z)} decimals={1} disabled={readOnly || linked} onCommit={(v) => put({ z: zOf(v / 100) })} className={lampField} aria-label="Elevasi ball valve dari lantai (cm)" data-testid="valve-z" />
        </label>
      </div>
      {uni != null && <LinkRow linked={linked} readOnly={readOnly} text={linked ? `Ikut elevasi universal (${cm(uni).toLocaleString('id-ID')} cm)` : 'Elevasi diatur sendiri'} onChange={(v) => onSite(patchValve(site, key, v ? { z_free: undefined } : { z_free: true, z: s.z }))} testId="valve-z-link" />}
      {reset}
    </>
  );
}

/** Tampak depan dinding tempat ball valve: seret kiri-kanan (jarak) & atas-bawah (elevasi). */
function ValveWall({ site, f, len, pos, readOnly, lockZ, top, onPut }: { site: RabSiteModel; f: NetFit; len: number; pos: Map<string, Rect>; readOnly: boolean; lockZ: boolean; top: number; onPut: (p: Partial<RabPipeValve>) => void }) {
  const s = f.spot!;
  const r = site.rooms.find((x) => x.id === s.room)!;
  const H = floorWallH(site, floorKey(r));
  const holes = React.useMemo(() => sideHoles(site, r, s.side, pos.has(r.id) ? pos : layoutSite(site)), [site, r, s.side, pos]);
  const svg = React.useRef<SVGSVGElement>(null);
  const [live, setLive] = React.useState<{ off: number; z: number; moved: boolean } | null>(null);
  const ref = React.useRef(live);
  const put = (v: typeof live) => {
    ref.current = v;
    setLive(v);
  };
  // Titik awal sisi di kiri bila dinding dilihat dari depan tuasnya.
  const w = wallPoint(site, houseOf(site), s.room, s.side, s.off)!;
  const n = s.out ? [-w.n[0], -w.n[1]] : w.n;
  const flip = n[0] * w.u[1] - n[1] * w.u[0] > 0;
  const X = (off: number) => (flip ? len - off : off);
  const px = Math.max((len + 0.6) / 320, (H + 0.5) / 170);
  const vb = [len / 2 - 160 * px, H / 2 - 85 * px, 320 * px, 170 * px];
  const cur = live ?? { off: s.off, z: s.z };
  const [cx, cy] = [X(cur.off), H - cur.z];
  const label = (x: number, y: number, t: string, key: string) => (
    <text key={key} x={x} y={y} fontSize={10.5 * px} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" pointerEvents="none">
      {t}
    </text>
  );
  const nf = (m: number) => cm(m).toLocaleString('id-ID');
  return (
    <svg ref={svg} viewBox={vb.join(' ')} className="w-full touch-none select-none rounded-control border border-slate-200 bg-white" data-testid="valve-wall">
      <rect x={0} y={0} width={len} height={H} fill="#fffbeb" stroke="#334155" strokeWidth={2 * px} />
      {holes.map((h, i) => (
        <g key={i} pointerEvents="none">
          <rect x={Math.min(X(h.a), X(h.b))} y={H - h.z1} width={h.b - h.a} height={h.z1 - h.z0} fill="#e2e8f0" stroke="#64748b" strokeWidth={px} />
          <text x={(X(h.a) + X(h.b)) / 2} y={H - (h.z0 + h.z1) / 2} fontSize={11 * px} textAnchor="middle" fill="#475569">
            {h.label}
          </text>
        </g>
      ))}
      <path d={`M0 ${cy}H${len}M${cx} ${cy}V${H}`} stroke="#0284c7" strokeWidth={px} strokeDasharray={`${3 * px} ${3 * px}`} pointerEvents="none" />
      {label(cx / 2, cy - 4 * px, nf(cx), 'l')}
      {label((cx + len) / 2, cy - 4 * px, nf(len - cx), 'r')}
      {label(cx + 16 * px, (cy + H) / 2, nf(cur.z), 'z')}
      <g transform={`translate(${cx} ${cy})`}>
        <path d={`M${-8 * px} ${-5 * px}L${8 * px} ${5 * px}V${-5 * px}L${-8 * px} ${5 * px}Z`} fill="#fde68a" stroke="#92400e" strokeWidth={1.2 * px} />
        <line x1={0} y1={0} x2={0} y2={-9 * px} stroke="#dc2626" strokeWidth={2.4 * px} />
        <circle
          r={16 * px}
          fill="#0ea5e9"
          fillOpacity={0.16}
          stroke="#0369a1"
          strokeWidth={1.2 * px}
          className={readOnly ? undefined : 'cursor-move'}
          data-testid="valve-wall-hit"
          onPointerDown={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            try {
              (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
            } catch {
              /* abaikan */
            }
            put({ off: s.off, z: s.z, moved: false });
          }}
          onPointerMove={(e) => {
            const m = ref.current && svg.current?.getScreenCTM();
            if (!m) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
            const snap = (v: number) => Math.round(v / 0.05) * 0.05;
            put({ off: Math.max(VALVE_EDGE, Math.min(len - VALVE_EDGE, snap(X(p.x)))), z: lockZ ? s.z : Math.max(VALVE_LOW, Math.min(top, snap(H - p.y))), moved: true });
          }}
          onPointerUp={() => {
            const v = ref.current;
            put(null);
            if (v?.moved) onPut({ off: Math.round(v.off * 1000) / 1000, ...(lockZ ? {} : { z: Math.round(v.z * 1000) / 1000 }) });
          }}
          onPointerCancel={() => put(null)}
        />
      </g>
    </svg>
  );
}

/** Alat pemipaan terpilih: jarak ke dinding, elevasi & jalur pipanya. */
export function PipeAccCard({ site, acc, pos, readOnly, onSite, onSelect, onClose }: { site: RabSiteModel; acc: Acc; pos: Map<string, Rect>; readOnly: boolean; onSite: (s: RabSiteModel) => void; onSelect: (key: string) => void; onClose: () => void }) {
  const o = acc.f ?? acc.q;
  const m = marginsOf(site, accFloor(acc), pos, [o.x, o.y], acc);
  const linked = zLinked(site, acc);
  const net = pipeNetOf(usePipeSite(site));
  const mine = net.paths.filter((p) => p.id.split('>').some((k) => k.replace(/:(in|out)$/, '') === o.id));
  const patchQ = (p: Partial<RabPlumbPoint>) => onSite({ ...site, plumbing: { ...site.plumbing!, points: site.plumbing!.points.map((q) => (q.id === o.id ? { ...q, ...p } : q)) } });
  const move = (dir: 'kiri' | 'kanan' | 'atas' | 'bawah', d0: number, v: number) => {
    const d = Math.max(0, v / 100) - d0;
    const [x, y] = [o.x + (dir === 'kiri' ? d : dir === 'kanan' ? -d : 0), o.y + (dir === 'atas' ? d : dir === 'bawah' ? -d : 0)];
    // Tetap menempel di dindingnya, tanpa dibulatkan ke alat lain.
    const s = snapAcc(site, acc, [x, y], pos, 0);
    onSite(putAcc(site, acc, { ...s, x: Math.abs(s.x - x) < 0.03 ? x : s.x, y: Math.abs(s.y - y) < 0.03 ? y : s.y }));
  };
  return (
    <div className="flex flex-col gap-2 p-1.5" data-testid="pipe-acc-card">
      <Head title={accLabel(acc)} sub={m?.room ?? 'di luar ruangan'} onClose={onClose} />
      <div className="grid grid-cols-2 gap-2">
        {m?.sides.map((s) => (
          <label key={s.dir} className={lbl}>
            Jarak {s.dir} (cm)
            <DraftNumber value={cm(s.d)} decimals={1} disabled={readOnly} onCommit={(v) => move(s.dir, s.d, v)} className={lampField} aria-label={`Jarak ${s.dir} ke dinding (cm)`} data-testid={`acc-${s.dir}`} />
          </label>
        ))}
        {hasZ(acc) && (
          <label className={lbl}>
            Elevasi (cm)
            <DraftNumber value={cm(accZ(site, acc))} decimals={1} allowNegative={!acc.f} disabled={readOnly || linked} onCommit={(v) => (acc.q || v > 0) && onSite(putAcc(site, acc, null, acc.q ? Math.max(elevRange(acc.q)[0], Math.min(elevRange(acc.q)[1], v / 100)) : v / 100))} className={lampField} aria-label="Elevasi (cm)" data-testid="acc-z" />
          </label>
        )}
      </div>
      {acc.q?.kind === 'ROOF_DRAIN' && <RoofDrainFields site={site} q={acc.q} readOnly={readOnly} onSite={onSite} />}
      {acc.q?.kind === 'PIPA_ANGIN' && (
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl}>
            Lantai
            <select className={lampField} disabled={readOnly} value={acc.q.floor} onChange={(e) => patchQ({ floor: Number(e.target.value) })} data-testid="vent-floor">
              {houseOf(site).floors.map((f) => (
                <option key={f} value={f}>
                  {floorName(site, f)}
                </option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Ukuran pipa
            <select className={lampField} disabled={readOnly} value={pointInch(acc.q)} onChange={(e) => patchQ({ inch: e.target.value })} data-testid="vent-inch">
              {['2', '3', '4'].map((k) => (
                <option key={k} value={k}>
                  {INCH_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {acc.q?.kind === 'PIPA_ANGIN' && <p className="text-xs text-slate-500">Seret ujungnya ke mana saja, di denah atau 3D. Pipanya tersambung sendiri dari septictank.</p>}
      {acc.q?.kind === 'SEPTIC' && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="septic-vents">
          {ventsOf(site, acc.q.id).map((v, i) => (
            <button key={v.id} type="button" className={ghost} onClick={() => onSelect(`P|${v.id}`)}>
              Ujung pipa angin {i + 1}
            </button>
          ))}
          {!readOnly && (
            <button
              type="button"
              className={ghost}
              onClick={() => {
                const id = rabUid();
                onSite(addVent(site, acc.q!, id));
                onSelect(`P|${id}`);
              }}
              data-testid="septic-add-vent"
            >
              <Plus size={14} /> Ujung pipa angin
            </button>
          )}
        </div>
      )}
      {acc.q?.kind === 'PIPA_ANGIN' && !readOnly && (
        <button type="button" className={ghost} onClick={() => (onSite(dropPoint(site, acc.q!.id)), onClose())} data-testid="vent-remove">
          <Trash2 size={14} /> Hapus pipa angin
        </button>
      )}
      {linked && <p className="text-xs text-slate-500">Elevasi ikut pengaturan universal di Pemipaan.</p>}
      {mine.map((p) => (
        <p key={p.id} className="rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
          {p.from} <ArrowRight size={12} className="inline text-slate-400" /> {p.to} · <b className="tabular-nums text-slate-900">{m2(p.len)} m</b>
        </p>
      ))}
    </div>
  );
}
