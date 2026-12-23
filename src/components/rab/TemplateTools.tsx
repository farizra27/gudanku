'use client';
/**
 * Template ruangan & rumah: panel daftar (simpan, seret ke denah, ganti nama, hapus) serta kotak penempatan
 * yang bisa diseret di denah 2D dan di 3D setelah template ditempel.
 */
import React from 'react';
import { Check, FlipHorizontal2, Home, LayoutTemplate, PencilLine, RefreshCw, RotateCw, Save, Trash2, X } from 'lucide-react';
import type { RabSiteModel, RabTemplate } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { drawFloor, type Prim } from '@/lib/rab/rabPlan';
import { floorName } from '@/lib/rab/rabFloors';
import { houseTemplateSite, mainFloor, poseBox, poseSite, roomTemplateSite, siteBox, snapPose, TPL_KIND_LABEL, turnPose, type TplPose } from '@/lib/rab/rabTemplate';
import { deleteTemplate, renameTemplate, saveTemplate, updateTemplateSite, useTemplates } from '@/lib/rab/rabTemplateStore';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { btnGhostSm, btnPrimary, btnSecondary } from './RabUi';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
type RenderPrim = (p: Prim, i: number, textScale?: number) => React.ReactNode;

/** Gambar kecil denah template (tanpa teks & dimensi). */
export const TemplateThumb = React.memo(function TemplateThumb({ site, renderPrim, className, exact }: { site: RabSiteModel; renderPrim: RenderPrim; className?: string; /** Pas dengan kotak denahnya (bayangan seret). */ exact?: boolean }) {
  const d = React.useMemo(() => {
    try {
      return drawFloor(site, mainFloor(site), { stairLabel: null });
    } catch {
      return null;
    }
  }, [site]);
  if (!d) return <span className={className} />;
  const b = siteBox(site, exact ? undefined : mainFloor(site));
  if (!b) return <span className={className} />;
  const m = exact ? 0 : Math.max(b.w, b.h) * 0.05 + 0.2;
  return (
    <svg viewBox={`${b.x - m} ${b.y - m} ${b.w + 2 * m} ${b.h + 2 * m}`} className={`${className ?? ''} ${exact ? 'overflow-visible' : ''}`} aria-hidden="true">
      {d.prims.filter((p) => p.k !== 'T').map((p, i) => renderPrim(p, i))}
    </svg>
  );
});

export function TemplatePanel({
  site,
  floor,
  selectedRoomId,
  readOnly,
  toPlan,
  renderPrim,
  userId,
  onPlace,
  onReplace,
}: {
  site: RabSiteModel;
  floor: number;
  selectedRoomId: string | null;
  readOnly?: boolean;
  toPlan?: ToPlan;
  renderPrim: RenderPrim;
  userId?: string | null;
  /** p = titik jatuh di denah; kosong = tengah layar. */
  onPlace: (t: RabTemplate, p?: { x: number; y: number }) => void;
  onReplace: (t: RabTemplate) => void;
}) {
  const rows = useTemplates();
  const [kind, setKind] = React.useState<'ALL' | 'ROOM' | 'HOUSE'>('ALL');
  const [draft, setDraft] = React.useState<{ kind: 'ROOM' | 'HOUSE'; name: string } | null>(null);
  const [edit, setEdit] = React.useState<{ id: string; mode: 'name' | 'del' | 'use' | 'redo'; name: string } | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const room = site.rooms.find((r) => r.id === selectedRoomId) ?? null;
  React.useEffect(() => setDraft((x) => (x?.kind === 'ROOM' ? null : x)), [selectedRoomId]);

  const run = async (job: () => Promise<string>) => {
    try {
      setMsg({ ok: true, text: await job() });
    } catch {
      setMsg({ ok: false, text: 'Template tidak bisa disimpan di perangkat ini. Coba muat ulang halaman, lalu ulangi.' });
    }
    setDraft(null);
    setEdit(null);
  };
  const contentOf = (k: 'ROOM' | 'HOUSE') => (k === 'HOUSE' ? houseTemplateSite(site) : room ? roomTemplateSite(site, room.id) : null);
  const save = () => {
    if (!draft) return;
    const s = contentOf(draft.kind);
    if (s) void run(async () => `Template "${(await saveTemplate(draft.kind, draft.name, s, userId)).name}" tersimpan.`);
  };
  const shown = (rows ?? []).filter((t) => kind === 'ALL' || t.kind === kind);

  return (
    <div className="flex flex-col gap-3" data-testid="tpl-panel">
      {!readOnly && (
        <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-2.5">
          <div className="text-xs font-semibold text-slate-900">Simpan dari proyek ini</div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${btnGhostSm} min-w-0 border border-slate-300 bg-white`} disabled={!room} title={room ? undefined : 'Klik satu ruangan di denah dulu'} onClick={() => room && setDraft({ kind: 'ROOM', name: room.name })} data-testid="tpl-save-room">
              <LayoutTemplate /> <span className="truncate">{room ? room.name : 'Ruangan terpilih'}</span>
            </button>
            <button type="button" className={`${btnGhostSm} min-w-0 border border-slate-300 bg-white`} disabled={!site.rooms.length} onClick={() => setDraft({ kind: 'HOUSE', name: '' })} data-testid="tpl-save-house">
              <Home /> Seluruh denah
            </button>
          </div>
          {!room && <p className="text-xs text-slate-500">Klik satu ruangan di denah untuk menyimpannya sebagai template.</p>}
          {draft && (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-slate-700">
                Nama template {TPL_KIND_LABEL[draft.kind].toLowerCase()}
                <input
                  autoFocus
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={draft.kind === 'HOUSE' ? 'mis. Rumah Tipe 36' : 'mis. Kamar mandi lengkap'}
                  className="w-full rounded-control border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900"
                  data-testid="tpl-name"
                />
              </label>
              <button type="submit" className={btnPrimary} disabled={!draft.name.trim()} data-testid="tpl-save">
                <Save /> Simpan
              </button>
            </form>
          )}
        </div>
      )}
      {msg && (
        <p className={`rounded-control px-2.5 py-1.5 text-xs ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" data-testid="tpl-msg">
          {msg.text}
        </p>
      )}
      <div className="grid grid-cols-3 gap-1 rounded-control bg-slate-200/70 p-1" role="group" aria-label="Jenis template">
        {(['ALL', 'ROOM', 'HOUSE'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded px-2 py-1 text-xs font-semibold ${kind === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`} data-testid={`tpl-kind-${k}`}>
            {k === 'ALL' ? 'Semua' : TPL_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {!readOnly && shown.length > 0 && <p className="text-xs text-slate-500">Seret gambarnya ke denah atau 3D, atau ketuk untuk menaruhnya di tengah layar.</p>}
      {rows && !shown.length && (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500" data-testid="tpl-empty">
          {rows.length ? 'Belum ada template jenis ini.' : 'Belum ada template. Template yang disimpan bisa dipakai di semua proyek.'}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-2">
        {shown.map((t) => {
          const ed = edit?.id === t.id ? edit : null;
          const act = (mode: 'name' | 'del' | 'use' | 'redo') => setEdit(ed?.mode === mode ? null : { id: t.id, mode, name: t.name });
          const ico = (on: boolean) => `grid h-7 w-7 place-items-center rounded-control [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'bg-primary/20 text-slate-900' : 'text-slate-500 hover:bg-slate-100'}`;
          const canRedo = t.kind === 'HOUSE' ? site.rooms.length > 0 : !!room;
          return (
            <li key={t.id} className={`flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-2 shadow-sm ${ed ? 'col-span-2' : ''}`} data-testid="tpl-card" data-name={t.name}>
              <PaletteItem
                toPlan={toPlan}
                disabled={readOnly}
                title={`Seret ${t.name} ke denah`}
                testId="tpl-drag"
                className="grid h-28 w-full cursor-grab place-items-center rounded-control bg-slate-50 disabled:cursor-default"
                size={{ w: t.w, l: t.l }}
                preview={<TemplateThumb site={t.site} renderPrim={renderPrim} className="h-full w-full opacity-70" exact />}
                onTap={() => onPlace(t)}
                onDrop={(p) => onPlace(t, p)}
              >
                <TemplateThumb site={t.site} renderPrim={renderPrim} className="h-28 w-full p-1" />
              </PaletteItem>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900" title={t.name}>{t.name}</div>
                <div className="text-xs tabular-nums text-slate-500">
                  {f2(t.w)} × {f2(t.l)} m{t.kind === 'HOUSE' ? ` · ${t.rooms} ruangan` : ''}
                </div>
              </div>
              {!readOnly && (
                <div className="flex justify-between">
                  <button type="button" className={ico(ed?.mode === 'name')} onClick={() => act('name')} title="Ganti nama" aria-label={`Ganti nama ${t.name}`} data-testid="tpl-rename"><PencilLine /></button>
                  <button type="button" className={`${ico(ed?.mode === 'redo')} disabled:opacity-30`} disabled={!canRedo} onClick={() => act('redo')} title={t.kind === 'HOUSE' ? 'Ganti isi dengan denah sekarang' : 'Ganti isi dengan ruangan terpilih'} aria-label={`Ganti isi ${t.name}`} data-testid="tpl-redo"><RefreshCw /></button>
                  {t.kind === 'HOUSE' && <button type="button" className={ico(ed?.mode === 'use')} onClick={() => act('use')} title="Jadikan denah proyek ini" aria-label={`Jadikan ${t.name} denah proyek ini`} data-testid="tpl-use"><Home /></button>}
                  <button type="button" className={ico(ed?.mode === 'del')} onClick={() => act('del')} title="Hapus" aria-label={`Hapus ${t.name}`} data-testid="tpl-del"><Trash2 /></button>
                </div>
              )}
              {ed?.mode === 'name' && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => (await renameTemplate(t.id, ed.name), 'Nama template diganti.'));
                  }}
                >
                  <input autoFocus value={ed.name} onChange={(e) => setEdit({ ...ed, name: e.target.value })} aria-label="Nama template" className="min-w-0 flex-1 rounded-control border border-slate-300 px-2 py-1 text-sm text-slate-900" data-testid="tpl-rename-input" />
                  <button type="submit" className={btnGhostSm} disabled={!ed.name.trim()} data-testid="tpl-rename-ok"><Check /> Simpan</button>
                </form>
              )}
              {ed && ed.mode !== 'name' && (
                <div className="flex flex-col gap-2 text-xs text-slate-700">
                  <p>
                    {ed.mode === 'del'
                      ? 'Hapus template ini? Proyek yang sudah memakainya tidak berubah.'
                      : ed.mode === 'redo'
                        ? `Ganti isi template dengan ${t.kind === 'HOUSE' ? 'denah proyek ini' : room?.name}? Proyek yang sudah memakainya tidak berubah.`
                        : 'Seluruh denah proyek ini diganti dengan template, termasuk ukuran struktur dan pengaturannya. Bisa dibatalkan dengan Undo.'}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button type="button" className={btnGhostSm} onClick={() => setEdit(null)}>Batal</button>
                    <button
                      type="button"
                      className={btnGhostSm}
                      onClick={() => {
                        if (ed.mode === 'del') void run(async () => (await deleteTemplate(t.id), `Template "${t.name}" dihapus.`));
                        else if (ed.mode === 'redo') {
                          const s = contentOf(t.kind);
                          if (s) void run(async () => (await updateTemplateSite(t.id, s), `Isi template "${t.name}" diperbarui.`));
                        } else {
                          onReplace(t);
                          setEdit(null);
                        }
                      }}
                      data-testid="tpl-confirm"
                    >
                      {ed.mode === 'del' ? <><Trash2 /> Hapus</> : ed.mode === 'redo' ? <><RefreshCw /> Ganti isi</> : <><Home /> Ganti denah</>}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows?.some((t) => t.kind === 'HOUSE') && <p className="text-xs text-slate-500">Rumah yang ditempel memakai nomor lantainya sendiri; ruangan masuk ke {floorName(site, floor)}.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Penempatan
// ---------------------------------------------------------------------------

/** Template yang baru ditempel dan masih bisa digeser / diputar / dicerminkan sebagai satu kesatuan. */
export interface TplPlace {
  t: RabTemplate;
  /** Denah proyek sebelum ditempeli. */
  base: RabSiteModel;
  floor: number;
  pose: TplPose;
  notes: string[];
}

/** Bilah atas: putar, cermin, batal, selesai. */
export function TemplateBar({ place, mobile, onPose, onCancel, onDone }: { place: TplPlace; mobile?: boolean; onPose: (p: TplPose) => void; onCancel: () => void; onDone: () => void }) {
  const { t, pose } = place;
  return (
    <div className={`absolute left-1/2 top-3 z-[37] flex w-max -translate-x-1/2 flex-col gap-1.5 rounded-card border border-sky-300 bg-white p-2 text-xs text-slate-800 shadow-md ${mobile ? 'top-14 max-w-[94%]' : 'max-w-[min(38rem,80%)]'}`} data-testid="tpl-bar">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0">
          <b>{t.name}</b> · seret kotak birunya untuk memindah
        </span>
        <span className="ml-auto flex gap-1.5">
          {t.kind === 'ROOM' && (
            <button type="button" className={btnGhostSm} onClick={() => onPose(turnPose(place.base, place.floor, t, pose))} title="Putar 90°" aria-label="Putar 90°" data-testid="tpl-rot"><RotateCw /></button>
          )}
          <button type="button" className={btnGhostSm} aria-pressed={pose.mirror} onClick={() => onPose({ ...pose, mirror: !pose.mirror })} title="Cermin kiri-kanan" aria-label="Cermin kiri-kanan" data-testid="tpl-mirror"><FlipHorizontal2 /></button>
          <button type="button" className={btnSecondary} onClick={onCancel} data-testid="tpl-cancel"><X /> Batal</button>
          <button type="button" className={btnPrimary} onClick={onDone} data-testid="tpl-done"><Check /> Selesai</button>
        </span>
      </div>
      {place.notes.map((n) => (
        <p key={n} className="rounded bg-amber-50 px-2 py-1 text-amber-800" data-testid="tpl-note">{n}</p>
      ))}
    </div>
  );
}

/** Seret di jendela (mouse & sentuh); dipakai kotak 2D & 3D. */
function useDrag<T>(onMove: (e: PointerEvent, from: T) => void, onUp: () => void, onStop: () => void) {
  const [from, setFrom] = React.useState<T | null>(null);
  const h = React.useRef({ onMove, onUp, onStop });
  h.current = { onMove, onUp, onStop };
  React.useEffect(() => {
    if (!from) return;
    const mv = (e: PointerEvent) => h.current.onMove(e, from);
    const up = () => (h.current.onUp(), setFrom(null));
    const no = () => (h.current.onStop(), setFrom(null));
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', no);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', no);
    };
  }, [from]);
  return setFrom;
}

type FrameProps = { place: TplPlace; floor: number; onPose: (p: TplPose) => void };
/** Lantai yang diperlihatkan bayangannya: ruangan = isi template, rumah = lantai yang sedang dibuka. */
const shadowFloor = (p: TplPlace, floor: number) => (p.t.kind === 'ROOM' ? 1 : floor);

/** Kotak seret di denah 2D (satuan meter, di dalam grup dunia). */
export function TemplateFrame2D({ place, floor, onPose, toWorld, renderPrim }: FrameProps & { toWorld: (x: number, y: number) => { x: number; y: number }; renderPrim: RenderPrim }) {
  const [live, setLive] = React.useState<TplPose | null>(null);
  const liveRef = React.useRef<TplPose | null>(null);
  const put = (p: TplPose | null) => {
    liveRef.current = p;
    setLive(p);
  };
  const start = useDrag<{ x: number; y: number }>(
    (e, a) => {
      const w = toWorld(e.clientX, e.clientY);
      put(snapPose(place.base, place.floor, place.t, { ...place.pose, x: place.pose.x + w.x - a.x, y: place.pose.y + w.y - a.y }));
    },
    () => {
      const p = liveRef.current;
      put(null);
      if (p && (p.x !== place.pose.x || p.y !== place.pose.y)) onPose(p);
    },
    () => put(null)
  );
  const shade = React.useMemo(() => {
    const s = poseSite(place.t.site, place.pose);
    const f = shadowFloor(place, floor);
    return s.rooms.some((r) => (r.floor ?? 1) === f) ? drawFloor(s, f, { stairLabel: null }).prims.filter((p) => p.k !== 'T') : [];
  }, [place, floor]);
  const b = poseBox(place.t, live ?? place.pose);
  // Browser HP mengabaikan touch-action pada bentuk SVG.
  const hit = React.useRef<SVGRectElement>(null);
  React.useEffect(() => {
    const el = hit.current;
    const stop = (e: TouchEvent) => e.preventDefault();
    el?.addEventListener('touchstart', stop, { passive: false });
    return () => el?.removeEventListener('touchstart', stop);
  }, []);
  return (
    <g data-testid="tpl-frame">
      {live && (
        <g transform={`translate(${live.x - place.pose.x} ${live.y - place.pose.y})`} opacity={0.55} pointerEvents="none" data-testid="tpl-shadow">
          {shade.map((p, i) => renderPrim(p, i))}
        </g>
      )}
      <rect
        ref={hit}
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        fill="#0284c7"
        fillOpacity={live ? 0.14 : 0.08}
        stroke="#0284c7"
        strokeWidth={2}
        strokeDasharray="8 5"
        vectorEffect="non-scaling-stroke"
        className="cursor-move"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          start(toWorld(e.clientX, e.clientY));
        }}
        data-testid="tpl-frame-hit"
      />
    </g>
  );
}

/** Kotak seret di 3D: alas template di lantainya. */
export const TemplateFrame3D = React.forwardRef<WallShapeHandle, FrameProps & { base: number; requestDraw: () => void }>(function TemplateFrame3D({ place, base, onPose, requestDraw }, ref) {
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<TplPose | null>(null);
  const liveRef = React.useRef<TplPose | null>(null);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, place]);
  const put = (p: TplPose | null) => {
    liveRef.current = p;
    setLive(p);
  };
  const start = useDrag<Pt>(
    (e, a) => {
      const w = cam && rayFloor(cam, e.clientX, e.clientY, base);
      if (w) put(snapPose(place.base, place.floor, place.t, { ...place.pose, x: place.pose.x + w[0] - a[0], y: place.pose.y + w[1] - a[1] }));
    },
    () => {
      const p = liveRef.current;
      put(null);
      if (p && (p.x !== place.pose.x || p.y !== place.pose.y)) onPose(p);
    },
    () => put(null)
  );
  // Browser HP mengabaikan touch-action pada bentuk SVG.
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const b = poseBox(place.t, live ?? place.pose);
  const at = (x: number, y: number) => cam?.project(x, y, base + 0.02) ?? null;
  const c = [at(b.x, b.y), at(b.x + b.w, b.y), at(b.x + b.w, b.y + b.h), at(b.x, b.y + b.h)];
  const m = at(b.x + b.w / 2, b.y + b.h / 2);
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const w = cam && rayFloor(cam, e.clientX, e.clientY, base);
    if (w) start(w);
  };
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-[12] h-full w-full" data-testid="tpl-frame-3d">
      {c.every(Boolean) && <polygon points={c.map((p) => p!.join(',')).join(' ')} fill="#0284c7" fillOpacity={live ? 0.3 : 0.12} stroke="#0284c7" strokeWidth={2} strokeDasharray="8 5" />}
      {m && (
        <g className="pointer-events-auto cursor-move" onPointerDown={down} data-testid="tpl-move-3d">
          <circle cx={m[0]} cy={m[1]} r={22} fill="#0284c7" stroke="#fff" strokeWidth={3} />
          <path d={`M${m[0]} ${m[1] - 13}v26M${m[0] - 13} ${m[1]}h26M${m[0] - 4} ${m[1] - 9}l4 -4l4 4M${m[0] - 4} ${m[1] + 9}l4 4l4 -4M${m[0] - 9} ${m[1] - 4}l-4 4l4 4M${m[0] + 9} ${m[1] - 4}l4 4l-4 4`} stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
        </g>
      )}
    </svg>
  );
});

/** Titik di lantai setinggi z di bawah kursor (3D). */
export function rayFloor(cam: WallCam, cx: number, cy: number, z: number): Pt | null {
  const r = cam.ray(cx, cy);
  if (Math.abs(r.d[2]) < 0.02) return null;
  const t = (z - r.o[2]) / r.d[2];
  return t > 0 && t < 400 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
}
