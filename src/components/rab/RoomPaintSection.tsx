'use client';
/**
 * Revisi 20 Des: tab "Warna Cat" di Edit Ruangan — warna cat dinding ruangan (semua sisi / per sisi), muka luar
 * ruangan (diputus dari cat luar universal di Finishing › Pengecatan), dan "Copy Warna dari Ruangan". Dipakai mode 3D "Dicat" (ikon rol cat di kiri atas 3D).
 * Tiap isian warna: kotak warna (color picker), input hex, tombol Paste (tempel hex dari clipboard) dan hapus.
 */
import React from 'react';
import { ClipboardPaste, Copy, X } from 'lucide-react';
import type { RabRoom, RabRoomPaint, RabSiteModel } from '@/types/rab';
import { manholePaintKey, normHex, PAINT_IN_DEFAULT, PAINT_OUT_DEFAULT, paintInFollows, paintedRooms, parapetPaintKey, roomPaintColors, roomParapets } from '@/lib/rab/rabPaint';
import { inFaces, linkFaces, outFaces } from '@/lib/rab/rabPaintFaces';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { PaintFaceRows } from './PaintUniversal';
import { LinkIcon, LinkRow } from './UniversalControls';

const field =
  'h-9 w-full min-w-0 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm uppercase tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';

/** Isian warna: picker + hex + Paste + hapus. value kosong = ikut warna di atasnya (placeholder). */
export function ColorField({
  value,
  placeholder,
  onChange,
  disabled,
  testId,
  label,
}: {
  value?: string | null;
  placeholder: string;
  onChange: (hex: string | undefined) => void;
  disabled?: boolean;
  testId?: string;
  label: string;
}) {
  const cur = normHex(value);
  const [txt, setTxt] = React.useState(cur ?? '');
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => setTxt(cur ?? ''), [cur]);
  const commit = (v: string) => {
    if (!v.trim()) {
      setErr(null);
      onChange(undefined);
      return;
    }
    const h = normHex(v);
    if (!h) {
      setErr('Hex tidak sah (contoh #F4F1EA)');
      return;
    }
    setErr(null);
    onChange(h);
  };
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      const h = normHex(t.match(/#?[0-9a-f]{6}\b|#?[0-9a-f]{3}\b/i)?.[0] ?? t);
      if (!h) {
        setErr('Isi clipboard bukan kode hex warna');
        return;
      }
      setTxt(h);
      setErr(null);
      onChange(h);
    } catch {
      setErr('Browser tidak mengizinkan membaca clipboard — tempel manual (Ctrl+V / tekan lama) di kotak hex');
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <input
          type="color"
          className="h-9 w-10 shrink-0 cursor-pointer rounded-control border-[1.5px] border-slate-200 bg-white p-0.5 disabled:cursor-not-allowed"
          value={cur ?? normHex(placeholder) ?? '#ffffff'}
          disabled={disabled}
          onChange={(e) => {
            setTxt(e.target.value);
            setErr(null);
            onChange(normHex(e.target.value) ?? undefined);
          }}
          aria-label={`Pilih warna ${label}`}
          data-testid={testId ? `${testId}-picker` : undefined}
        />
        <input
          className={field}
          value={txt}
          placeholder={placeholder.toUpperCase()}
          disabled={disabled}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={() => commit(txt)}
          onKeyDown={(e) => e.key === 'Enter' && commit(txt)}
          aria-label={`Hex warna ${label}`}
          data-testid={testId ? `${testId}-hex` : undefined}
        />
        <button
          type="button"
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          disabled={disabled}
          onClick={() => void paste()}
          title="Tempel kode hex dari clipboard"
          data-testid={testId ? `${testId}-paste` : undefined}
        >
          <ClipboardPaste className="h-3.5 w-3.5" /> Paste
        </button>
        {cur && !disabled && (
          <button type="button" className="grid h-9 w-8 shrink-0 place-items-center rounded-control text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => commit('')} aria-label={`Hapus warna ${label}`}>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {err && <span className="text-[0.6875rem] text-red-600">{err}</span>}
    </div>
  );
}

export function RoomPaintSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const p = r.paint || {};
  const sides = roomSideLabels(r, site);
  const parapets = [
    ...roomParapets(site, r).map((e) => ({ key: parapetPaintKey(e.ref), name: e.label.split(' · ').slice(1).join(' · ').replace('Sisi Terbuka', 'Sisi') })),
    ...(r.voids || []).filter((v) => v.kind === 'MANHOLE' && v.parapet?.on).map((v, i) => ({ key: manholePaintKey(v.id), name: `Manhole ${i + 1}` })),
  ];
  // Batch 23: muka luar & dalam ruangan ini yang bisa diputus dari cat universal.
  const outs = outFaces(site).filter((f) => f.roomId === r.id && !(r.area && f.inner && f.part === 'WALL'));
  const ins = inFaces(site).filter((f) => f.roomId === r.id);
  const uni = paintInFollows(site, r) ? normHex(site.universal?.paint_in) : null;
  const linked = (i: number) => !!uni && !p.in_free?.includes(i);
  const inBeams = ins.filter((f) => f.part === 'BEAM');
  const cleanRec = (v?: Record<string, string>) => {
    const e = Object.entries(v || {}).flatMap(([k, c]) => (normHex(c) ? [[k, normHex(c)!] as const] : []));
    return e.length ? Object.fromEntries(e) : undefined;
  };
  const setPaint = (next: RabRoomPaint | undefined) => {
    const clean: RabRoomPaint | undefined = next
      ? {
          ...(normHex(next.all) ? { all: normHex(next.all)! } : {}),
          ...(next.sides && Object.values(next.sides).some((v) => normHex(v))
            ? { sides: Object.fromEntries(Object.entries(next.sides).filter(([, v]) => normHex(v)).map(([k, v]) => [k, normHex(v)!])) }
            : {}),
          ...(cleanRec(next.parapet?.in) || cleanRec(next.parapet?.out)
            ? { parapet: { ...(cleanRec(next.parapet?.in) ? { in: cleanRec(next.parapet?.in) } : {}), ...(cleanRec(next.parapet?.out) ? { out: cleanRec(next.parapet?.out) } : {}) } }
            : {}),
          ...(cleanRec(next.ext) ? { ext: cleanRec(next.ext) } : {}),
          ...(next.in_free?.length ? { in_free: next.in_free } : {}),
          ...(cleanRec(next.beam_in) ? { beam_in: cleanRec(next.beam_in) } : {}),
          ...(cleanRec(next.beam) ? { beam: cleanRec(next.beam) } : {}),
          ...(cleanRec(next.slab) ? { slab: cleanRec(next.slab) } : {}),
          ...(normHex(next.slab_under) ? { slab_under: normHex(next.slab_under)! } : {}),
        }
      : undefined;
    const val = clean && Object.keys(clean).length ? clean : undefined;
    onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, paint: val } : x)) });
  };
  const setParapet = (face: 'in' | 'out', key: string, h?: string) => setPaint({ ...p, parapet: { ...(p.parapet || {}), [face]: { ...(p.parapet?.[face] || {}), [key]: h ?? '' } } });
  // Sisi yang belum berdinding (Terbuka) tidak ada di daftar muka, jadi statusnya diatur langsung.
  const linkSide = (i: number, v: boolean): RabSiteModel => {
    const free = (p.in_free || []).filter((s) => s !== i);
    const paint: RabRoomPaint = v ? { ...p, in_free: free } : { ...p, in_free: [...free, i].sort((a, b) => a - b), sides: { ...(p.sides || {}), [String(i)]: uni! } };
    if (!paint.in_free?.length) delete paint.in_free;
    return { ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, paint } : x)) };
  };
  /** Seluruh ruangan: saat diputus, "Semua sisi" mulai dari warna universal. */
  const linkRoom = (v: boolean): RabSiteModel => {
    const base = v ? linkFaces(site, inBeams, true) : site;
    return {
      ...base,
      rooms: base.rooms.map((x) => {
        if (x.id !== r.id) return x;
        const paint: RabRoomPaint = { ...x.paint };
        delete paint.in_free;
        if (!v) {
          paint.in_free = r.sides.map((_, i) => i);
          paint.all = uni!;
          delete paint.sides;
        }
        return { ...x, paint };
      }),
    };
  };
  const others = paintedRooms(site, r.id);
  const allPh = PAINT_IN_DEFAULT;
  return (
    <div className="flex flex-col gap-3" data-testid="room-paint">
      <div className="rounded-card border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        Warna cat tampil di mode 3D <b>Dicat</b> (ikon rol cat di kiri atas tampilan 3D). Cat dinding juga menutupi parapet dan kolom di sisi itu; balok dan dak punya warna sendiri.
      </div>
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b className="text-xs text-slate-900">Cat dinding dalam {r.name}</b>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Copy className="h-3.5 w-3.5" />
            <select
              className="h-8 max-w-[14rem] rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-xs text-slate-800 disabled:bg-slate-50"
              disabled={readOnly || !others.length}
              value=""
              onChange={(e) => {
                const src = others.find((o) => o.id === e.target.value);
                if (src?.paint) setPaint({ ...(JSON.parse(JSON.stringify(src.paint)) as RabRoomPaint), ext: p.ext, beam: p.beam, slab: p.slab, slab_under: p.slab_under });
              }}
              aria-label="Copy Warna dari Ruangan"
              data-testid="paint-copy-from"
            >
              <option value="">{others.length ? 'Copy Warna dari Ruangan…' : 'Belum ada ruangan lain yang dicat'}</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {roomPaintColors(o).map((c) => c.toUpperCase()).join(', ')}
                </option>
              ))}
            </select>
          </label>
        </div>
        {uni && (
          <LinkRow
            linked={r.sides.every((_, i) => linked(i))}
            readOnly={readOnly}
            text={r.sides.every((_, i) => linked(i)) ? `Ikut cat dalam universal (${uni.toUpperCase()})` : 'Sebagian atau semua sisi diatur sendiri'}
            onChange={(v) => onSite(linkRoom(v))}
            testId="paint-in-room"
          />
        )}
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Semua sisi</span>
          <ColorField label="semua sisi" value={p.all} placeholder={allPh} disabled={readOnly || (!!uni && r.sides.some((_, i) => linked(i)))} onChange={(h) => setPaint({ ...p, all: h })} testId="paint-all" />
        </div>
        <div className="mt-1 text-[0.6875rem] text-slate-500">Per sisi (kosong = ikut “Semua sisi”):</div>
        <div className="grid grid-cols-1 gap-2">
          {sides.map((nm, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">
                Sisi {nm} {uni && <span className="font-medium text-slate-500">{linked(i) ? '· ikut universal' : '· sendiri'}</span>}
              </span>
              <div className="flex min-w-0 items-start gap-1.5">
                <div className="min-w-0 flex-1">
                  <ColorField
                    label={`sisi ${nm}`}
                    value={linked(i) ? null : p.sides?.[String(i)]}
                    placeholder={(linked(i) ? uni : normHex(p.all)) ?? allPh}
                    disabled={readOnly || linked(i)}
                    onChange={(h) => setPaint({ ...p, sides: { ...(p.sides || {}), [String(i)]: h ?? '' } })}
                    testId={`paint-side-${i}`}
                  />
                </div>
                {uni && <LinkIcon linked={linked(i)} disabled={readOnly} name={`sisi ${nm}`} onChange={(v) => onSite(linkSide(i, v))} testId={`paint-side-link-${i}`} />}
              </div>
            </div>
          ))}
        </div>
      </div>
      {inBeams.length > 0 && (
        <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="paint-beam-in">
          <b className="text-xs text-slate-900">Balok tampak di {r.name}</b>
          <PaintFaceRows site={site} faces={inBeams} readOnly={!!readOnly} onSite={onSite} />
        </div>
      )}
      {parapets.length > 0 && (
        <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="paint-parapet">
          <b className="text-xs text-slate-900">Cat dinding parapet {r.name}</b>
          <span className="text-[0.6875rem] text-slate-500">Kosong = muka dalam ikut cat dinding ruangan, muka luar ikut cat luar bangunan.</span>
          {[{ key: '*', name: 'Semua parapet' }, ...parapets].map(({ key, name }) => (
            <div key={key} className="flex min-w-0 flex-col gap-1.5 border-t border-slate-100 pt-2">
              <span className="text-xs font-semibold text-slate-600">{name}</span>
              {(['in', 'out'] as const).map((face) => (
                <div key={face} className="flex min-w-0 flex-col gap-1">
                  <span className="text-[0.6875rem] text-slate-500">{face === 'in' ? 'Muka dalam & puncak' : 'Muka luar'}</span>
                  <ColorField
                    label={`${name} ${face === 'in' ? 'muka dalam' : 'muka luar'}`}
                    value={p.parapet?.[face]?.[key]}
                    placeholder={normHex(p.parapet?.[face]?.['*']) ?? (face === 'out' ? (normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT) : (normHex(p.all) ?? (r.area ? (normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT) : allPh)))}
                    disabled={readOnly}
                    onChange={(h) => setParapet(face, key, h)}
                    testId={`paint-parapet-${face}-${key}`}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {outs.length > 0 && (
        <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="paint-ext-own">
          <b className="text-xs text-slate-900">Muka luar {r.name}</b>
          <span className="text-[0.6875rem] text-slate-500">Mengikuti “Cat muka luar bangunan” di Finishing › Pengecatan. Putuskan untuk memberi warna sendiri.</span>
          <PaintFaceRows site={site} faces={outs} readOnly={!!readOnly} onSite={onSite} />
        </div>
      )}
    </div>
  );
}
