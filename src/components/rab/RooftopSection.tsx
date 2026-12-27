'use client';

/**
 * Revisi 14 Des: pengaturan Rooftop di Edit Ruangan ruangan "Rooftop".
 * Revisi 15 Des: dipecah menjadi isi tab (Rooftop · Void Kuda-kuda · Manhole), mendukung beberapa rooftop dalam satu
 * lantai, atap pelana satu sisi / gabungan, sembunyikan kuda-kuda, dan pintu/parapet/tangga monyet manhole.
 */
import { facadeOf, sideName, trueName } from '@/lib/rab/rabFacing';
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ManholeDoor, RabRoof, RabRoom, RabSiteModel, RabVoid, RoofKind, RoofLineKind, TopRoofMaterial } from '@/types/rab';
import {
  addExtraRooftop,
  alignKuda,
  autoLinesToManual,
  kudaMargins,
  resetRoofLines,
  type KudaAlign,
  kudaVoid,
  MANHOLE_DOOR_LABEL,
  newRoofLine,
  patchRoof,
  patchVoid,
  rectVoidPts,
  resizeVoid,
  ROOF_KIND_LABEL,
  ROOF_LINE_LABEL,
  roofBox,
  roofOf,
  roofSlopes,
  TOP_ROOF_LABEL,
  voidBox,
} from '@/lib/rab/rabRooftop';
import { rabUid } from '@/lib/rab/rabStore';
import { DraftNumber } from './RabUi';
import { RoofFrameSection } from './RoofFrameSection';
import { RoofElevationView, RoofMaterialSection } from './RoofMaterialSection';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

type P = { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void };

function voidHelpers({ site, room: r, onSite }: P) {
  const setV = (v: RabVoid | undefined, f: (v: RabVoid) => RabVoid) => v && onSite(patchVoid(site, r.id, v.id, f));
  const addVoid = (kind: 'KUDA' | 'MANHOLE') => {
    const w = kind === 'KUDA' ? Math.max(1, Number(r.width) - 2) : 0.6;
    const l = kind === 'KUDA' ? Math.max(1, Number(r.length) - 2) : 0.6;
    const x = kind === 'KUDA' ? (Number(r.width) - w) / 2 : 0.2;
    const y = kind === 'KUDA' ? (Number(r.length) - l) / 2 : 0.2;
    const nv: RabVoid = { id: rabUid(), kind, ...(kind === 'KUDA' ? { wall: { on: true, h: 1.2 } } : { door: 'SWING_1' as ManholeDoor }), pts: rectVoidPts(x, y, w, l) };
    onSite({ ...site, rooms: site.rooms.map((x0) => (x0.id === r.id ? { ...x0, voids: [...(x0.voids || []), nv] } : x0)) });
  };
  const delVoid = (v: RabVoid) => onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, voids: (x.voids || []).filter((y) => y.id !== v.id) } : x)) });
  return { setV, addVoid, delVoid };
}

/** Tab "Rooftop": jenis atap, overhang, kemiringan / tinggi sisi, sembunyikan kuda-kuda, garis atap manual, rooftop lain. */
export function RooftopRoofTab(props: P) {
  const { site, room: r, readOnly, onSite } = props;
  const roof = roofOf(site, r);
  if (!roof) return null;
  const set = (p: Partial<RabRoof>) => onSite(patchRoof(site, r.id, p));
  const bx = roofBox(site, undefined, r);
  const sl = bx ? roofSlopes(roof, bx) : [];
  const lines = roof.lines || [];
  const setLines = (next: typeof lines) => set({ lines: next.length ? next : undefined });
  return (
    <div className="flex flex-col gap-3" data-testid="rooftop-roof-tab">
      <div className="grid grid-cols-2 gap-2">
        <label className={`${lbl} col-span-2`}>
          Jenis atap
          <select className={field} disabled={readOnly} value={roof.kind} onChange={(e) => set({ kind: e.target.value as RoofKind })} data-testid="roof-kind">
            {(Object.keys(ROOF_KIND_LABEL) as RoofKind[]).map((k) => (
              <option key={k} value={k}>
                {ROOF_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Overhang / overstek (m)
          <DraftNumber value={roof.overhang} decimals={2} disabled={readOnly} onCommit={(v) => set({ overhang: Math.max(0, v) })} className={`${field} text-right`} aria-label="Overstek atap" data-testid="roof-overhang" />
        </label>
        <label className={lbl}>
          Kemiringan (°)
          <DraftNumber value={roof.pitch} decimals={0} disabled={readOnly || roof.kind === 'DATAR'} onCommit={(v) => set({ pitch: Math.max(0, Math.min(60, v)) })} className={`${field} text-right`} aria-label="Kemiringan atap" />
        </label>
        {roof.kind === 'PELANA_1' && (
          <>
            <label className={lbl}>
              Sisi tinggi
              <select className={field} disabled={readOnly} value={roof.high || 'U'} onChange={(e) => set({ high: e.target.value as RabRoof['high'] })} data-testid="roof-high">
                {(['U', 'S', 'T', 'B'] as const).map((c) => (
                  <option key={c} value={c}>
                    {trueName(site, c)} ({sideName(facadeOf(site), c).toLowerCase()})
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Tinggi naik / kuda-kuda (m)
              <DraftNumber value={sl[0] ? Math.round(sl[0].rise * 100) / 100 : 0} decimals={2} disabled={readOnly} onCommit={(v) => set({ rise1: Math.max(0.1, v) })} className={`${field} text-right`} aria-label="Tinggi naik atap" data-testid="roof-rise1" />
            </label>
          </>
        )}
        {roof.kind === 'PELANA_GABUNG' && (
          <>
            <label className={lbl}>
              Tinggi sisi 1 (m)
              <DraftNumber value={sl[0] ? Math.round(sl[0].rise * 100) / 100 : 0} decimals={2} disabled={readOnly} onCommit={(v) => set({ rise1: Math.max(0.1, v) })} className={`${field} text-right`} aria-label="Tinggi sisi 1" data-testid="roof-rise1" />
            </label>
            <label className={lbl}>
              Tinggi sisi 2 (m)
              <DraftNumber value={sl[1] ? Math.round(sl[1].rise * 100) / 100 : 0} decimals={2} disabled={readOnly} onCommit={(v) => set({ rise2: Math.max(0.1, v) })} className={`${field} text-right`} aria-label="Tinggi sisi 2" data-testid="roof-rise2" />
            </label>
            <label className={`${lbl} col-span-2`}>
              Letak nok (% dari sisi 1)
              <DraftNumber value={Math.round((Number(roof.ridge_at) || 0.5) * 100)} decimals={0} disabled={readOnly} onCommit={(v) => set({ ridge_at: Math.max(10, Math.min(90, v)) / 100 })} className={`${field} text-right`} aria-label="Letak nok" />
            </label>
          </>
        )}
      </div>
      {bx && (
        <p className="rounded-control bg-white p-2 text-xs leading-relaxed text-slate-600" data-testid="roof-info">
          Denah atap {fmt((bx.x1 - bx.x0) * (bx.y1 - bx.y0))} m²
          {sl.length ? ` · ${sl.map((q, i) => `bidang ${i + 1}: ${fmt(q.len)} × √(${fmt(q.run)}² + ${fmt(q.rise)}²)`).join(' · ')}` : ` ÷ cos ${roof.kind === 'DATAR' ? 0 : roof.pitch}°`}
        </p>
      )}
      <RoofMaterialSection {...props} />
      <RoofFrameSection {...props} />
      <RoofElevationView site={site} />
      <p className="text-xs text-slate-500">Garis Eaves, Ridge &amp; Hip dibuat otomatis dari void + overstek. Tambah garis manual (mis. Valley untuk atap bentuk L); koordinat meter denah.</p>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2 rounded-control bg-violet-50 p-2 text-xs text-violet-800" data-testid="roof-edit-mode">
          {roof.manual_only ? (
            <>
              <span className="flex-1">Garis atap mode edit bebas: klik garis di kanvas untuk geser, tambah titik, atau hapus.</span>
              <button type="button" className="font-semibold underline" onClick={() => onSite(resetRoofLines(site, r.id))} data-testid="roof-reset-auto">
                Kembalikan otomatis
              </button>
            </>
          ) : (
            <>
              <span className="flex-1">Ingin mengubah bentuk atap? Ubah garis otomatis jadi garis yang bisa diedit di kanvas.</span>
              <button type="button" className="font-semibold underline" onClick={() => onSite(autoLinesToManual(site, r.id))} data-testid="roof-to-manual">
                Edit garis atap
              </button>
            </>
          )}
        </div>
      )}
      {lines.map((ln) => (
        <div key={ln.id} className="grid grid-cols-2 items-end gap-2 rounded-control bg-white p-2" data-testid="roof-line-row">
          <label className={`${lbl} col-span-2`}>
            Jenis garis
            <select className={field} disabled={readOnly} value={ln.kind} onChange={(e) => setLines(lines.map((x) => (x.id === ln.id ? { ...x, kind: e.target.value as RoofLineKind } : x)))}>
              {(Object.keys(ROOF_LINE_LABEL) as RoofLineKind[]).map((k) => (
                <option key={k} value={k}>
                  {ROOF_LINE_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          {(['x1', 'y1', 'x2', 'y2'] as const).map((key) => (
            <label key={key} className={lbl}>
              {key.toUpperCase()}
              <DraftNumber value={ln[key]} decimals={2} disabled={readOnly} onCommit={(v) => setLines(lines.map((x) => (x.id === ln.id ? { ...x, [key]: v } : x)))} className={`${field} text-right`} aria-label={`${key} garis atap`} />
            </label>
          ))}
          {!readOnly && (
            <button type="button" className="col-span-2 flex items-center justify-end gap-1 text-xs text-red-600" onClick={() => setLines(lines.filter((x) => x.id !== ln.id))}>
              <Trash2 size={14} /> Hapus garis
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="min-h-[32px] rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => {
              const b = bx ?? { x0: 0, y0: 0, x1: 2, y1: 2 };
              setLines([...lines, newRoofLine('VALLEY', [b.x0, b.y0], [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])]);
            }}
            data-testid="roof-line-add"
          >
            + Garis atap manual
          </button>
          <button type="button" className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-violet-200 bg-white px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50" onClick={() => onSite(addExtraRooftop(site, r))} data-testid="rooftop-add-extra">
            <Plus className="h-3.5 w-3.5" /> Rooftop lain di lantai ini
          </button>
        </div>
      )}
    </div>
  );
}

/** Tab "Void Kuda-kuda": ukuran P × L × T (T = tinggi dinding kuda-kuda). Railing & Ruangan Dak Lantai disisipkan pemanggil. */
export function RooftopKudaTab(props: P & { children?: React.ReactNode }) {
  const { room: r, readOnly } = props;
  const { setV, addVoid, delVoid } = voidHelpers(props);
  const kv = kudaVoid(r);
  const roof = roofOf(props.site, r);
  return (
    <div className="flex flex-col gap-3" data-testid="rooftop-kuda-tab">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">Kuda-kuda punya kolom &amp; balok sendiri (dinding kuda-kuda = dinding pemikul atap).</span>
        {!readOnly &&
          (kv ? (
            <button type="button" className="shrink-0 text-xs text-red-600 hover:underline" onClick={() => delVoid(kv)}>
              Hapus void
            </button>
          ) : (
            <button type="button" className="shrink-0 text-xs font-semibold text-violet-700 hover:underline" onClick={() => addVoid('KUDA')} data-testid="rooftop-add-kuda">
              + Void kuda-kuda
            </button>
          ))}
      </div>
      {kv && (
        <div className="grid grid-cols-3 gap-2">
          <label className={lbl}>
            P (m)
            <DraftNumber value={Math.round(voidBox(kv).w * 1000) / 1000} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => resizeVoid(x, Math.max(0.3, v), voidBox(x).l))} className={`${field} text-right`} aria-label="Panjang void kuda-kuda" data-testid="kuda-w" />
          </label>
          <label className={lbl}>
            L (m)
            <DraftNumber value={Math.round(voidBox(kv).l * 1000) / 1000} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => resizeVoid(x, voidBox(x).w, Math.max(0.3, v)))} className={`${field} text-right`} aria-label="Lebar void kuda-kuda" />
          </label>
          <label className={lbl}>
            T (m)
            <DraftNumber value={kv.wall?.h ?? 1.2} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => ({ ...x, wall: { on: true, h: Math.max(0, v) } }))} className={`${field} text-right`} aria-label="Tinggi kuda-kuda" data-testid="kuda-h" />
          </label>
        </div>
      )}
      {/* Revisi 16 Des: centang "Ada dinding kuda-kuda" diganti filter tampilan saja; dinding kuda-kuda tetap masuk RAB. */}
      {roof && (
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <input type="checkbox" disabled={readOnly} checked={!roof.hide_kuda} onChange={(e) => props.onSite(patchRoof(props.site, r.id, { hide_kuda: !e.target.checked || undefined }))} data-testid="roof-show-kuda" />
          Tampilkan Kuda2
          <span className="font-normal text-slate-500">(filter tampilan denah; hitungan RAB tetap)</span>
        </label>
      )}
      {kv && <KudaAlignBox {...props} />}
      {props.children}
    </div>
  );
}

/** Revisi 15 Des: info jarak void kuda-kuda / tritisan ke tepi dak + rata kiri/tengah/kanan dengan margin. */
function KudaAlignBox({ site, room: r, readOnly, onSite }: P) {
  const [margin, setMargin] = React.useState(0);
  const m = kudaMargins(site, r);
  if (!m) return null;
  const btn = 'min-h-[30px] rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const go = (a: KudaAlign) => onSite(alignKuda(site, r.id, a, margin));
  const tri = (v: number) => (v - m.overhang >= 0 ? `tepi atap ${fmt(v - m.overhang)} m` : `atap lewat dak ${fmt(m.overhang - v)} m`);
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="kuda-align">
      <div className="text-xs font-bold text-slate-700">Posisi terhadap dak</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600" data-testid="kuda-margins">
        <span>Kiri: {fmt(m.kiri)} m ({tri(m.kiri)})</span>
        <span>Kanan: {fmt(m.kanan)} m ({tri(m.kanan)})</span>
        <span>Atas: {fmt(m.atas)} m ({tri(m.atas)})</span>
        <span>Bawah: {fmt(m.bawah)} m ({tri(m.bawah)})</span>
      </div>
      <label className={lbl}>
        Jarak dari tepi dak (m)
        <DraftNumber value={margin} decimals={2} disabled={readOnly} onCommit={(v) => setMargin(Math.max(0, v))} className={`${field} text-right`} aria-label="Margin rata kuda-kuda" data-testid="kuda-align-margin" />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['KIRI', 'Rata kiri'],
            ['TENGAH_H', 'Tengah ↔'],
            ['KANAN', 'Rata kanan'],
            ['ATAS', 'Rata atas'],
            ['TENGAH_V', 'Tengah ↕'],
            ['BAWAH', 'Rata bawah'],
          ] as [KudaAlign, string][]
        ).map(([a, t]) => (
          <button key={a} type="button" className={btn} disabled={readOnly} onClick={() => go(a)} data-testid={`kuda-align-${a}`}>
            {t}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">Void kuda-kuda juga bisa digeser dengan drag di kanvas (pilih ruangan rooftop dulu); garis atap ikut bergeser.</p>
    </div>
  );
}

/** Tab "Manhole": ukuran, pintu manhole (tampak tidur), parapet keliling, tangga monyet. */
export function RooftopManholeTab(props: P) {
  const { room: r, readOnly } = props;
  const { setV, addVoid, delVoid } = voidHelpers(props);
  const list = (r.voids || []).filter((v) => v.kind === 'MANHOLE');
  return (
    <div className="flex flex-col gap-3" data-testid="rooftop-manhole-tab">
      <p className="text-xs text-slate-500">Geser manhole dengan drag di kanvas. Pintu manhole digambar tampak tidur (tutup lubang).</p>
      {list.map((mh, i) => (
        <div key={mh.id} className="grid grid-cols-2 gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="manhole-row">
          <div className="col-span-2 flex items-center justify-between text-xs font-bold text-slate-700">
            Manhole {i + 1}
            {!readOnly && (
              <button type="button" className="text-xs font-normal text-red-600 hover:underline" onClick={() => delVoid(mh)}>
                Hapus
              </button>
            )}
          </div>
          <label className={lbl}>
            P (m)
            <DraftNumber value={Math.round(voidBox(mh).w * 1000) / 1000} decimals={2} disabled={readOnly} onCommit={(v) => setV(mh, (x) => resizeVoid(x, Math.max(0.3, v), voidBox(x).l))} className={`${field} text-right`} aria-label="Panjang manhole" data-testid="manhole-w" />
          </label>
          <label className={lbl}>
            L (m)
            <DraftNumber value={Math.round(voidBox(mh).l * 1000) / 1000} decimals={2} disabled={readOnly} onCommit={(v) => setV(mh, (x) => resizeVoid(x, voidBox(x).w, Math.max(0.3, v)))} className={`${field} text-right`} aria-label="Lebar manhole" />
          </label>
          <label className={`${lbl} col-span-2`}>
            Pintu manhole
            <select className={field} disabled={readOnly} value={mh.door || 'SWING_1'} onChange={(e) => setV(mh, (x) => ({ ...x, door: e.target.value as ManholeDoor }))} data-testid="manhole-door">
              {(Object.keys(MANHOLE_DOOR_LABEL) as ManholeDoor[]).map((k) => (
                <option key={k} value={k}>
                  {MANHOLE_DOOR_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" disabled={readOnly} checked={!!mh.parapet?.on} onChange={(e) => setV(mh, (x) => ({ ...x, parapet: { ...x.parapet, on: e.target.checked, h: x.parapet?.h ?? 0.6 } }))} data-testid="manhole-parapet" />
            Dinding parapet
          </label>
          <label className={lbl}>
            Tinggi parapet (m)
            <DraftNumber value={mh.parapet?.h ?? 0.6} decimals={2} disabled={readOnly || !mh.parapet?.on} onCommit={(v) => setV(mh, (x) => ({ ...x, parapet: { ...x.parapet, on: true, h: Math.max(0, v) } }))} className={`${field} text-right`} aria-label="Tinggi parapet manhole" />
          </label>
          {mh.parapet?.on && (
            <>
              {/* Revisi 16 Des: Parapet Dinding (bata) atau Parapet Beton (P×L×T). */}
              <label className={lbl}>
                Material parapet
                <select className={field} disabled={readOnly} value={mh.parapet.mat === 'BETON' ? 'BETON' : 'DINDING'} onChange={(e) => setV(mh, (x) => ({ ...x, parapet: { ...x.parapet!, mat: e.target.value === 'BETON' ? 'BETON' : undefined } }))} data-testid="manhole-parapet-mat">
                  <option value="DINDING">Parapet Dinding</option>
                  <option value="BETON">Parapet Beton</option>
                </select>
              </label>
              <label className={lbl}>
                Tebal parapet (cm)
                <DraftNumber value={Math.round((mh.parapet.w ?? 0.15) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => setV(mh, (x) => ({ ...x, parapet: { ...x.parapet!, w: v > 0 ? v / 100 : undefined } }))} className={`${field} text-right`} aria-label="Tebal parapet manhole" />
              </label>
            </>
          )}
          <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" disabled={readOnly} checked={!!mh.ladder} onChange={(e) => setV(mh, (x) => ({ ...x, ladder: e.target.checked || undefined }))} data-testid="manhole-ladder" />
            Tangga bantu / tangga monyet
          </label>
        </div>
      ))}
      {!readOnly && (
        <button type="button" className="min-h-[32px] self-start rounded-full border border-violet-200 bg-white px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50" onClick={() => addVoid('MANHOLE')} data-testid="rooftop-add-manhole">
          + Manhole
        </button>
      )}
    </div>
  );
}

/** Revisi 15 Des: ruangan biasa di lantai Rooftop (ruang jemur, santai, lapangan) — jenis ruang & atap ringan. */
export function TopRoofSettings({ room: r, readOnly, onPatch }: { room: RabRoom; readOnly?: boolean; onPatch: (id: string, p: Partial<RabRoom>) => void }) {
  const t = r.top_roof;
  return (
    <div className="grid grid-cols-2 gap-2 rounded-card border border-violet-200 bg-violet-50/40 p-3" data-testid="top-roof">
      <label className={lbl}>
        Jenis ruang
        <select className={field} disabled={readOnly} value={t?.space || 'OUTDOOR'} onChange={(e) => onPatch(r.id, { top_roof: { material: t?.material || 'SENG', space: e.target.value as 'INDOOR' | 'SEMI' | 'OUTDOOR' } })}>
          <option value="INDOOR">Indoor</option>
          <option value="SEMI">Semi-outdoor</option>
          <option value="OUTDOOR">Outdoor</option>
        </select>
      </label>
      <label className={lbl}>
        Atap ruangan
        <select
          className={field}
          disabled={readOnly}
          value={t?.material || ''}
          onChange={(e) => onPatch(r.id, { top_roof: e.target.value ? { material: e.target.value as TopRoofMaterial, space: t?.space } : undefined })}
          data-testid="top-roof-material"
        >
          <option value="">Tanpa atap</option>
          {(Object.keys(TOP_ROOF_LABEL) as TopRoofMaterial[]).map((k) => (
            <option key={k} value={k}>
              {TOP_ROOF_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
