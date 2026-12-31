'use client';
/** 29 Des: Settings › Master Data › Desain Lantai. Gambar permukaan keping, dipilih di Edit Ruangan › Lantai & Plafon. */
import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { MasterFinishingAsset, RabFloorTile, RabTileKind } from '@/types/rab';
import { TILE_DESIGN_TARGET, deleteAsset, updateAsset, useFinishAssets } from '@/lib/rab/rabAssets';
import { TILE_KIND_LABEL } from '@/lib/rab/rabFloorTile';
import { SurfaceField, TILE_KINDS, TileDesignForm, TileSizeFields } from '@/components/rab/TileDesignForm';

const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm focus:border-primary focus:outline-none';

function Card({ a }: { a: MasterFinishingAsset }) {
  const t: RabFloorTile = a.tile ?? { kind: 'KERAMIK', p_cm: 60, l_cm: 60 };
  const put = (p: Partial<RabFloorTile>) => {
    const tile = { ...t, ...p };
    void updateAsset(a.asset_id, { tile, w_m: tile.p_cm / 100, l_m: tile.l_cm / 100 });
  };
  return (
    <div className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-2" data-testid="tile-design-card">
      {a.image && <img src={a.image} alt={a.name} className="h-32 w-full rounded border border-slate-100 bg-slate-50 object-contain" />}
      <input className={inp} defaultValue={a.name} aria-label="Nama desain lantai" onBlur={(e) => e.target.value.trim() && e.target.value !== a.name && void updateAsset(a.asset_id, { name: e.target.value.trim() })} />
      <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
        Tipe
        <select className={inp} value={t.kind} onChange={(e) => put({ kind: e.target.value as RabTileKind })}>
          {TILE_KINDS.map((k) => (
            <option key={k} value={k}>
              {TILE_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <TileSizeFields p={t.p_cm} l={t.l_cm} onChange={(p_cm, l_cm) => put({ p_cm, l_cm })} testId="tile-design-card" />
      <SurfaceField value={t.surface} onChange={(surface) => put({ surface })} testId="tile-design-card" />
      <button type="button" className="inline-flex min-h-[30px] items-center gap-1 self-start rounded-full px-2 text-xs font-semibold text-red-700 hover:bg-red-50 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={() => void deleteAsset(a.asset_id)}>
        <Trash2 /> Hapus
      </button>
    </div>
  );
}

export function MasterTileDesignPanel() {
  const { rows } = useFinishAssets();
  const designs = rows.filter((r) => r.target === TILE_DESIGN_TARGET);
  const [add, setAdd] = useState(false);
  return (
    <section className="flex flex-col gap-3" data-testid="master-tile-design">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-slate-900">Desain Keramik</h3>
          <p className="text-xs text-slate-500">
            Gambar permukaan keramik, granit, marmer, dan lainnya untuk lantai dan dinding. Pilih di Finishing, Keramik atau di Edit Ruangan, Lantai &amp; Plafon. Mengubah ukuran di sini berlaku untuk pemakaian berikutnya; ruangan yang sudah memakainya tetap.
          </p>
        </div>
        {!add && (
          <button type="button" className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-primary-fg hover:bg-primary-hover [&_svg]:h-4 [&_svg]:w-4" onClick={() => setAdd(true)} data-testid="tile-design-add">
            <Plus /> Input Design
          </button>
        )}
      </div>
      {add && (
        <div className="max-w-md">
          <TileDesignForm onSaved={() => setAdd(false)} onCancel={() => setAdd(false)} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {designs.map((a) => (
          <Card key={a.asset_id} a={a} />
        ))}
        {!designs.length && <span className="col-span-full text-xs text-slate-400">Belum ada desain lantai.</span>}
      </div>
    </section>
  );
}
