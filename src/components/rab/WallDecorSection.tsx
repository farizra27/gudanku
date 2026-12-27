'use client';
/** Batch 21: panel kisi kayu & rak dinding ber-LED di Edit Ruangan › Panel Kisi & Rak. */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { RabRoom, RabSiteModel, RabWallDecor } from '@/types/rab';
import { layoutSite, type Rect } from '@/lib/rab/rabPlan';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { sideHoles } from '@/lib/rab/rabElecEdit';
import { ledColor, ledsOf } from '@/lib/rab/rabLed';
import { addDecor, DECOR_COLOR, DECOR_LABEL, decorDepth, decorLedN, decorLeds, decorsOf, patchDecor, patchDecorLed, shelfN, slatGap, slatW, WOODS, type PlacedDecor } from '@/lib/rab/rabWallDecor';
import { lampChip, lampField } from './LampCards';
import { LedLook } from './LedStripSection';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const nf = (v: number, d = 2) => v.toLocaleString('id-ID', { maximumFractionDigits: d });
const cm = (m: number) => Math.round(m * 1000) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function WallDecorSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const list = r.wall_decor || [];
  const solid = r.sides.some((s) => s !== 'TERBUKA');
  return (
    <div className="flex flex-col gap-2" data-testid="decor-section">
      {!list.length && <p className="text-xs text-slate-500">Pasang panel kisi kayu atau rak di dinding ruangan. LED-nya bisa disambung ke saklar dan ikut Lighting universal.</p>}
      {list.map((d) => (
        <DecorCard key={d.id} site={site} room={r} pos={pos} decor={d} readOnly={readOnly} onSite={onSite} />
      ))}
      {!readOnly && (
        <div className="grid grid-cols-2 gap-1.5">
          {(['SLAT', 'SHELF'] as const).map((k) => (
            <button key={k} type="button" disabled={!solid} className={`${lampChip} justify-center disabled:opacity-40`} onClick={() => onSite(addDecor(site, r, k, pos))} data-testid={`decor-add-${k}`}>
              <Plus /> {DECOR_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      {!solid && <p className="text-xs text-slate-500">Ruangan ini belum punya dinding.</p>}
    </div>
  );
}

function DecorCard({ site, room: r, pos, decor: d, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; pos: Map<string, Rect>; decor: RabWallDecor; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const p = decorsOf(site).find((x) => x.d.id === d.id && x.room.id === r.id);
  const put = (q: Partial<RabWallDecor>) => onSite(patchDecor(site, r.id, d.id, q));
  const names = roomSideLabels(r, site);
  const slat = d.kind === 'SLAT';
  const led = decorLeds(r).find((l) => l.id === d.id);
  const ledLen = led ? (ledsOf(site).find((x) => x.led.id === d.id && x.room.id === r.id)?.len ?? 0) : 0;
  const color = d.color || DECOR_COLOR;
  /** Isian ukuran dalam cm; nilai 0 = kembali ke bawaan. */
  const size = (label: string, value: number, key: 'len' | 'h' | 'z' | 'depth' | 'slat_w' | 'slat_gap', zero = false) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={cm(value)} decimals={1} disabled={readOnly} onCommit={(v) => put({ [key]: v > 0 || zero ? r3(Math.max(0, v) / 100) : undefined })} className={lampField} aria-label={label} data-testid={`decor-${key}`} />
    </label>
  );
  return (
    <div className="flex flex-col gap-2 rounded-control bg-slate-50 p-2" data-testid="decor-card">
      <div className="flex items-center gap-2">
        <span className="h-4 w-4 shrink-0 rounded border border-slate-300" style={{ background: color }} aria-hidden />
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
          {DECOR_LABEL[d.kind]}{' '}
          <span className="font-medium text-slate-500" data-testid="decor-sum">
            {p && (slat ? `· ${nf(p.area)} m²` : `· ${nf(p.boards.reduce((t, q) => t + q[1] - q[0], 0))} m papan`)}
            {ledLen > 0 && ` · LED ${nf(ledLen)} m`}
          </span>
        </p>
        {!readOnly && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label={`Hapus ${DECOR_LABEL[d.kind]}`} title="Hapus" onClick={() => onSite(patchDecor(site, r.id, d.id, null))} data-testid="decor-del">
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <label className={lbl}>
        Dinding
        <select className={lampField} disabled={readOnly} value={d.side} onChange={(e) => put({ side: Number(e.target.value), off: undefined, len: undefined })} data-testid="decor-side">
          {names.map((nm, i) => (
            <option key={i} value={i} disabled={r.sides[i] === 'TERBUKA'}>
              {nm}
            </option>
          ))}
        </select>
      </label>
      {p ? (
        <DecorWall site={site} room={r} pos={pos} p={p} color={color} led={led ? ledColor(led, site) : undefined} readOnly={readOnly} onPut={put} />
      ) : (
        <p className="rounded-control bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-900">Sisi ini tidak berdinding. Pilih dinding lain.</p>
      )}
      {p && (
        <div className="grid grid-cols-2 gap-2">
          {size('Lebar (cm)', p.len, 'len')}
          {(slat || shelfN(d) > 1) && size('Tinggi (cm)', p.h, 'h')}
          {size('Tepi bawah dari lantai (cm)', p.z, 'z', true)}
          {size(slat ? 'Tebal panel (cm)' : 'Dalam rak (cm)', decorDepth(d), 'depth')}
          {slat && size('Lebar kisi (cm)', slatW(d), 'slat_w')}
          {slat && size('Sela kisi (cm)', slatGap(d), 'slat_gap', true)}
          {!slat && (
            <label className={lbl}>
              Jumlah papan
              <DraftNumber value={shelfN(d)} decimals={0} disabled={readOnly} onCommit={(v) => put({ n: Math.max(1, Math.round(v)) })} className={lampField} aria-label="Jumlah papan rak" data-testid="decor-n" />
            </label>
          )}
          {!slat && (
            <label className="flex min-h-[36px] items-center gap-2 self-end text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={!!d.box} disabled={readOnly || shelfN(d) < 2} onChange={(e) => put({ box: e.target.checked || undefined })} data-testid="decor-box" /> Tegakan di kedua ujung
            </label>
          )}
        </div>
      )}
      <span className="text-xs font-semibold text-slate-600">Warna kayu</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Warna kayu">
        {WOODS.map(([nm, c]) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} disabled={readOnly} className={`${lampChip} ${color === c ? '!border-amber-400 !bg-amber-50' : ''}`} onClick={() => put({ color: c === DECOR_COLOR ? undefined : c })} data-testid="decor-wood">
            <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: c }} aria-hidden /> {nm}
          </button>
        ))}
      </div>
      <ColorField value={d.color} placeholder={DECOR_COLOR} label="Warna kayu lain" disabled={readOnly} onChange={(hex) => put({ color: hex ?? undefined })} testId="decor-color" />
      <label className="flex min-h-[32px] items-center gap-2 border-t border-slate-200 pt-2 text-xs font-bold text-slate-800">
        <input type="checkbox" checked={!!d.led} disabled={readOnly} onChange={(e) => put({ led: e.target.checked ? {} : undefined })} data-testid="decor-led" />
        {slat ? 'LED tegak di sela kisi' : 'LED di bawah tiap papan'}
      </label>
      {led && (
        <>
          {slat && (
            <label className={lbl}>
              Jumlah garis LED
              <DraftNumber value={decorLedN(d)} decimals={0} disabled={readOnly} onCommit={(v) => onSite(patchDecorLed(site, r.id, d.id, { n: Math.max(1, Math.round(v)) }))} className={lampField} aria-label="Jumlah garis LED panel" data-testid="decor-led-n" />
            </label>
          )}
          <LedLook site={site} led={led} readOnly={readOnly} onPut={(q) => onSite(patchDecorLed(site, r.id, d.id, q))} />
        </>
      )}
    </div>
  );
}

type Box = { off: number; len: number; z: number; h: number };
type Grab = 'MOVE' | 'A' | 'B';

/** Dinding tampak depan: benda digeser, dua sudutnya ditarik untuk mengubah ukuran. */
function DecorWall({ site, room: r, pos, p, color, led, readOnly, onPut }: { site: RabSiteModel; room: RabRoom; pos: Map<string, Rect>; p: PlacedDecor; color: string; led?: string; readOnly?: boolean; onPut: (q: Partial<RabWallDecor>) => void }) {
  const svg = React.useRef<SVGSVGElement>(null);
  const drag = React.useRef<{ g: Grab; at: [number, number]; from: Box; cur: Box; moved: boolean } | null>(null);
  const [live, setLive] = React.useState<Box | null>(null);
  const holes = React.useMemo(() => sideHoles(site, r, p.d.side, pos), [site, r, p.d.side, pos]);
  const others = decorsOf(site).filter((x) => x.room.id === r.id && x.d.side === p.d.side && x.d.id !== p.d.id);
  const [L, H] = [p.f.len, p.H];
  const flat = p.d.kind === 'SHELF' && shelfN(p.d) === 1;
  // Dilihat dari dalam ruangan: arah A→B dibalik bila berlawanan dengan kiri→kanan.
  const flip = p.f.d[0] * p.f.n[1] - p.f.d[1] * p.f.n[0] < 0;
  const X = (o: number) => (flip ? L - o : o);
  const px = Math.max((L + 0.5) / 340, (H + 0.5) / 200);
  const cur = live ?? { off: p.off, len: p.len, z: p.z, h: p.h };
  const at = (e: React.PointerEvent): [number, number] => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [X(q.x), H - q.y];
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
    if (d.g === 'MOVE') d.cur = { ...f, off: lim(snap(f.off + dx, [p.s0, (L - f.len) / 2, p.s1 - f.len]), p.s0, p.s1 - f.len), z: lim(snap(f.z + dz, [0, 0.1, H - f.h]), 0, H - f.h) };
    else if (d.g === 'A') {
      const o = lim(snap(f.off + dx, [p.s0]), p.s0, f.off + f.len - 0.1);
      const z = flat ? f.z : lim(snap(f.z + dz, [0, 0.1]), 0, f.z + f.h - 0.05);
      d.cur = { off: o, len: r3(f.off + f.len - o), z, h: r3(f.z + f.h - z) };
    } else d.cur = { ...f, len: lim(snap(f.off + f.len + dx, [p.s1]) - f.off, 0.1, p.s1 - f.off), h: flat ? f.h : lim(snap(f.z + f.h + dz, [H]) - f.z, 0.05, H - f.z) };
    setLive(d.cur);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setLive(null);
    if (d?.moved) onPut({ off: r3(d.cur.off), len: r3(d.cur.len), z: r3(d.cur.z), ...(flat ? {} : { h: r3(d.cur.h) }) });
  };
  const grab = (g: Grab) =>
    readOnly
      ? {}
      : {
          'data-grab': g,
          'data-testid': `decor-grab-${g}`,
          onPointerDown: (e: React.PointerEvent) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            try {
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            } catch {
              /* sentuhan tiruan tidak bisa ditangkap */
            }
            const v = { off: p.off, len: p.len, z: p.z, h: p.h };
            drag.current = { g, at: at(e), from: v, cur: v, moved: false };
          },
          onPointerMove: move,
          onPointerUp: up,
          onPointerCancel: () => {
            drag.current = null;
            setLive(null);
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
  const rect = (q: [number, number, number, number], fill: string, k: React.Key, line?: string) => <rect key={k} x={Math.min(X(q[0]), X(q[1]))} y={H - q[3]} width={q[1] - q[0]} height={q[3] - q[2]} fill={fill} stroke={line} strokeWidth={line ? px : undefined} />;
  const draw = (x: PlacedDecor, c: string) => (
    <>
      {x.back.map((q, i) => rect(q, '#3f2d20', `b${i}`))}
      {x.slats.map((q, i) => rect(q, c, `s${i}`))}
      {[...x.boards, ...x.posts].map((q, i) => rect(q, c, `r${i}`, '#1e1b18'))}
    </>
  );
  const box = { x: Math.min(X(cur.off), X(cur.off + cur.len)), y: H - cur.z - cur.h, width: cur.len, height: cur.h };
  const runs = led ? ledsOf(site).find((x) => x.led.id === p.d.id && x.room.id === r.id)?.runs || [] : [];
  const along = (q: [number, number, number]) => (q[0] - p.f.A[0]) * p.f.d[0] + (q[1] - p.f.A[1]) * p.f.d[1];
  return (
    <div className="overflow-hidden rounded-control border border-slate-200 bg-white">
      <svg ref={svg} viewBox={[L / 2 - 170 * px, H / 2 - 100 * px, 340 * px, 200 * px].join(' ')} className="block h-48 w-full touch-pan-y select-none" data-testid="decor-wall">
        <rect x={0} y={0} width={L} height={H} fill="#e7e2da" stroke="#0f172a" strokeWidth={1.5 * px} />
        <g pointerEvents="none">
          {others.map((x) => (
            <g key={x.d.id} opacity={0.45}>
              {draw(x, x.d.color || DECOR_COLOR)}
            </g>
          ))}
          <g opacity={live ? 0.35 : 1}>{draw(p, color)}</g>
          {!live &&
            runs.map((q, i) => (
              <line key={i} x1={X(along(q.a))} y1={H - (q.a[2] - p.z0)} x2={X(along(q.b))} y2={H - (q.b[2] - p.z0)} stroke={led} strokeWidth={3 * px} strokeLinecap="round" />
            ))}
          {holes.map((h, i) => (
            <g key={i}>
              <rect x={Math.min(X(h.a), X(h.b))} y={H - h.z1} width={h.b - h.a} height={h.z1 - h.z0} fill="#e2e8f0" stroke="#64748b" strokeWidth={px} />
              <text x={(X(h.a) + X(h.b)) / 2} y={H - (h.z0 + h.z1) / 2} fontSize={11 * px} textAnchor="middle" fill="#475569">
                {h.label}
              </text>
            </g>
          ))}
        </g>
        <rect {...box} fill="transparent" stroke="#0369a1" strokeWidth={1.5 * px} strokeDasharray={`${4 * px} ${3 * px}`} pointerEvents="all" className={readOnly ? undefined : 'cursor-move'} {...grab('MOVE')} />
        {!readOnly &&
          (['A', 'B'] as const).map((g) => {
            const [x, y] = g === 'A' ? [X(cur.off), H - cur.z] : [X(cur.off + cur.len), H - cur.z - cur.h];
            return (
              <g key={g}>
                <circle cx={x} cy={y} r={6 * px} fill="#fff" stroke="#0369a1" strokeWidth={2 * px} pointerEvents="none" />
                <circle cx={x} cy={y} r={16 * px} fill="transparent" className="cursor-move" {...grab(g)} />
              </g>
            );
          })}
        <text x={box.x + box.width / 2} y={Math.max(box.y + 14 * px, 14 * px)} fontSize={10.5 * px} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" pointerEvents="none">
          {nf(cur.len * 100, 1)} × {nf(cur.h * 100, 1)}
        </text>
      </svg>
      <p className="px-2 py-1 text-xs text-slate-500">{readOnly ? 'Ukuran dalam cm.' : 'Seret untuk menggeser, tarik titik sudutnya untuk mengubah ukuran. Ukuran dalam cm.'}</p>
    </div>
  );
}
