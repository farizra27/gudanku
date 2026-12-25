'use client';
/** Filter Besi Tulangan di denah: tulangan & begel kolom, sloof, dan balok serta besi pelat (tampak atas) dengan keterangan isinya. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { buildModel3, GROUND } from '@/lib/rab/rab3d';
import { REBAR3_COLOR, type Rebar3Cage, type Rebar3Type } from '@/lib/rab/rab3dRebar';
import { kindText, rebarSpec } from '@/lib/rab/rabRebar';
import { isMat } from '@/lib/rab/rabRebarMat';
import { planShows, rebarEl, rebarEls, type RebarEl } from '@/lib/rab/rabRebarInfo';

const n3 = (v: number) => Math.round(v * 1000) / 1000;
const isCol = (c: Rebar3Cage) => c.kind === 'K1' || c.kind === 'KP';

/** Sudut beton elemen di denah, dilebihkan `m` meter. */
function corners(e: RebarEl, m: number): string {
  const { a, b } = e.s;
  if (!b) {
    const [x, y] = [e.p.w / 2 + m, e.p.h / 2 + m];
    return `${a[0] - x},${a[1] - y} ${a[0] + x},${a[1] - y} ${a[0] + x},${a[1] + y} ${a[0] - x},${a[1] + y}`;
  }
  const u = [(b[0] - a[0]) / e.s.len, (b[1] - a[1]) / e.s.len];
  const h = e.p.w / 2 + m;
  return [[a, 1], [b, 1], [b, -1], [a, -1]].map(([q, s]) => `${(q as number[])[0] - u[1] * h * (s as number)},${(q as number[])[1] + u[0] * h * (s as number)}`).join(' ');
}
/** Sorotan elemen terpilih di denah. */
export function RebarSelMark({ site, sel, k }: { site: RabSiteModel; sel: string | null; k: number }) {
  const e = rebarEl(site, sel);
  return e && <polygon points={corners(e, 0.02)} fill="#facc15" fillOpacity={0.45} stroke="#f59e0b" strokeWidth={0.025 * k} strokeLinejoin="round" pointerEvents="none" data-testid="rebar-sel" />;
}

export function RebarPlanLayer({ site, floor, lowest, k, onPick, noCol = false }: { site: RabSiteModel; floor: number; lowest: boolean; k: number; /** Klik kolom/balok; koordinat layar. */ onPick?: (e: React.PointerEvent) => void; /** Kolom diklik lewat panel Edit Kolom. */ noCol?: boolean }) {
  const cages = React.useMemo(() => {
    try {
      return buildModel3(site, { struct: true, show: { besi: true } }).rebar || [];
    } catch (e) {
      console.error('[RebarPlan] gagal menghitung besi', e);
      return [];
    }
  }, [site]);
  const { paths, mats, dots, labels } = React.useMemo(() => {
    // Sama dengan filter Balok di denah: balok lantai N berada di bawah dak lantai N.
    const mine = cages.filter((c) => (c.kind === 'SLOOF' || c.kind === 'CAKAR' ? lowest && c.floor === GROUND : c.kind === 'INDUK' || c.kind === 'ANAK' ? c.floor === floor - 1 : c.floor === floor));
    const paths: Record<Rebar3Type, string[]> = { UTAMA: [], BEGEL: [], STEK: [], SIKU: [] };
    const mats: Record<Rebar3Type, string[]> = { UTAMA: [], BEGEL: [], STEK: [], SIKU: [] };
    const dots: [number, number, number][] = [];
    const labels: { x: number; y: number; a: number; t: string; low: boolean }[] = [];
    for (const c of mine) {
      const mat = isMat(c.kind);
      const seen = new Set<string>();
      let long: Rebar3Cage['bars'][number] | null = null;
      let len = 0;
      for (const b of c.bars) {
        const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]);
        if (L < 0.002) {
          if (isCol(c) && b.type === 'UTAMA' && Math.abs(b.b[2] - b.a[2]) > 0.2) dots.push([n3(b.a[0]), n3(b.a[1]), b.r]);
          continue;
        }
        if (isCol(c) && b.type !== 'BEGEL') continue;
        // Batang & begel yang bertumpuk dari atas cukup digambar sekali.
        const d = `M${n3(b.a[0])} ${n3(b.a[1])}L${n3(b.b[0])} ${n3(b.b[1])}`;
        const r = `M${n3(b.b[0])} ${n3(b.b[1])}L${n3(b.a[0])} ${n3(b.a[1])}`;
        if (seen.has(d) || seen.has(r)) continue;
        seen.add(d);
        (mat ? mats : paths)[b.type].push(d);
        if (b.type === 'UTAMA' && L > len) [long, len] = [b, L];
      }
      if (long && len > 1) {
        let a = (Math.atan2(long.b[1] - long.a[1], long.b[0] - long.a[0]) * 180) / Math.PI;
        if (a > 90.1 || a <= -89.9) a += 180;
        labels.push({ x: (long.a[0] + long.b[0]) / 2, y: (long.a[1] + long.b[1]) / 2, a, t: kindText(c.kind, rebarSpec(site, c.kind)), low: c.kind === 'GANTUNG' });
      }
    }
    return { paths, mats, dots, labels };
  }, [cages, floor, lowest, site]);
  const gaps = React.useMemo(() => rebarEls(site).filter((e) => (e.s.own || e.s.own_d) && planShows(e, floor, lowest)), [site, floor, lowest]);
  const els = React.useMemo(() => (onPick ? rebarEls(site).filter((e) => planShows(e, floor, lowest) && (!noCol || !!e.s.b)).sort((a, b) => Number(!a.s.b) - Number(!b.s.b)) : []), [site, floor, lowest, onPick, noCol]);
  return (
    <>
    <g data-testid="rebar-plan-layer" pointerEvents="none">
      {(['BEGEL', 'UTAMA', 'SIKU'] as const).map((t) => (
        <path key={`m${t}`} d={mats[t].join('')} fill="none" stroke={REBAR3_COLOR[t]} strokeWidth={0.008} strokeOpacity={0.4} />
      ))}
      {(['BEGEL', 'UTAMA'] as const).map((t) => (
        <path key={t} d={paths[t].join('')} fill="none" stroke={REBAR3_COLOR[t]} strokeWidth={t === 'BEGEL' ? 0.008 : 0.013} />
      ))}
      {dots.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={Math.max(r, 0.007)} fill={REBAR3_COLOR.UTAMA} />
      ))}
      {gaps.map((e) => {
        const [a, b] = [e.s.a, e.s.b ?? e.s.a];
        const g = e.s.b ? (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI : 0;
        return (
          <text key={e.key} transform={`translate(${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}) rotate(${g > 90.1 || g <= -89.9 ? g + 180 : g})`} y={0.34 * k} fontSize={0.11 * k} fontWeight={700} textAnchor="middle" fill="#0f766e" stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" data-testid="rebar-own-label">
            begel sendiri {[e.s.own_d ? `Ø${e.s.d}` : '', e.s.own ? `${(Math.round(e.s.s * 1000) / 10).toLocaleString('id-ID')} cm` : ''].filter(Boolean).join(' · ')}
          </text>
        );
      })}
      {labels.map((l, i) => (
        <text key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.a})`} y={(l.low ? 0.2 : -0.1) * k} fontSize={0.11 * k} fontWeight={600} textAnchor="middle" fill="#7f1d1d" stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke">
          {l.t}
        </text>
      ))}
    </g>
    {onPick && (
      <g data-testid="rebar-hit">
        {els.map((e) => (
          <polygon key={e.key} points={corners(e, 0.05)} fill="transparent" className="cursor-pointer" onPointerDown={onPick} data-key={e.key} />
        ))}
      </g>
    )}
    </>
  );
}
