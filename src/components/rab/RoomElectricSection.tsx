'use client';
/**
 * Update 22 Des: tab Kelistrikan (Edit Ruangan). Pratinjau 2D (lampu bisa diseret) & 3D (putar/zoom), jumlah, tata letak,
 * jenis lampu, dan lampu tempel di topian. Bagian Saklar & MCB: saklar, stopkontak, Rumah MCB, meteran & jalur kabel.
 */
import dynamic from 'next/dynamic';
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { drawFloor, drawWallT, floorKey, roomPolyOf } from '@/lib/rab/rabPlan';
import { LAMP_META, LAMP_TYPES, fromFrame, lampFrame, lampLayout, roomLamps, topianLampKey, topianLamps, toFrame } from '@/lib/rab/rabLamp';
import { addLampGroup, topianOpenings } from '@/lib/rab/rabLampEdit';
import { buildModel3, type Item3, type P3 } from '@/lib/rab/rab3d';
import { sideFromTo, type Pt } from '@/lib/rab/rabGeom';
import { topianGeom } from '@/lib/rab/rabTopian';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { LampGroupCard, TopianLampControls, lampChip } from './LampCards';
import { LampLayer } from './LampLayer';
import { AddElecButtons, DeviceCard } from './ElecCards';
import { ElecLayer, WallElevation } from './ElecLayer';
import { PanelEditPage } from './PanelEditPage';
import { allElec, deviceLabel, elecIssues, unitOf } from '@/lib/rab/rabElec';
import { addDevice } from '@/lib/rab/rabElecEdit';
import { cablePrims, cablesOf } from '@/lib/rab/rabCable';
import { cableItems } from '@/lib/rab/rab3dElec';
import { LedStripSection } from './LedStripSection';
import { ledPrims } from '@/lib/rab/rabLed';
import { renderPrim } from './PlanFullscreenEditor';

const Mini3D = dynamic(() => import('./Mini3D').then((m) => m.Mini3D), { ssr: false, loading: () => <div className="grid h-64 place-items-center text-xs text-slate-500">Memuat 3D…</div> });

const seg = (on: boolean) => `min-h-[32px] flex-1 rounded-full px-3 text-xs font-bold ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`;
const cmText = (m: number) => `${(Math.round(m * 1000) / 10).toLocaleString('id-ID')}`;

/** Garis ukur margin & spacing satu kelompok (posisi lampu sebenarnya), di bingkai lampu. */
function dims(L: ReturnType<typeof lampLayout>, f: ReturnType<typeof lampFrame>, pts: Pt[]): { a: Pt; b: Pt; at: Pt; text: string; rot: number }[] {
  const q = pts.map((p) => toFrame(f, p));
  const out: { a: Pt; b: Pt; at: Pt; text: string; rot: number }[] = [];
  const axis = (k: 0 | 1, row: Pt[], fix: number) => {
    const [lo, hi] = k === 0 ? [f.x0, f.x1] : [f.y0, f.y1];
    const v = [lo, ...[...new Set(row.map((p) => Math.round(p[k] * 1000) / 1000))].sort((a, b) => a - b), hi];
    for (let i = 1; i < v.length; i++) {
      if (v[i] - v[i - 1] < 0.02) continue;
      const mk = (t: number): Pt => fromFrame(f, k === 0 ? [t, fix] : [fix, t]);
      let rot = ((f.ang + (k === 1 ? Math.PI / 2 : 0)) * 180) / Math.PI;
      if (rot > 89.9) rot -= 180;
      out.push({ a: mk(v[i - 1]), b: mk(v[i]), at: mk((v[i] + v[i - 1]) / 2), text: cmText(v[i] - v[i - 1]), rot });
    }
  };
  // Baris pertama untuk arah barisan; kolom lampu pertama untuk arah tegaknya.
  const kA = L.axis === 'X' ? 0 : 1;
  const kB = kA === 0 ? 1 : 0;
  const first = q[0];
  axis(kA, q.filter((p) => Math.abs(p[kB] - first[kB]) < 0.02), first[kB]);
  axis(kB, q.filter((p) => Math.abs(p[kA] - first[kA]) < 0.02), first[kA]);
  return out;
}

export function RoomElectricSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (next: RabSiteModel) => void }) {
  const [mode, setMode] = useState<'2D' | 'WALL' | '3D'>('2D');
  const [part, setPart] = useState<'LAMP' | 'ELEC'>('LAMP');
  const [elecSel, setElecSel] = useState<string | null>(null);
  const [panelPage, setPanelPage] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [newType, setNewType] = useState<RabLampType>('DOWNLIGHT_TANAM');
  const svg = React.useRef<SVGSVGElement>(null);
  const floor = floorKey(r);
  const dr = useMemo(() => drawFloor(site, floor, { stairLabel: null }), [site, floor]);
  const rc = dr.pos.get(r.id);
  const groups = r.lamps || [];
  const tops = useMemo(() => topianOpenings(site, r.id, dr.pos), [site, r.id, dr.pos]);
  const model = useMemo(() => (mode === '3D' ? buildModel3(site) : null), [mode, site]);
  const poly = useMemo(() => (rc ? roomPolyOf(r, rc) : []), [r, rc]);

  const devices = useMemo(() => allElec(site, floor, dr.pos), [site, floor, dr.pos]);
  const mine = devices.filter((p) => p.room.id === r.id);
  const selDev = mine.find((p) => p.d.id === elecSel) ?? mine[0] ?? null;
  const issues = useMemo(() => elecIssues(site, dr.pos), [site, dr.pos]);
  // Kabel: milik alat terpilih (atau semua yang lewat bila belum ada alat).
  const cables = useMemo(() => {
    const all = cablesOf(site);
    const own = selDev ? all.filter((c) => c.sw === selDev.d.id || c.panel === selDev.d.id || c.ends.includes(selDev.d.id)) : [];
    return new Set((own.length ? own : all).map((c) => c.id));
  }, [site, selDev]);

  const items = useMemo<Item3[]>(() => {
    if (!model || !poly.length) return [];
    const z = model.base.get(floor) ?? 0;
    const h = model.height.get(floor) ?? 3;
    const t = drawWallT(site);
    const topKeys = new Set(tops.map((o) => topianGeom(site, o, dr.pos)?.pts[0].join()));
    const ghost = (solid: Item3['solid']): Item3 => ({ kind: 'WALL', floor, solid, color: '#94a3b8', ghost: true });
    return [
      ...(part === 'ELEC' ? cableItems(cablesOf(site).filter((c) => cables.has(c.id)), floor) : []),
      ...model.items.filter((i) => (i.roomId === r.id && ((i.kind === 'FLOOR' && i.floor === floor) || i.kind === 'LAMP' || i.kind === 'ELEC' || (i.kind === 'CEIL' && part === 'LAMP'))) || (i.kind === 'TOPIAN' && i.floor === floor && i.solid.type === 'prism' && topKeys.has(i.solid.poly[0].join()))),
      ...r.sides.flatMap((s, i) => {
        const [a, b] = sideFromTo(poly.length, i);
        return s === 'TERBUKA' || !poly[a] || !poly[b] ? [] : [ghost({ type: 'box', p0: poly[a], p1: poly[b], t, z0: z, z1: z + h })];
      }),
    ];
  }, [model, poly, site, r, floor, tops, dr.pos, part, cables]);

  if (!rc) return null;
  const f = lampFrame(r, poly, drawWallT(site));
  const lamps = [...roomLamps(site, r, rc), ...tops.flatMap((o) => topianLamps(site, o, dr.pos))];
  const selLamp = lamps.find((l) => l.key === sel) ?? null;
  const gid = selLamp?.gid ?? groups[0]?.id;
  const selGroup = groups.find((g) => g.id === gid) ?? null;
  const total = lamps.length;

  const elec = part === 'ELEC';
  // Alat terpilih yang kabelnya ke ruangan lain: denah diperluas sampai semua ujung kabelnya terlihat.
  const reach = elec && selDev ? cablesOf(site).filter((c) => cables.has(c.id)).flatMap((c) => c.segs.filter((s) => s.floor === floor).flatMap((s) => [s.a, s.b])) : [];
  const xs = [...poly.map((p) => p[0]), ...lamps.map((l) => l.x), ...reach.map((p) => p[0])];
  const ys = [...poly.map((p) => p[1]), ...lamps.map((l) => l.y), ...reach.map((p) => p[1])];
  const pad = 0.45;
  const vb = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
  // Skala teks & pegangan mengikuti kotak 340 × 256 px.
  const px = Math.max(vb.w / 340, vb.h / 256);
  const k = px * 75;
  const toWorld = (cx: number, cy: number) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const c: Pt = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2];
  const mid = fromFrame(f, c);
  const z0 = model?.base.get(floor) ?? 0;
  const h0 = model?.height.get(floor) ?? 3;
  const R = Math.max(vb.w, vb.h, h0);
  const view = { from: [mid[0] + R * 0.4, mid[1] + R * 0.95, z0 + h0 * 0.12] as P3, to: [mid[0], mid[1], z0 + h0 * 0.68] as P3 };
  const sides = roomSideLabels(r, site);

  return (
    <div className="flex flex-col gap-2" data-testid="room-electric">
      <div className="flex rounded-full bg-slate-200/70 p-0.5" role="tablist" aria-label="Bagian kelistrikan">
        <button type="button" role="tab" aria-selected={!elec} className={seg(!elec)} onClick={() => { setPart('LAMP'); if (mode === 'WALL') setMode('2D'); }} data-testid="elec-part-LAMP">
          Lampu
        </button>
        <button type="button" role="tab" aria-selected={elec} className={seg(elec)} onClick={() => setPart('ELEC')} data-testid="elec-part-ELEC">
          Saklar, Stopkontak &amp; MCB
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-800">
          {elec ? (
            <>
              Alat listrik <span className="font-medium text-slate-500" data-testid="elec-total">· {mine.length} buah</span>
            </>
          ) : (
            <>
              Lampu <span className="font-medium text-slate-500" data-testid="lamp-total">· {total} titik</span>
            </>
          )}
        </p>
        <div className={`flex rounded-full bg-slate-200/70 p-0.5 ${elec ? 'w-52' : 'w-36'}`} role="tablist" aria-label="Tampilan">
          {(elec ? (['2D', 'WALL', '3D'] as const) : (['2D', '3D'] as const)).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} disabled={m === 'WALL' && !selDev} className={`${seg(mode === m)} disabled:opacity-40`} onClick={() => setMode(m)} data-testid={`lamp-view-${m}`}>
              {m === 'WALL' ? 'Dinding' : m}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-control border border-slate-200 bg-white">
        {mode === '3D' ? (
          <Mini3D items={items} view={view} viewKey={`${r.id}|${r.length}|${r.width}`} className="h-64 w-full" onPick={(it) => (it.lamp ? setSel(it.lamp) : it.elec && setElecSel(it.elec))} />
        ) : mode === 'WALL' && selDev ? (
          <WallElevation site={site} sel={selDev} items={devices} pos={dr.pos} readOnly={readOnly} onSelect={setElecSel} onSite={onSite} className="block h-64 w-full" />
        ) : (
          <svg ref={svg} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block h-64 w-full touch-none select-none" data-testid="lamp-plan">
            <polygon points={poly.map((q) => q.join(',')).join(' ')} fill="#fffbeb" pointerEvents="none" />
            <g opacity={0.5} pointerEvents="none">
              {dr.prims.filter((p) => p.layer === 'DINDING' || p.layer === 'PINTU' || p.layer === 'JENDELA' || p.layer === 'TOPIAN' || (elec && p.layer === 'LISTRIK')).map((p, i) => renderPrim(p, i))}
            </g>
            {!elec && <g pointerEvents="none" data-testid="led-plan">{ledPrims(site, floor, r.id).map((p, i) => renderPrim(p, i))}</g>}
            {elec && <g pointerEvents="none" data-testid="elec-cables">{cablePrims(site, floor, (c) => cables.has(c.id)).map((p, i) => renderPrim(p, i))}</g>}
            {!elec &&
              selGroup &&
              !selLamp?.op &&
              dims(lampLayout(selGroup, f), f, lamps.filter((l) => l.gid === selGroup.id).map((l) => [l.x, l.y])).map((d, i) => (
                <g key={i} pointerEvents="none" data-testid="lamp-dim">
                  <line x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke="#0284c7" strokeWidth={px} />
                  <text transform={`translate(${d.at[0]} ${d.at[1]}) rotate(${d.rot})`} y={-3 * px} fontSize={10.5 * px} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke">
                    {d.text}
                  </text>
                </g>
              ))}
            <LampLayer site={site} lamps={lamps} pos={dr.pos} toWorld={toWorld} k={k} selected={elec ? null : sel} readOnly={readOnly} disabled={elec} symbols renderSymbol={(p, i) => renderPrim(p, i)} onSelect={(l) => setSel(l.key)} onSite={onSite} />
            <ElecLayer site={site} items={mine} pos={dr.pos} toWorld={toWorld} k={k} selected={elec ? (selDev?.d.id ?? null) : null} readOnly={readOnly} disabled={!elec} symbols renderSymbol={(p, i) => renderPrim(p, i)} onSelect={(p) => setElecSel(p.d.id)} onSite={onSite} />
          </svg>
        )}
      </div>
      <p className="text-xs text-slate-500">
        {mode === '3D'
          ? 'Seret untuk memutar, scroll/cubit untuk zoom.'
          : elec
            ? mode === 'WALL'
              ? 'Seret alat kiri-kanan dan naik-turun. Ukuran dalam cm.'
              : mine.length
                ? 'Seret alat menyusuri dinding. Garis berwarna = kabel alat terpilih (warna MCB-nya), menyusuri dinding & balok.'
                : 'Belum ada alat listrik di ruangan ini.'
            : total
              ? 'Seret lampu untuk menggeser (Shift = satu kelompok). Ukuran dalam cm.'
              : 'Belum ada lampu di ruangan ini.'}
      </p>

      {elec && (
        <>
          {issues.map((x, i) => (
            <p key={i} className="rounded-control bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-900" data-testid="elec-issue">
              {x.text}
            </p>
          ))}
          {mine.length > 1 && (
            <div className="flex flex-wrap gap-1.5" data-testid="elec-list">
              {mine.map((p) => (
                <button key={p.d.id} type="button" className={`${lampChip} ${selDev?.d.id === p.d.id ? '!border-amber-400 !bg-amber-50' : ''}`} aria-pressed={selDev?.d.id === p.d.id} onClick={() => setElecSel(p.d.id)}>
                  {deviceLabel(p.d)}
                </button>
              ))}
            </div>
          )}
          {selDev && <DeviceCard key={selDev.d.id} site={site} p={selDev} pos={dr.pos} readOnly={readOnly} onSite={onSite} onOpenPanel={setPanelPage} />}
          {!readOnly && (
            <AddElecButtons
              hasPanel={devices.some((p) => p.d.kind === 'PANEL' && unitOf(p.room) === unitOf(r))}
              hasMeter={site.rooms.some((x) => unitOf(x) === unitOf(r) && x.elec?.some((d) => d.kind === 'METER'))}
              onAdd={(kind, use) => {
                const a = addDevice(site, r.id, kind, use ? { use } : {}, dr.pos);
                if (!a) return;
                setElecSel(a.id);
                onSite(a.site);
              }}
            />
          )}
        </>
      )}
      {panelPage && <PanelEditPage site={site} id={panelPage} readOnly={readOnly} onSite={onSite} onClose={() => setPanelPage(null)} />}
      {!elec && (
        <>
      {groups.map((g, i) => (
        <LampGroupCard key={g.id} site={site} room={r} rc={rc} group={g} title={`Lampu ${i + 1} · ${LAMP_META[g.type].label}`} readOnly={readOnly} active={groups.length > 1 && selGroup?.id === g.id} onSite={onSite} />
      ))}
      {!readOnly && (
        <div className="flex gap-1.5">
          <select className="h-9 min-w-0 flex-1 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900" value={newType} onChange={(e) => setNewType(e.target.value as RabLampType)} aria-label="Jenis lampu baru" data-testid="lamp-new-type">
            {LAMP_TYPES.map((t) => (
              <option key={t} value={t}>
                {LAMP_META[t].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`${lampChip} shrink-0`}
            data-testid="lamp-add"
            onClick={() => {
              const a = addLampGroup(site, r.id, newType);
              setSel(`${r.id}|${a.id}#0`);
              onSite(a.site);
            }}
          >
            <Plus /> Tambah lampu
          </button>
        </div>
      )}

      <LedStripSection site={site} room={r} rc={rc} pos={dr.pos} readOnly={readOnly} onSite={onSite} />

      {tops.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-slate-200 pt-2">
          <p className="text-xs font-bold text-slate-800">Lampu Topian</p>
          {tops.map((o) => (
            <div key={topianLampKey(o)} className="flex flex-col gap-1.5 rounded-control bg-slate-50 p-2" data-testid="topian-lamp-row">
              <p className="text-xs font-semibold text-slate-700">
                {o.type.code} <span className="font-medium text-slate-500">· {sides[o.side] ?? ''}</span>
              </p>
              <TopianLampControls site={site} op={o} pos={dr.pos} readOnly={readOnly} onSite={onSite} />
            </div>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
