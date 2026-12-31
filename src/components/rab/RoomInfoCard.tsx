'use client';
/**
 * Revisi 17 Des: kartu Informasi Ruangan (luas, bukaan, sisi, plester/aci/cat, plafon, furnitur). Update 22 Des: P × L × T, ukuran pintu & jendela, saklar, stopkontak, lampu & sambungannya.
 * Revisi 24 Des: tampilan baru — chip jenis, denah mini, ubin angka, dan tombol Rincian Material.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BedDouble, BrickWall, CheckCircle2, CornerDownRight, DoorOpen, Ellipsis, Grid2x2, Lightbulb, Plug, Snowflake, SquareStack, ToggleLeft, Triangle, TriangleAlert, X, Zap } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { roomInfo } from '@/lib/rab/rabRoomInfo';
import { roomMaterials, roomWallNeed } from '@/lib/rab/rabMaterialNeeds';
import { WALL_MAT } from '@/lib/rab/rabWallMat';
import { floorName } from '@/lib/rab/rabFloors';
import { drawFloor, floorKey, type Prim } from '@/lib/rab/rabPlan';
import { renderPrim } from './planPrim';
import { btnSecondary } from './RabUi';

const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const SIDE_CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Label dengan garis penuntun ke nilainya. */
function Row({ label, value, testId, icon, chip }: { label: string; value: string; testId?: string; icon?: ReactNode; chip?: string }) {
  return (
    <div className="flex min-h-[26px] items-center gap-2 text-sm">
      {icon && <span className="shrink-0 text-slate-500 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      <span className="shrink-0 text-slate-700">{label}</span>
      <span className="h-px min-w-3 flex-1 bg-slate-200" />
      {chip && <span className="shrink-0 rounded-full bg-primary/25 px-2 py-0.5 text-xs font-medium text-slate-800">{chip}</span>}
      <b className="shrink-0 text-right font-semibold tabular-nums text-slate-900" data-testid={testId}>
        {value}
      </b>
    </div>
  );
}

/** Baris rincian di bawah satu Row. */
function Sub({ children, warn, testId }: { children: ReactNode; warn?: boolean; testId?: string }) {
  return (
    <div className={`flex items-start gap-1.5 pl-6 text-xs leading-snug ${warn ? 'text-amber-800' : 'text-slate-600'}`} data-testid={testId}>
      <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
      <span className="min-w-0 tabular-nums">{children}</span>
    </div>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-slate-600">
        {icon} {title}
      </h4>
      {children}
    </section>
  );
}

const tile = 'rounded-card border border-slate-200 bg-slate-50 px-3 py-2';

function Tile({ icon, label, value, sub, testId }: { icon: ReactNode; label: string; value: string; sub?: string; testId: string }) {
  return (
    <div className={`${tile} flex items-start gap-2`}>
      <span className="mt-0.5 shrink-0 text-slate-500 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm text-slate-800">{label}</div>
        <b className="block text-sm font-semibold tabular-nums text-slate-900" data-testid={testId}>
          {value}
        </b>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
    </div>
  );
}

/** Denah mini: dinding, pintu & jendela ruangan ini dengan panjang sisinya. */
function MiniPlan({ site, room, p, l }: { site: RabSiteModel; room: RabRoom; p: number; l: number }) {
  const g = useMemo(() => {
    const d = drawFloor(site, floorKey(room), { stairInd: false });
    const rc = d.pos.get(room.id);
    if (!rc) return null;
    const near = (x1: number, y1: number, x2: number, y2: number, m: number) => Math.max(x1, x2) >= rc.x - m && Math.min(x1, x2) <= rc.x + rc.w + m && Math.max(y1, y2) >= rc.y - m && Math.min(y1, y2) <= rc.y + rc.h + m;
    const walls: Prim[] = [];
    const prims: Prim[] = [];
    const big = Math.max(rc.w, rc.h) / 14;
    for (const q of d.prims) {
      if (q.k === 'T') {
        // Kode pintu/jendela tepat di luar dindingnya.
        if (q.layer === 'TEKS' && !q.nm && near(q.x, q.y, q.x, q.y, 0.4)) prims.push({ ...q, h: big * 0.8 });
      } else if (q.layer === 'DINDING') {
        if (q.k === 'L' ? near(q.x1, q.y1, q.x2, q.y2, 0.1) : near(q.cx, q.cy, q.cx, q.cy, 0.1)) walls.push(q);
      } else if (q.layer === 'PINTU' || q.layer === 'JENDELA') {
        if (q.k === 'L' ? near((q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2, (q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2, 1.05) && near(q.x1, q.y1, q.x2, q.y2, 0.12) : near(q.cx, q.cy, q.cx, q.cy, 0.12)) prims.push(q);
      }
    }
    return { rc, prims, walls };
  }, [site, room]);
  if (!g) return null;
  const { rc, prims, walls } = g;
  const big = Math.max(rc.w, rc.h);
  const u = big / 14;
  const x0 = rc.x - u * 3.2;
  const y0 = rc.y - u * 3.2;
  const arrow = (a: number, b: number, c: number, vert: boolean) => {
    const P = (s: number, t: number) => (vert ? `${t},${s}` : `${s},${t}`);
    return `M${P(a, c)}L${P(b, c)}M${P(a, c - u * 0.35)}L${P(a, c + u * 0.35)}M${P(b, c - u * 0.35)}L${P(b, c + u * 0.35)}`;
  };
  return (
    <svg viewBox={`${x0} ${y0} ${rc.w + u * 4.7} ${rc.h + u * 4.7}`} className="mx-auto block h-36 w-full" role="img" aria-label={`Denah ${room.name}`} data-testid="info-mini-plan">
      <defs>
        <clipPath id={`mp-${room.id}`}>
          <rect x={rc.x - 0.12} y={rc.y - 0.12} width={rc.w + 0.24} height={rc.h + 0.24} />
        </clipPath>
      </defs>
      <g clipPath={`url(#mp-${room.id})`} className="[&_line]:[stroke-width:0.045]">
        {walls.map((q, i) => renderPrim(q, i))}
      </g>
      <g>{prims.map((q, i) => renderPrim(q, i))}</g>
      <g stroke="#475569" strokeWidth={u * 0.07} fill="none">
        <path d={arrow(rc.x, rc.x + rc.w, rc.y - u * 1.3, false)} />
        <path d={arrow(rc.y, rc.y + rc.h, rc.x - u * 1.3, true)} />
      </g>
      <g fill="#334155" fontSize={u * 1.15} textAnchor="middle">
        <text x={rc.x + rc.w / 2} y={rc.y - u * 1.75}>
          {f2(l)} m
        </text>
        <text transform={`translate(${rc.x - u * 1.75},${rc.y + rc.h / 2}) rotate(-90)`}>{f2(p)} m</text>
      </g>
    </svg>
  );
}

const kindOf = (room: RabRoom, rooftop?: boolean): string => {
  if (rooftop) return 'Rooftop';
  const n = room.name.toLowerCase();
  const hit = (
    [
      ['kamar mandi', 'Kamar Mandi'],
      ['wc', 'Kamar Mandi'],
      ['toilet', 'Kamar Mandi'],
      ['kamar', 'Kamar Tidur'],
      ['dapur', 'Dapur'],
      ['garasi', 'Garasi'],
      ['carport', 'Carport'],
      ['balkon', 'Balkon'],
      ['teras', 'Teras'],
      ['tangga', 'Ruang Tangga'],
    ] as const
  ).find(([k]) => n.includes(k));
  return hit ? hit[1] : room.area ? 'Area' : 'Ruangan';
};

export function RoomInfoCard({ site, room, onClose }: { site: RabSiteModel; room: RabRoom; onClose: () => void }) {
  const info = useMemo(() => roomInfo(site, room), [site, room]);
  const bata = useMemo(() => roomWallNeed(site, room), [site, room]);
  const [mats, setMats] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useClickAway<HTMLSpanElement>(menu, () => setMenu(false));
  const [copied, setCopied] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const list = useMemo(() => (mats ? roomMaterials(site, room) : []), [mats, site, room]);
  const n = info.sides.length;
  const lu = info.rooftop ? 'dak' : 'lantai';
  const e = info.listrik;
  const anyEst = info.est.lampu || info.est.saklar || info.est.stopkontak;
  const same = !info.rooftop && Math.abs(info.luasBersih - info.plafon) < 0.005;
  const sizes = (kind: 'PINTU' | 'JENDELA') =>
    info.bukaan
      .filter((b) => b.kind === kind)
      .map((b, i) => (
        <Sub key={`${b.code}-${i}`} testId={`info-size-${kind}`}>
          {b.name && b.name !== b.code ? `${b.code} ${b.name}` : b.code} · {f2(b.w)} × {f2(b.h)} m · {b.n} bh
        </Sub>
      ));
  const copy = () => {
    setMenu(false);
    void navigator.clipboard?.writeText(`${room.name} (${floorName(site, floorKey(room))})\n${bodyRef.current?.innerText ?? ''}`).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };
  const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-slate-600 hover:bg-slate-50';
  return (
    <div className="flex max-h-[inherit] flex-col overflow-hidden rounded-card border border-slate-200 bg-white text-slate-700 shadow-lg" role="dialog" aria-label={`Informasi ${room.name}`} data-testid="room-info-card">
      <header className="flex flex-col gap-1.5 px-4 pb-3 pt-3">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">{kindOf(room, info.rooftop)}</span>
          {anyEst ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800" title="Sebagian titik listrik masih perkiraan">
              <TriangleAlert className="h-3.5 w-3.5" /> Ada perkiraan
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" /> Terhitung
            </span>
          )}
          <span className="flex-1" />
          <span ref={menuRef} className="relative">
            <button type="button" className={iconBtn} onClick={() => setMenu((v) => !v)} aria-label="Menu informasi ruang" aria-expanded={menu}>
              <Ellipsis className="h-4 w-4" />
            </button>
            {menu && (
              <span className="absolute right-0 top-10 z-10 w-44 rounded-control border border-slate-200 bg-white p-1 shadow-lg">
                <button type="button" className="w-full rounded-control px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100" onClick={copy}>
                  Salin sebagai teks
                </button>
              </span>
            )}
          </span>
          <button type="button" className={iconBtn} onClick={onClose} aria-label="Tutup informasi ruangan">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">Informasi Ruang</h3>
          <p className="truncate text-xs text-slate-600">{copied ? 'Tersalin' : `${room.name} · ${floorName(site, floorKey(room))}`}</p>
        </div>
      </header>
      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4">
        <div className="shrink-0 rounded-card border border-slate-200 bg-slate-50 p-2">
          <MiniPlan site={site} room={room} p={info.size.p} l={info.size.l} />
          <p className="mt-1 text-center text-xs tabular-nums text-slate-600">
            {info.size.free ? 'P × L × T (terluar)' : 'P × L × T'}:{' '}
            <span data-testid="info-pxlxt">
              {f2(info.size.p)} × {f2(info.size.l)} × {f2(info.size.t)} m
            </span>
          </p>
        </div>

        <Section icon={<Triangle />} title="Dimensi & luasan">
          <div className="grid grid-cols-2 gap-2">
            <div className={tile}>
              <b className="block text-lg font-bold tabular-nums text-slate-900" data-testid="info-luas">
                {f2(info.luasBersih)} m²
              </b>
              <span className="text-xs text-slate-600">
                Luas {lu}
                {same ? ' & plafon' : info.hasVoid ? ' (sesudah void)' : ''}
              </span>
            </div>
            {!info.rooftop && (
              <div className={tile}>
                <b className="block text-lg font-bold tabular-nums text-slate-900" data-testid="info-tinggi-bersih">
                  {f2(info.tinggiBersih)} m
                </b>
                <span className="text-xs text-slate-600">Tinggi bersih</span>
              </div>
            )}
          </div>
          {info.inner && <Row label="P × L bagian dalam" value={`${f2(info.inner.p)} × ${f2(info.inner.l)} m`} testId="info-inner" />}
          {info.hasVoid && <Row label={`Luas ${lu} (sebelum void)`} value={`${f2(info.luasKotor)} m²`} testId="info-luas-kotor" />}
          {!info.rooftop && !same && <Row label="Luas plafon" value={`${f2(info.plafon)} m²`} />}
          {n !== 4 && (
            <div data-testid="info-sides">
              <div className="mb-0.5 text-xs text-slate-600">Panjang sisi ({n} sisi)</div>
              <div className="grid grid-cols-2 gap-x-3">
                {info.sides.map((L, i) => (
                  <Row key={i} label={`${SIDE_CH[i] ?? i + 1}–${SIDE_CH[(i + 1) % n] ?? ((i + 1) % n) + 1}`} value={`${f2(L)} m`} />
                ))}
              </div>
            </div>
          )}
        </Section>

        <Section icon={<BrickWall />} title="Material & finishing">
          <div className={`${tile} flex flex-col gap-0.5`}>
            {bata.m2 > 0 && !room.area && <Row label="Pasangan dinding" value={`${f2(bata.m2)} m²`} testId="info-bata-m2" />}
            <Row label="Plester / aci / cat" value={`${f2(info.plester)} m²`} testId="info-plester" />
            {bata.m2 > 0 && !room.area && <Row label={WALL_MAT[bata.mat].label.split(' / ')[0]} chip={WALL_MAT[bata.mat].size} value={`± ${bata.pcs.toLocaleString('id-ID')} bh`} testId="info-bata-pcs" />}
          </div>
          {mats && (
            <div className={`${tile} flex flex-col gap-0.5`} data-testid="info-materials">
              {list.length ? list.map((m) => <Row key={`${m.name}|${m.unit}`} label={m.name} value={`${m.qty.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${m.unit}`} />) : <p className="text-xs text-slate-600">Belum ada bahan yang bisa dihitung di ruangan ini.</p>}
              <p className="mt-1 text-xs leading-snug text-slate-500">Perkiraan dari luas di atas × koefisien Lihat Saran, belum termasuk struktur, pipa, dan kabel.</p>
            </div>
          )}
        </Section>

        <Section icon={<DoorOpen />} title="Bukaan & furnitur">
          <div className="flex flex-col gap-0.5">
            <Row icon={<DoorOpen />} label="Pintu" value={`${info.pintu} bh`} testId="info-pintu" />
            {sizes('PINTU')}
            <Row icon={<Grid2x2 />} label="Jendela" value={`${info.jendela} bh`} testId="info-jendela" />
            {sizes('JENDELA')}
            <Row icon={<BedDouble />} label="Furnitur" value={`${info.furnitur} bh`} testId="info-furnitur" />
          </div>
        </Section>

        <Section icon={<Zap />} title="Instalasi listrik">
          <div className="grid grid-cols-2 gap-2">
            <Tile icon={<Lightbulb />} label="Lampu" value={`${info.lampu} titik${info.est.lampu ? ' *' : ''}`} testId="info-lampu" />
            <Tile icon={<ToggleLeft />} label="Saklar" value={`${info.saklar} bh${info.est.saklar ? ' *' : ''}`} testId="info-saklar" />
            <Tile icon={<Plug />} label="Stopkontak" value={`${info.stopkontak} bh${info.est.stopkontak ? ' *' : ''}`} testId="info-stopkontak" />
            <Tile icon={<Snowflake />} label="Stopkontak AC" value={`${e.ac} bh`} testId="info-ac" />
          </div>
          {(e.lamps.length > 0 || e.switches.length > 0) && (
            <div className="flex flex-col gap-1.5 text-xs">
              {e.lamps.map((l, i) => (
                <div key={i} data-testid="info-lamp-row">
                  <div className="font-medium text-slate-800">
                    {l.label} × {l.n}
                  </div>
                  <Sub warn={!l.via.length}>{l.via.length ? l.via.join(', ') : 'Belum tersambung ke saklar'}</Sub>
                </div>
              ))}
              {e.switches.map((s, i) => (
                <div key={s.id} data-testid="info-switch-row">
                  <div className="font-medium text-slate-800">
                    {e.switches.length > 1 ? `Saklar ${i + 1}: ` : 'Saklar '}
                    {s.gang} tombol
                  </div>
                  {s.buttons.map((b, k) => (
                    <Sub key={k} warn={!b}>
                      {k + 1}. {b || 'belum disambung'}
                    </Sub>
                  ))}
                </div>
              ))}
            </div>
          )}
          {anyEst && <p className="text-xs leading-snug text-slate-500">* Perkiraan, karena belum digambar di tab Kelistrikan.</p>}
        </Section>
      </div>
      <footer className="flex gap-2 border-t border-slate-200 p-3">
        <button
          type="button"
          className={`${btnSecondary} flex-1 !px-2 ${mats ? '!border-primary !bg-primary/10' : ''}`}
          aria-pressed={mats}
          onClick={() => {
            setMats((v) => !v);
            if (!mats) window.setTimeout(() => bodyRef.current?.querySelector('[data-testid="info-materials"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
          }}
          data-testid="info-materials-btn"
        >
          <SquareStack /> Rincian Material
        </button>
      </footer>
    </div>
  );
}

/** Tempat kartu di kanvas 2D: di bawah tombol mengambang, digeser naik bila tidak muat supaya seluruh isinya terjangkau. */
/** Kartu di sisi luar tombol; bila tidak muat, di seberang ruangan (`room` = tepi kiri & kanan ruangan), lalu di atas ruangan. */
export function RoomInfoFloat({ left: btn, room, top, children }: { left: number; room: [number, number]; top: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const left = btn + 44;
  const [r0, r1] = room;
  const [fit, setFit] = useState<{ top: number; left: number; max: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent as HTMLElement | null;
    if (!el || !box) return;
    const place = () => {
      const max = Math.max(160, box.clientHeight - 16);
      const t = Math.max(8, Math.min(top, box.clientHeight - Math.min(el.scrollHeight, max) - 8));
      const w = el.offsetWidth;
      const spots = btn >= r1 ? [left, r0 - 18 - w, btn - 8 - w] : [btn - 8 - w, r1 + 18, left];
      const l = spots.find((x) => x >= 8 && x + w <= box.clientWidth - 8) ?? Math.max(8, Math.min(left, box.clientWidth - w - 8));
      setFit((f) => (f && Math.abs(f.top - t) < 1 && Math.abs(f.left - l) < 1 && f.max === max ? f : { top: t, left: l, max }));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    ro.observe(box);
    return () => ro.disconnect();
  }, [top, left, btn, r0, r1]);
  return (
    <div ref={ref} className="absolute z-20 w-[min(22rem,calc(100%-1rem))]" style={{ left: fit?.left ?? left, top: fit?.top ?? top, maxHeight: fit?.max }} onWheel={(e) => e.stopPropagation()} data-testid="room-info-wrap">
      {children}
    </div>
  );
}
