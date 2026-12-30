'use client';

/** Filter Balok Induk & Anak di kanvas Editor DWG: warna per jenis, kode tipe, dan ukurannya. Hanya tampilan. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { MEMBER, mainBeams, memberLabelAt, memberPoly, sizeText } from '@/lib/rab/rabStructPlan';

export function MainBeamLayer({ site, floor, k }: { site: RabSiteModel; floor: number; /** Skala tulisan. */ k: number }) {
  const list = React.useMemo(() => mainBeams(site, floor), [site, floor]);
  return (
    <g pointerEvents="none" data-testid="main-beam-layer">
      {list.map((m) => (
        <polygon key={m.id} points={memberPoly(m)} fill={MEMBER[m.kind].color} fillOpacity={0.35} stroke={MEMBER[m.kind].color} strokeWidth={0.02} data-kind={m.kind} />
      ))}
      {list.map((m) => {
        const t = memberLabelAt(m);
        const text = `${m.tag} · ${sizeText(m)}`;
        const f = 0.15 * k;
        if (m.len < text.length * f * 0.5) return null;
        return (
          <text key={m.id} transform={`translate(${t.x} ${t.y}) rotate(${t.a})`} y={-m.w / 2 - f * 0.45} textAnchor="middle" fontSize={f} fontWeight={700} fill={MEMBER[m.kind].color} stroke="#ffffff" strokeWidth={f * 0.22} paintOrder="stroke">
            {text}
          </text>
        );
      })}
    </g>
  );
}
