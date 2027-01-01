'use client';

/** Halaman klien (/lihat/<token>): rumah 3D & denah 2D, hanya lihat, tanpa login dan tanpa database lokal. */
import dynamic from 'next/dynamic';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Map as MapIcon, Maximize, Minus, Plus } from 'lucide-react';
import { setFinishAssets } from '@/lib/rab/rabAssets';
import { checkLink, openLink, type LinkDenied, type LinkOpened } from '@/lib/rab/rabClientLink';
import { floorName } from '@/lib/rab/rabFloors';
import { isFreeRoom } from '@/lib/rab/rabGeom';
import { PDF_STROKE, viewPrims } from '@/lib/rab/rabPdf';
import { drawFloor, floorKey, floorsOf, roomPolyOf, type Prim } from '@/lib/rab/rabPlan';
import type { RabSiteModel } from '@/types/rab';
import { usePanZoom } from './usePanZoom';

const Dwg3DView = dynamic(() => import('./Dwg3DView').then((m) => m.Dwg3DView), {
  ssr: false,
  loading: () => <Center>Memuat rumah 3D…</Center>,
});

function Center({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 grid place-items-center bg-slate-50 px-6 text-center text-sm text-slate-600">{children}</div>;
}
const nothing = () => undefined;
/** Struktur lengkap, sama dengan Unduh 3D & foto penawaran. */
const SHOW = { gantung: true };

/** Seberapa sering halaman yang terbuka menanyakan izinnya. */
const CHECK_MS = 20_000;
const DENIED: Record<LinkDenied, [string, string]> = {
  NONE: ['Tautan tidak berlaku', 'Tautan ini sudah dicabut atau tidak lengkap. Minta tautan baru ke kontraktor Anda.'],
  RESTRICTED: ['Akses ditutup', 'Pemilik desain sedang menutup akses lewat tautan ini. Hubungi kontraktor Anda bila masih perlu melihatnya.'],
  EXPIRED: ['Masa berlaku habis', 'Waktu untuk membuka tautan ini sudah habis. Minta kontraktor Anda memperpanjangnya.'],
  DEVICE: ['Terkunci di perangkat lain', 'Tautan ini hanya bisa dibuka di perangkat yang pertama kali membukanya. Buka di perangkat dan browser itu, atau minta kontraktor Anda melepas perangkat lama.'],
};

export function ClientViewer({ token }: { token: string }) {
  const [state, setState] = useState<{ k: 'LOAD' } | { k: 'NO'; why: LinkDenied } | { k: 'ERR'; m: string } | { k: 'OK'; r: LinkOpened }>({ k: 'LOAD' });
  const asked = useRef('');
  const load = () => {
    setState({ k: 'LOAD' });
    openLink(token).then(
      (r) => {
        if (r.state !== 'OK') return setState({ k: 'NO', why: r.state });
        setFinishAssets(r.snapshot.assets ?? []);
        setState({ k: 'OK', r });
      },
      (e) => setState({ k: 'ERR', m: e instanceof Error ? e.message : 'Gagal memuat.' })
    );
  };
  useEffect(() => {
    if (asked.current === token) return; // sekali per tautan (hitungan "dibuka" tidak dobel)
    asked.current = token;
    load();
  }, [token]);

  // Permission diubah atau waktunya habis selagi halaman terbuka: tampilan ditutup, tidak menunggu dimuat ulang.
  const open = state.k === 'OK' ? state.r : null;
  useEffect(() => {
    if (!open) return;
    let off = false;
    const close = (why: LinkDenied) => !off && setState({ k: 'NO', why });
    const check = () => void checkLink(token).then((s) => s && s !== 'OK' && close(s), nothing);
    const seen = () => document.visibilityState === 'visible' && check();
    const every = window.setInterval(check, CHECK_MS);
    // Lewat batas waktu saat offline pun tetap ditutup; batas yang baru diperpanjang ditanyakan dulu ke server.
    const late = () => {
      const quiet = new Promise<null>((done) => window.setTimeout(() => done(null), 3000));
      void Promise.race([checkLink(token), quiet]).then((s) => s !== 'OK' && close(s ?? 'EXPIRED'), () => close('EXPIRED'));
    };
    const end = open.left != null && open.left * 1000 < 2 ** 31 - 1 ? window.setTimeout(late, Math.max(0, open.left * 1000) + 500) : 0;
    document.addEventListener('visibilitychange', seen);
    return () => {
      off = true;
      window.clearInterval(every);
      window.clearTimeout(end);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [open, token]);

  if (state.k === 'OK') return <Viewer title={state.r.title} at={state.r.updated_at} until={state.r.expires_at} snap={state.r.snapshot} />;
  return (
    <main className="fixed inset-0 bg-slate-50" data-testid="client-viewer-msg">
      <Center>
        {state.k === 'LOAD' ? (
          'Membuka rumah…'
        ) : (
          <div className="max-w-sm">
            <h1 className="text-lg font-bold text-slate-900">{state.k === 'NO' ? DENIED[state.why][0] : 'Belum bisa dibuka'}</h1>
            <p className="mt-1">{state.k === 'NO' ? DENIED[state.why][1] : state.m}</p>
            {(state.k === 'ERR' || state.why !== 'NONE') && (
              <button type="button" className="mt-3 min-h-[44px] rounded-control bg-primary px-5 font-semibold text-primary-fg" onClick={load}>
                Coba lagi
              </button>
            )}
          </div>
        )}
      </Center>
    </main>
  );
}

function Viewer({ title, at, until, snap }: { title: string; at: string; until: string | null; snap: LinkOpened['snapshot'] }) {
  const { site, opts } = snap;
  const floors = useMemo(() => floorsOf(site), [site]);
  const [tab, setTab] = useState<'3D' | '2D'>('3D');
  const [sel, setSel] = useState<number | null>(null); // null = seluruh rumah
  const [mobile, setMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const on = () => setMobile(window.innerWidth < 768);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => {
    document.title = title;
  }, [title]);
  const floor2 = sel ?? floors.find((f) => f >= 1) ?? floors[0] ?? 1;
  const chip = (on: boolean) => `min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;

  return (
    <main className="fixed inset-0 flex flex-col bg-slate-50" data-testid="client-viewer">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">{title}</h1>
          <p className="text-xs text-slate-500">Desain per {new Date(at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<span className="max-sm:hidden"> · hanya lihat</span>{until && <span data-testid="client-until"> · bisa dibuka sampai {new Date(until).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}</p>
        </div>
        {opts.plan && (
          <div className="flex rounded-control border border-slate-200 bg-slate-50 p-0.5" role="tablist" aria-label="Tampilan">
            {(['3D', '2D'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-control px-3 text-xs font-semibold [&_svg]:h-4 [&_svg]:w-4 ${tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`} data-testid={`client-tab-${k}`}>
                {k === '3D' ? <Box /> : <MapIcon />} {k === '3D' ? '3D' : 'Denah'}
              </button>
            ))}
          </div>
        )}
        {(floors.length > 1 || tab === '3D') && (
          <div className="flex w-full gap-1.5 overflow-x-auto sm:w-auto" role="group" aria-label="Lantai">
            {tab === '3D' && (
              <button type="button" className={chip(sel === null)} aria-pressed={sel === null} onClick={() => setSel(null)} data-testid="client-floor-all">
                Seluruh rumah
              </button>
            )}
            {floors.map((f) => (
              <button key={f} type="button" className={chip(tab === '3D' ? sel === f : floor2 === f)} aria-pressed={tab === '3D' ? sel === f : floor2 === f} onClick={() => setSel(f)} data-testid={`client-floor-${f}`}>
                {floorName(site, f)}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {tab === '3D' ? (
          <Dwg3DView site={site} showStruct show={SHOW} floor={sel ?? floors[floors.length - 1] ?? 1} level={sel === null ? 'ALL' : 'FLOOR'} selectedRoomId={null} onPickRoom={nothing} mobile={mobile} locked lockRooms onWalkFloor={(f) => setSel((v) => (v === null ? null : f))} first={{ render: 'REAL', wall: 'UP', paint: 'ON' }} />
        ) : (
          <Plan2D key={floor2} site={site} floor={floor2} dims={opts.dims} />
        )}
      </div>
    </main>
  );
}

const rad = (a: number) => (a * Math.PI) / 180;
function prim(p: Prim, i: number) {
  const c = PDF_STROKE[p.layer];
  if (p.k === 'L') return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.c ?? c} strokeWidth={(p.layer === 'DIMENSI' ? 0.016 : 0.025) * (p.w ?? 1)} />;
  if (p.k === 'A') {
    const sweep = (((p.a1 - p.a0) % 360) + 360) % 360;
    const at = (a: number) => `${p.cx + p.r * Math.cos(rad(a))} ${p.cy + p.r * Math.sin(rad(a))}`;
    return <path key={i} d={`M ${at(p.a0)} A ${p.r} ${p.r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(p.a1)}`} fill="none" stroke={c} strokeWidth={0.015} />;
  }
  return (
    <text key={i} x={p.x} y={p.y} fontSize={p.h} textAnchor="middle" dominantBaseline="middle" fill={c} fontWeight={p.h > 0.2 ? 700 : p.layer === 'DIMENSI' ? 600 : 400} transform={p.rot ? `rotate(${p.rot} ${p.x} ${p.y})` : undefined}>
      {p.text}
    </text>
  );
}

/** Denah 2D: geser, cubit / roda untuk zoom. */
function Plan2D({ site, floor, dims }: { site: RabSiteModel; floor: number; dims: boolean }) {
  const d = useMemo(() => {
    // Denah bersih untuk klien: tanpa garis as, struktur, kelistrikan, pemipaan & peil.
    const v = viewPrims(site, floor, {
      showStruct: false,
      beam: [],
      extra: ['BERSIH', 'NO_PEIL', 'NO_LISTRIK', 'NO_PIPA'],
      viewStair: false,
      viewRoom: false,
      dims,
      dimModes: site.dim_modes?.length ? site.dim_modes : [site.dim_mode ?? 'INTERSECTION'],
    });
    return { pos: drawFloor(site, floor).pos, prims: dims ? v.prims : v.prims.filter((p) => !(p.k === 'T' && /\d\s*[×x]\s*\d/.test(p.text))), b: v.bounds };
  }, [site, floor, dims]);
  const home = useMemo(() => ({ x: d.b.x0 - 1.4, y: d.b.y0 - 1.4, w: d.b.x1 - d.b.x0 + 2.8, h: d.b.y1 - d.b.y0 + 2.8 }), [d]);
  const { ref: svg, vb, setVb, zoom, down, move, up } = usePanZoom(home);
  const btn = 'grid h-11 w-11 place-items-center rounded-card border border-slate-200 bg-white text-slate-700 shadow-md hover:bg-slate-50 [&_svg]:h-5 [&_svg]:w-5';

  return (
    <div className="absolute inset-0 bg-white">
      <svg
        ref={svg}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
        role="img"
        aria-label={`Denah ${floorName(site, floor)}`}
        data-testid="client-plan"
        onPointerDown={down}
        onPointerMove={(e) => void move(e)}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {site.rooms
          .filter((r) => floorKey(r) === floor)
          .map((r) => {
            const rc = d.pos.get(r.id);
            if (!rc) return null;
            return isFreeRoom(r) ? (
              <polygon key={r.id} points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')} fill="#fef9c3" fillOpacity={0.55} />
            ) : (
              <rect key={r.id} x={rc.x} y={rc.y} width={rc.w} height={rc.h} fill="#fef9c3" fillOpacity={0.55} />
            );
          })}
        {d.prims.map(prim)}
      </svg>
      <div className="absolute bottom-4 right-4 flex flex-col gap-2">
        <button type="button" className={btn} onClick={() => zoom(1.4)} aria-label="Perbesar">
          <Plus />
        </button>
        <button type="button" className={btn} onClick={() => zoom(1 / 1.4)} aria-label="Perkecil">
          <Minus />
        </button>
        <button type="button" className={btn} onClick={() => setVb(home)} aria-label="Tampilkan seluruh denah">
          <Maximize />
        </button>
      </div>
    </div>
  );
}
