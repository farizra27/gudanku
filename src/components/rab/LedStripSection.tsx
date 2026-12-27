'use client';
/** Update 22 Des malam #2 (Batch 3): pengaturan LED strip putih & RGB di Edit Ruangan › Kelistrikan › Lampu. */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { RabLedPlace, RabLedStrip, RabRoom, RabSiteModel } from '@/types/rab';
import { roomPolyOf, type Rect } from '@/lib/rab/rabPlan';
import { CEIL_KIND_LABEL, hasCeilLevels } from '@/lib/rab/rabCeilLevels';
import { addLed, LED_GAP, LED_PLACE_LABEL, LED_RGB, LED_WATT, ledColor, ledGap, ledKelvin, ledLines, ledName, ledSpan, ledsOf, ledWatt, moveLed, patchLed } from '@/lib/rab/rabLed';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { sideHoles } from '@/lib/rab/rabElecEdit';
import { parentKelvin, parentWatt } from '@/lib/rab/rabUniversal';
import { KelvinControl } from './LampLightControls';
import { lampChip, lampField } from './LampCards';
import { LinkRow } from './UniversalControls';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const seg = (on: boolean) => `min-h-[32px] flex-1 rounded-full px-3 text-xs font-bold ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`;
const PLACES = Object.keys(LED_PLACE_LABEL) as RabLedPlace[];
const SWATCH = ['#ff2d2d', '#ff8a00', '#ffd400', '#22e06b', '#22d3ee', '#2563ff', '#a855f7', '#ff4fd8'];
const nf = (v: number, d = 2) => v.toLocaleString('id-ID', { maximumFractionDigits: d });
const cm = (m: number) => Math.round(m * 1000) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function LedStripSection({ site, room: r, rc, pos, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; rc: Rect; pos: Map<string, Rect>; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const list = r.leds || [];
  return (
    <div className="flex flex-col gap-2 border-t border-slate-200 pt-2" data-testid="led-section">
      <p className="text-xs font-bold text-slate-800">LED Strip</p>
      {!list.length && <p className="text-xs text-slate-500">Garis cahaya di tepi plafon atau di dinding, dihitung per meter.</p>}
      {list.map((l, i) => (
        <LedCard key={l.id} site={site} room={r} rc={rc} pos={pos} led={l} no={list.length > 1 ? i + 1 : 0} readOnly={readOnly} onSite={onSite} />
      ))}
      {!readOnly && (
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={`${lampChip} justify-center`} onClick={() => onSite(addLed(site, r.id, false))} data-testid="led-add-white">
            <Plus /> LED putih
          </button>
          <button type="button" className={`${lampChip} justify-center`} onClick={() => onSite(addLed(site, r.id, true))} data-testid="led-add-rgb">
            <Plus /> LED RGB
          </button>
        </div>
      )}
    </div>
  );
}

function LedCard({ site, room: r, rc, pos, led: l, no, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; rc: Rect; pos: Map<string, Rect>; led: RabLedStrip; no: number; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const placed = ledsOf(site).find((p) => p.led.id === l.id && p.room.id === r.id);
  const put = (p: Partial<RabLedStrip>) => onSite(patchLed(site, r.id, l.id, p));
  const names = roomSideLabels(r, site);
  const wall = l.place === 'WALL_H' || l.place === 'WALL_V';
  const span = wall ? ledSpan(site, r, l, roomPolyOf(r, rc)) : null;
  const levels = hasCeilLevels(site, r) ? r.ceil_levels! : [];
  const solid = r.sides.map((s, i) => ({ i, on: s !== 'TERBUKA' })).filter((x) => x.on).map((x) => x.i);
  const picked = l.sides ?? solid;
  const len = placed?.len ?? 0;
  return (
    <div className="flex flex-col gap-2 rounded-control bg-slate-50 p-2" data-testid="led-card">
      <div className="flex items-center gap-2">
        <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ background: ledColor(l, site) }} aria-hidden />
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
          {ledName(l)}
          {no ? ` ${no}` : ''}{' '}
          <span className="font-medium text-slate-500" data-testid="led-len">
            · {nf(len)} m · {nf(len * ledWatt(l, site), 0)} W
          </span>
        </p>
        {!readOnly && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label={`Hapus ${ledName(l)}`} title="Hapus LED strip" onClick={() => onSite(patchLed(site, r.id, l.id, null))} data-testid="led-del">
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <label className={lbl}>
        Letak
        <select className={lampField} disabled={readOnly} value={l.place} onChange={(e) => onSite(moveLed(site, r, l, e.target.value as RabLedPlace))} data-testid="led-place">
          {PLACES.map((p) => (
            <option key={p} value={p} disabled={p === 'LEVEL' && !levels.length}>
              {LED_PLACE_LABEL[p]}
              {p === 'LEVEL' && !levels.length ? ' (buat plafon bertingkat dulu)' : ''}
            </option>
          ))}
        </select>
      </label>
      {l.place === 'LEVEL' && (
        <label className={lbl}>
          Level
          <select className={lampField} disabled={readOnly} value={levels.some((x) => x.id === l.level) ? l.level : ''} onChange={(e) => put({ level: e.target.value })} data-testid="led-level">
            {!levels.some((x) => x.id === l.level) && <option value="">Pilih level…</option>}
            {levels.map((x, i) => (
              <option key={x.id} value={x.id}>
                Level {i + 2} · {CEIL_KIND_LABEL[x.kind]}
              </option>
            ))}
          </select>
        </label>
      )}
      {l.place === 'WALL_TOP' && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Dinding yang dipasangi</span>
          <div className="flex flex-wrap gap-1.5">
            {solid.map((i) => {
              const on = picked.includes(i);
              const next = on ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b);
              return (
                <button key={i} type="button" disabled={readOnly} aria-pressed={on} className={`${lampChip} ${on ? '!border-amber-400 !bg-amber-50' : ''}`} onClick={() => put({ sides: next.length === solid.length ? undefined : next })} data-testid="led-side-chip">
                  {names[i]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {wall && span && (
        <>
          <label className={lbl}>
            Dinding
            <select className={lampField} disabled={readOnly} value={l.side ?? 0} onChange={(e) => put({ side: Number(e.target.value), off: undefined, len: undefined })} data-testid="led-side">
              {names.map((nm, i) => (
                <option key={i} value={i} disabled={r.sides[i] === 'TERBUKA'}>
                  {nm}
                </option>
              ))}
            </select>
          </label>
          <LedWall site={site} room={r} pos={pos} led={l} span={span} color={ledColor(l, site)} readOnly={readOnly} onPut={put} />
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              {l.place === 'WALL_V' ? 'Tinggi garis (cm)' : 'Panjang (cm)'}
              <DraftNumber value={cm(span.len)} decimals={1} disabled={readOnly} onCommit={(v) => put({ len: v > 0 ? v / 100 : undefined })} className={lampField} aria-label="Panjang LED strip (cm)" data-testid="led-size" />
            </label>
            <label className={lbl}>
              {l.place === 'WALL_V' ? 'Ujung bawah dari lantai (cm)' : 'Elevasi dari lantai (cm)'}
              <DraftNumber value={cm(span.z)} decimals={1} disabled={readOnly} onCommit={(v) => put({ z: Math.max(0, v / 100) })} className={lampField} aria-label="Elevasi LED strip (cm)" data-testid="led-z" />
            </label>
            {l.place === 'WALL_V' && (
              <>
                <label className={lbl}>
                  Jumlah garis
                  <DraftNumber value={ledLines(l)} decimals={0} disabled={readOnly} onCommit={(v) => put({ n: Math.max(1, Math.round(v)), off: undefined })} className={lampField} aria-label="Jumlah garis LED" data-testid="led-n" />
                </label>
                <label className={lbl}>
                  Jarak antar-garis (cm)
                  <DraftNumber value={cm(ledGap(l))} decimals={1} disabled={readOnly || ledLines(l) < 2} onCommit={(v) => put({ gap: v > 0 ? v / 100 : LED_GAP, off: undefined })} className={lampField} aria-label="Jarak antar-garis LED (cm)" data-testid="led-gap" />
                </label>
              </>
            )}
            {l.place === 'WALL_H' && (
              <label className={lbl}>
                Arah cahaya
                <select className={lampField} disabled={readOnly} value={l.up ? 'UP' : 'DOWN'} onChange={(e) => put({ up: e.target.value === 'UP' ? true : undefined })} data-testid="led-dir">
                  <option value="DOWN">Ke bawah</option>
                  <option value="UP">Ke atas</option>
                </select>
              </label>
            )}
          </div>
        </>
      )}
      {len < 0.01 && <p className="rounded-control bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-900">Strip ini belum punya jalur. Pilih level atau dinding yang dipasangi.</p>}
      <LedLook site={site} led={l} readOnly={readOnly} onPut={put} />
    </div>
  );
}

/** Cahaya: putih / RGB, warna, Kelvin & daya per meter (dipakai juga oleh panel kisi & rak). */
export function LedLook({ site, led: l, readOnly, onPut: put }: { site: RabSiteModel; led: RabLedStrip; readOnly?: boolean; onPut: (p: Partial<RabLedStrip>) => void }) {
  const linked = parentKelvin(site, l) != null;
  const wLinked = parentWatt(site, l, 'LED') != null;
  return (
    <>
      <div className="flex rounded-full bg-slate-200/70 p-0.5" role="radiogroup" aria-label="Jenis LED">
        <button type="button" role="radio" aria-checked={!l.rgb} disabled={readOnly} className={seg(!l.rgb)} onClick={() => l.rgb && put({ rgb: undefined })} data-testid="led-white">
          Putih
        </button>
        <button type="button" role="radio" aria-checked={!!l.rgb} disabled={readOnly} className={seg(!!l.rgb)} onClick={() => !l.rgb && put({ rgb: LED_RGB })} data-testid="led-rgb">
          RGB
        </button>
      </div>
      {l.rgb ? (
        <>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Warna LED">
            {SWATCH.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={l.rgb === c} aria-label={`Warna ${c}`} disabled={readOnly} className={`h-8 w-8 rounded-full border-2 ${l.rgb === c ? 'border-slate-900' : 'border-white shadow'}`} style={{ background: c }} onClick={() => put({ rgb: c })} data-testid="led-swatch" />
            ))}
          </div>
          <ColorField value={l.rgb} placeholder={LED_RGB} label="Warna LED RGB" disabled={readOnly} onChange={(hex) => put({ rgb: hex ?? LED_RGB })} testId="led-color" />
        </>
      ) : (
        <>
          {site.universal?.kelvin != null && <LinkRow linked={linked} readOnly={readOnly} text={linked ? 'Ikut Lighting universal' : 'Diatur sendiri'} onChange={(v) => put(v ? { kelvin_free: undefined } : { kelvin_free: true, kelvin: ledKelvin(l, site) })} testId="led-link" />}
          <KelvinControl value={ledKelvin(l, site)} disabled={readOnly || linked} onChange={(k) => put({ kelvin: k })} />
        </>
      )}
      {site.universal?.watt?.LED != null && (
        <LinkRow linked={wLinked} readOnly={readOnly} text={wLinked ? 'Ikut watt universal' : 'Watt diatur sendiri'} onChange={(v) => put(v ? { watt_free: undefined } : { watt_free: true, watt: ledWatt(l, site) })} testId="led-watt-link" />
      )}
      <label className={lbl}>
        Daya per meter (W)
        <DraftNumber value={ledWatt(l, site)} decimals={1} disabled={readOnly || wLinked} onCommit={(v) => put({ watt: v > 0 && v !== LED_WATT ? v : undefined })} className={lampField} aria-label="Daya LED per meter (W)" data-testid="led-watt" />
      </label>
    </>
  );
}

type Grab = 'MOVE' | 'A' | 'B';

/** Dinding tampak depan: badan strip digeser, kedua ujungnya ditarik untuk mengubah panjang. */
function LedWall({ site, room: r, pos, led: l, span: s, color, readOnly, onPut }: { site: RabSiteModel; room: RabRoom; pos: Map<string, Rect>; led: RabLedStrip; span: NonNullable<ReturnType<typeof ledSpan>>; color: string; readOnly?: boolean; onPut: (p: Partial<RabLedStrip>) => void }) {
  const svg = React.useRef<SVGSVGElement>(null);
  const [live, setLiveRaw] = React.useState<{ off: number; z: number; len: number } | null>(null);
  const drag = React.useRef<{ g: Grab; at: [number, number]; from: { off: number; z: number; len: number }; cur: { off: number; z: number; len: number }; moved: boolean } | null>(null);
  const holes = React.useMemo(() => sideHoles(site, r, l.side ?? 0, pos), [site, r, l.side, pos]);
  const V = l.place === 'WALL_V';
  const [n, gap] = [ledLines(l), ledGap(l)];
  const L = s.f.len;
  const H = s.H;
  // Dilihat dari dalam ruangan: arah A→B dibalik bila berlawanan dengan kiri→kanan.
  const flip = s.f.d[0] * s.f.n[1] - s.f.d[1] * s.f.n[0] < 0;
  const X = (o: number) => (flip ? L - o : o);
  const px = Math.max((L + 0.5) / 340, (H + 0.5) / 200);
  const vb = [L / 2 - 170 * px, H / 2 - 100 * px, 340 * px, 200 * px];
  const cur = live ?? { off: s.off, z: s.z, len: s.len };
  const at = (e: React.PointerEvent): [number, number] => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [X(p.x), H - p.y];
  };
  const snap = (v: number, marks: number[]) => marks.find((m) => Math.abs(m - v) < 6 * px) ?? Math.round(v / 0.05) * 0.05;
  const lim = (v: number, a: number, b: number) => r3(Math.max(a, Math.min(Math.max(a, b), v)));
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const q = at(e);
    const [dx, dz] = [q[0] - d.at[0], q[1] - d.at[1]];
    if (!d.moved && Math.hypot(dx, dz) < 3 * px) return;
    d.moved = true;
    const f = d.from;
    if (V) {
      const w = (n - 1) * gap;
      if (d.g === 'MOVE') d.cur = { ...f, off: lim(snap(f.off + dx, [s.s0, (L - w) / 2, s.s1 - w]), s.s0, s.s1 - w), z: lim(snap(f.z + dz, [0, H - f.len]), 0, H - f.len) };
      else if (d.g === 'A') {
        const z = lim(snap(f.z + dz, [0]), 0, f.z + f.len - 0.1);
        d.cur = { ...f, z, len: r3(f.z + f.len - z) };
      } else d.cur = { ...f, len: lim(snap(f.z + f.len + dz, [H]) - f.z, 0.1, H - f.z) };
    } else if (d.g === 'MOVE') d.cur = { ...f, off: lim(snap(f.off + dx, [s.s0, (L - f.len) / 2, s.s1 - f.len]), s.s0, s.s1 - f.len), z: lim(snap(f.z + dz, []), 0, H - 0.01) };
    else if (d.g === 'A') {
      const o = lim(snap(f.off + dx, [s.s0]), s.s0, f.off + f.len - 0.05);
      d.cur = { ...f, off: o, len: r3(f.off + f.len - o) };
    } else d.cur = { ...f, len: lim(snap(f.off + f.len + dx, [s.s1]) - f.off, 0.05, s.s1 - f.off) };
    setLiveRaw(d.cur);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setLiveRaw(null);
    if (d?.moved) onPut({ off: r3(d.cur.off), z: r3(d.cur.z), len: r3(d.cur.len) });
  };
  const grab = (g: Grab) =>
    readOnly
      ? {}
      : {
          'data-grab': g,
          'data-testid': `led-grab-${g}`,
          onPointerDown: (e: React.PointerEvent) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            try {
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            } catch {
              /* sentuhan tiruan tidak bisa ditangkap */
            }
            const v = { off: s.off, z: s.z, len: s.len };
            drag.current = { g, at: at(e), from: v, cur: v, moved: false };
          },
          onPointerMove: move,
          onPointerUp: up,
          onPointerCancel: () => {
            drag.current = null;
            setLiveRaw(null);
          },
        };
  // HP: gulir halaman tidak boleh merebut seretan.
  React.useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const stop = (e: TouchEvent) => (e.target as Element)?.getAttribute?.('data-grab') && e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const lines: [number, number, number, number][] = V
    ? Array.from({ length: n }, (_, i) => cur.off + i * gap).filter((o) => o <= s.s1 + 0.001).map((o) => [X(o), H - cur.z, X(o), H - cur.z - cur.len])
    : [[X(cur.off), H - cur.z, X(cur.off + cur.len), H - cur.z]];
  const ends = lines[0];
  const text = (x: number, y: number, t: string, a: 'middle' | 'start' = 'middle') => (
    <text x={x} y={y} fontSize={10.5 * px} fontWeight={700} textAnchor={a} fill="#0369a1" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" pointerEvents="none">
      {t}
    </text>
  );
  return (
    <div className="overflow-hidden rounded-control border border-slate-200 bg-white">
      <svg ref={svg} viewBox={vb.join(' ')} className="block h-48 w-full touch-pan-y select-none" data-testid="led-wall">
        <rect x={0} y={0} width={L} height={H} fill="#334155" stroke="#0f172a" strokeWidth={1.5 * px} />
        {lines.map((q, i) => (
          <g key={i} pointerEvents="none">
            <line x1={q[0]} y1={q[1]} x2={q[2]} y2={q[3]} stroke={color} strokeOpacity={0.35} strokeWidth={14 * px} strokeLinecap="round" />
            <line x1={q[0]} y1={q[1]} x2={q[2]} y2={q[3]} stroke={color} strokeWidth={3.5 * px} strokeLinecap="round" />
          </g>
        ))}
        {holes.map((h, i) => (
          <g key={i} pointerEvents="none">
            <rect x={Math.min(X(h.a), X(h.b))} y={H - h.z1} width={h.b - h.a} height={h.z1 - h.z0} fill="#e2e8f0" stroke="#64748b" strokeWidth={px} />
            <text x={(X(h.a) + X(h.b)) / 2} y={H - (h.z0 + h.z1) / 2} fontSize={11 * px} textAnchor="middle" fill="#475569">
              {h.label}
            </text>
          </g>
        ))}
        {lines.map((q, i) => (
          <line key={i} x1={q[0]} y1={q[1]} x2={q[2]} y2={q[3]} stroke="transparent" strokeWidth={26 * px} pointerEvents="stroke" className={readOnly ? undefined : 'cursor-move'} {...grab('MOVE')} />
        ))}
        {!readOnly &&
          (['A', 'B'] as const).map((g) => {
            const [x, y] = g === 'A' ? [ends[0], ends[1]] : [ends[2], ends[3]];
            return (
              <g key={g}>
                <circle cx={x} cy={y} r={6 * px} fill="#fff" stroke="#0369a1" strokeWidth={2 * px} pointerEvents="none" />
                <circle cx={x} cy={y} r={16 * px} fill="transparent" className={V ? 'cursor-ns-resize' : 'cursor-ew-resize'} {...grab(g)} />
              </g>
            );
          })}
        {V ? text(ends[0] + 9 * px, H - cur.z - cur.len / 2, `${nf(cur.len * 100, 1)}`, 'start') : text((ends[0] + ends[2]) / 2, ends[1] - 9 * px, `${nf(cur.len * 100, 1)} · elevasi ${nf(cur.z * 100, 1)}`)}
      </svg>
      <p className="px-2 py-1 text-xs text-slate-500">{readOnly ? 'Ukuran dalam cm.' : 'Seret garis untuk menggeser, tarik ujungnya untuk mengubah panjang. Ukuran dalam cm.'}</p>
    </div>
  );
}
