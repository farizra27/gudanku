'use client';

/** Tab Struktur: Denah Struktur 2D per lantai dengan filter elemen, dan tabel ukuran serta panjang/tingginya. */
import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { floorName } from '@/lib/rab/rabFloors';
import { drawFloor, floorKey, floorsOf, roomPolyOf } from '@/lib/rab/rabPlan';
import { fmt } from '@/lib/rab/rabRooms';
import { structureOf, structureSummary } from '@/lib/rab/rabStructure';
import { MEMBER, MEMBER_KINDS, STRUCT_GROUND, beamSource, memberLabelAt, memberPoly, memberTypes, sizeText, structLayers, type MemberKind, type MemberType } from '@/lib/rab/rabStructPlan';

const pill = (on: boolean) =>
  `inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm ${on ? 'bg-[#141414] font-semibold text-[#fff]' : 'text-slate-600 hover:text-slate-900'}`;
/** Balok di bawah dak lantai yang sedang dibuka. */
const DAK_GRAY = '#64748b';
const isCol = (k: MemberKind) => k === 'K1' || k === 'KP';

export function StructPlanSection({ site }: { site: RabSiteModel }) {
  const floors = useMemo(() => [STRUCT_GROUND, ...floorsOf(calcView(site))], [site]);
  const [sel, setSel] = useState<number | null>(null);
  const floor = sel != null && floors.includes(sel) ? sel : floors[1] ?? STRUCT_GROUND;
  const [off, setOff] = useState<MemberKind[]>([]);
  /** Tipe yang disorot di denah. */
  const [hot, setHot] = useState<string | null>(null);
  const ground = floor === STRUCT_GROUND;
  const drawn = ground ? floors[1] : floor;
  const name = (f: number) => (f === STRUCT_GROUND ? 'Ground' : floorName(site, f));

  const layers = useMemo(() => structLayers(site, floor), [site, floor]);
  const [showRoof, setShowRoof] = useState(false);
  const [showDak, setShowDak] = useState(true);
  const all = useMemo(() => (showRoof ? [...layers.own, ...layers.roof] : layers.own), [layers, showRoof]);
  const under = showDak ? layers.dak : [];
  const kinds = MEMBER_KINDS.filter((k) => all.some((m) => m.kind === k));
  const list = all.filter((m) => !off.includes(m.kind));
  const types = memberTypes(list);
  const rows: { t: MemberType; key: string; muted: boolean }[] = [...types.map((t) => ({ t, key: t.tag, muted: false })), ...memberTypes(under).map((t) => ({ t, key: `dak:${t.tag}`, muted: true }))];
  const plan = useMemo(() => {
    const d = drawFloor(site, drawn, { stairInd: false });
    const rooms = site.rooms.flatMap((r) => {
      const rc = floorKey(r) === drawn ? d.pos.get(r.id) : undefined;
      return rc ? [{ id: r.id, name: r.name, pts: roomPolyOf(r, rc) as [number, number][] }] : [];
    });
    return { bands: d.bands || [], rooms };
  }, [site, drawn]);
  const box = useMemo(() => {
    const p = [...plan.rooms.flatMap((r) => r.pts), ...[...layers.own, ...layers.dak, ...layers.roof].flatMap((m) => [m.a, ...(m.b ? [m.b] : [])])];
    if (!p.length) return null;
    const [x0, x1, y0, y1] = [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
    return { x: x0 - 0.9, y: y0 - 0.9, w: x1 - x0 + 1.8, h: y1 - y0 + 1.8 };
  }, [plan, layers]);
  const st = structureOf(site);
  const src = ground ? null : beamSource(site, floor);
  const dak = useMemo(() => (src == null ? 0 : structureSummary(site).floors.find((f) => f.floor === src)?.slab_area ?? 0), [site, src]);
  if (!site.rooms.length || !box) return null;
  const f = Math.max(box.w, box.h) / 62;
  const note = ground
    ? `Cakar ayam: galian ${fmt(st.foot_depth * 100)} cm. Sloof menopang ${name(floors[1])}.`
    : site.rooftop?.floor === floor
      ? `Balok yang tampil menopang ${name(floor)} (di atas ${name(floor - 1)}).`
      : [
          layers.own.some((m) => m.b) ? `Balok berwarna milik ${name(floor)} dan berada di atasnya.` : '',
          layers.dak.length ? `Balok abu-abu menopang dak ${name(floor)}; warnanya ada di tab ${name(floor - 1)}.` : '',
          layers.roof.length ? `Balok di atas ${name(floor)} memikul ${name(site.rooftop!.floor)}, jadi ada di tab ${name(site.rooftop!.floor)}. Nyalakan Balok Rooftop untuk melihatnya di sini.` : '',
        ].filter(Boolean).join(' ');
  const th = 'px-2 py-2 font-semibold first:pl-4 last:pr-4';
  const td = 'px-2 py-2.5 first:pl-4 last:pr-4';

  return (
    <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="struct-plan">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <h4 className="text-sm font-bold uppercase tracking-wide text-slate-900">Denah Struktur 2D</h4>
        <div role="tablist" aria-label="Lantai denah struktur" className="no-scrollbar flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-slate-200 bg-slate-50 p-1">
          {floors.map((x) => (
            <button key={x} type="button" role="tab" aria-selected={x === floor} className={pill(x === floor)} data-testid={`struct-floor-${x === STRUCT_GROUND ? 'G' : x}`} onClick={() => { setSel(x); setHot(null); }}>
              {x === floor && <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />}
              {name(x)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-4 pt-3" role="group" aria-label="Filter tampilan struktur">
        {kinds.map((k) => {
          const on = !off.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              data-testid={`struct-filter-${k}`}
              onClick={() => { setOff(on ? [...off, k] : off.filter((x) => x !== k)); setHot(null); }}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${on ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-400'}`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: MEMBER[k].color, opacity: on ? 1 : 0.35 }} aria-hidden />
              {MEMBER[k].label} <span className="tabular-nums text-slate-500">{all.filter((m) => m.kind === k).length}</span>
            </button>
          );
        })}
        {([
          ['ROOF', 'Balok Rooftop', layers.roof.length, showRoof, () => setShowRoof(!showRoof), MEMBER.RING.color],
          ['DAK', 'Balok Dak Lantai', layers.dak.length, showDak, () => setShowDak(!showDak), DAK_GRAY],
        ] as const).map(([k, label, n, on, flip, color]) => n > 0 && (
          <button key={k} type="button" aria-pressed={on} data-testid={`struct-filter-${k}`} onClick={() => { flip(); setHot(null); }} className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${on ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-400'}`}>
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color, opacity: on ? (k === 'DAK' ? 0.45 : 1) : 0.35 }} aria-hidden />
            {label} <span className="tabular-nums text-slate-500">{n}</span>
          </button>
        ))}
        {!kinds.length && <p className="text-sm text-slate-500">Tidak ada elemen struktur di {name(floor)}.</p>}
      </div>
      <div className="p-4">
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="mx-auto block max-h-[70vh] w-full rounded-control border border-slate-200 bg-[#fff]" role="img" aria-label={`Denah struktur ${name(floor)}`} data-testid="struct-plan-svg">
          {plan.bands.map((b, i) => (
            <polygon key={i} points={b.map((p) => p.join(',')).join(' ')} fill="#e2e8f0" />
          ))}
          {plan.rooms.map((r) => (
            <polygon key={r.id} points={r.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#cbd5e1" strokeWidth={f * 0.06} />
          ))}
          {under.map((m) => {
            const on = hot === `dak:${m.tag}`;
            return <polygon key={m.id} points={memberPoly(m)} fill={DAK_GRAY} fillOpacity={on ? 0.45 : 0.14} stroke={DAK_GRAY} strokeOpacity={on ? 1 : 0.4} strokeWidth={f * 0.06} onClick={() => setHot(on ? null : `dak:${m.tag}`)} className="cursor-pointer" data-kind="DAK" />;
          })}
          {[...list].sort((p, q) => Number(isCol(p.kind)) - Number(isCol(q.kind))).map((m) => {
            const c = MEMBER[m.kind].color;
            const dim = hot != null && hot !== m.tag;
            return (
              <polygon key={m.id} points={memberPoly(m)} fill={c} fillOpacity={dim ? 0.06 : m.kind === 'CAKAR' ? 0.12 : isCol(m.kind) ? 0.9 : 0.4} stroke={c} strokeOpacity={dim ? 0.25 : 1} strokeWidth={f * 0.1} strokeDasharray={m.kind === 'CAKAR' ? `${f * 0.5} ${f * 0.3}` : undefined} onClick={() => setHot(hot === m.tag ? null : m.tag)} className="cursor-pointer" data-kind={m.kind} />
            );
          })}
          <g pointerEvents="none" fontSize={f} fontWeight={700} textAnchor="middle" stroke="#ffffff" strokeWidth={f * 0.22} paintOrder="stroke">
            {list.map((m) => {
              if (hot != null && hot !== m.tag) return null;
              if (m.b && m.len < m.tag.length * f * 0.7) return null;
              const t = memberLabelAt(m);
              const at = m.b ? [0, -m.w / 2 - f * 0.35] : m.kind === 'CAKAR' ? [0, m.h / 2 + f * 1.05] : [m.w / 2 + f * (m.tag.length * 0.35 + 0.1), -m.h / 2 - f * 0.25];
              return (
                <text key={m.id} transform={`translate(${t.x} ${t.y}) rotate(${t.a})`} x={at[0]} y={at[1]} fill={MEMBER[m.kind].color}>
                  {m.tag}
                </text>
              );
            })}
          </g>
        </svg>
        {note && <p className="mt-2 text-xs text-slate-500">{note} Ketuk satu elemen atau baris tabel untuk menyorot tipenya. Balok yang segaris dihitung sebagai satu batang menerus, jadi totalnya bisa sedikit berbeda dari volume RAB.</p>}
      </div>
      {(rows.length > 0 || dak > 0) && (
        <div className="overflow-x-auto border-t border-slate-200">
          <table className="w-full min-w-[440px] text-sm" data-testid="struct-table">
            <caption className="sr-only">Data struktur {name(floor)}</caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Tipe</th>
                <th className={`${th} text-right`}>Ukuran (cm)</th>
                <th className={`${th} text-right`}>Jumlah</th>
                <th className={`${th} text-right`}>Panjang / tinggi</th>
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map(({ t, key, muted }) => {
                const len = t.list.map((m) => m.len);
                const [lo, hi] = [Math.min(...len), Math.max(...len)];
                const on = hot === key;
                return (
                  <React.Fragment key={key}>
                    <tr className={`cursor-pointer border-b border-slate-100 ${on ? 'bg-primary/15' : 'hover:bg-slate-50'}`} onClick={() => setHot(on ? null : key)} data-testid={`struct-row-${key}`}>
                      <td className={td}>
                        <button type="button" aria-expanded={on} className="flex items-center gap-2 text-left">
                          <span className="grid h-7 min-w-[2.25rem] place-items-center rounded-control px-1 text-xs font-bold text-[#fff]" style={{ background: muted ? '#94a3b8' : MEMBER[t.kind].color }}>{t.tag}</span>
                          <span className="whitespace-nowrap font-semibold text-slate-900">{MEMBER[t.kind].label}{muted ? ' (dak lantai)' : ''}</span>
                          <ChevronDown className={`h-4 w-4 text-slate-400 ${on ? 'rotate-180' : ''}`} aria-hidden />
                        </button>
                      </td>
                      <td className={`${td} whitespace-nowrap text-right`}>{sizeText(t)}</td>
                      <td className={`${td} text-right`}>{t.list.length}</td>
                      <td className={`${td} whitespace-nowrap text-right`}>{t.kind === 'CAKAR' ? `tebal ${fmt(lo * 100)} cm` : hi - lo < 0.005 ? `${fmt(lo)} m` : `${fmt(lo)} – ${fmt(hi)} m`}</td>
                      <td className={`${td} whitespace-nowrap text-right`}>{t.kind === 'CAKAR' ? `${t.list.length} titik` : `${fmt(t.total)} m`}</td>
                    </tr>
                    {on && t.kind !== 'CAKAR' && (
                      <tr className="border-b border-slate-100 bg-slate-50">
                        <td colSpan={5} className="px-4 py-2 text-xs text-slate-600">
                          {isCol(t.kind) ? 'Tinggi cor' : 'Panjang'} tiap batang (m): {[...len].sort((x, y) => y - x).map((v) => fmt(v)).join(' · ')}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {dak > 0 && (
                <tr>
                  <td className={`${td} font-semibold text-slate-900`}>Dak beton di atas {name(src!)}</td>
                  <td className={`${td} whitespace-nowrap text-right`}>tebal {fmt(st.slab_t * 100)}</td>
                  <td className={`${td} text-right`}>-</td>
                  <td className={`${td} text-right`}>-</td>
                  <td className={`${td} whitespace-nowrap text-right`}>{fmt(dak)} m²</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
