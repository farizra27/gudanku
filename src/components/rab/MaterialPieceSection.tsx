'use client';

/**
 * Revisi 16 Des (B5): Material bijian — keramik per dus & pipa per batang dari Master Spesifikasi Material.
 * Volume pekerjaan RAB tetap m² / m'; jumlah beli (dus / batang) ditulis di penjelasan baris RAB.
 */
import React, { useMemo } from 'react';
import type { MasterMaterialSpec, RabMaterialPick, RabSiteModel, RoofMatRef } from '@/types/rab';
import { describeVersion, activeVersion, useMaterialSpecs } from '@/lib/rab/materialSpecs';
import { matRefOf } from '@/lib/rab/rabRoofMaterial';
import { pipeBatang, pipeKey, pipeRef, tileQty } from '@/lib/rab/rabPieceQty';
import { autoVolumeFor1, roomQty, unitCount } from '@/lib/rab/rabRooms';
import { PIPE_LABEL } from '@/lib/rab/rabPlumbing';
import { allPlumbing } from '@/lib/rab/rabPipeRab';
import { isWet } from '@/lib/rab/autoRab';
import { hasFloorTiles, tileDetail, tileProducts } from '@/lib/rab/rabFloorTile';
import { hasWallTiles, wallTileDetail, wallTileProducts } from '@/lib/rab/rabWallTile';
import { calcView } from '@/lib/rab/rabAreaRoom';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

function Pick({ specs, value, disabled, onPick, testid, empty }: { specs: MasterMaterialSpec[]; value?: RoofMatRef; disabled?: boolean; onPick: (r: RoofMatRef | undefined) => void; testid: string; empty: string }) {
  const known = value && specs.some((s) => s.spec_id === value.spec_id);
  return (
    <select className={field} disabled={disabled} value={value?.spec_id || ''} onChange={(e) => onPick((() => { const s = specs.find((x) => x.spec_id === e.target.value); return s ? matRefOf(s) : undefined; })())} data-testid={testid}>
      <option value="">{empty}</option>
      {value && !known && <option value={value.spec_id}>{value.name} (tidak ada di master)</option>}
      {specs.map((s) => (
        <option key={s.spec_id} value={s.spec_id}>
          {s.name} · {describeVersion(s.calc, activeVersion(s))}
        </option>
      ))}
    </select>
  );
}

export function MaterialPieceSection({ site, readOnly, onChange }: { site: RabSiteModel; readOnly?: boolean; onChange: (s: RabSiteModel) => void }) {
  const all = useMaterialSpecs();
  const tiles = all.filter((s) => s.calc === 'BIJI' && s.group !== 'ATAP' && !s.is_archived);
  const pipes = all.filter((s) => s.calc === 'BATANG' && !s.is_archived);
  const pick = site.mat_pick || {};
  const setPick = (p: Partial<RabMaterialPick>) => {
    const next: RabMaterialPick = { ...pick, ...p };
    for (const k of Object.keys(next) as (keyof RabMaterialPick)[]) if (!next[k] || (k === 'pipe' && !Object.keys(next.pipe || {}).length)) delete next[k];
    onChange({ ...site, mat_pick: Object.keys(next).length ? next : undefined });
  };
  const lantaiM2 = useMemo(() => autoVolumeFor1({ work_name: 'Pasang keramik lantai', unit: 'm2' }, 'Pekerjaan Lantai', site)?.value || 0, [site]);
  // Batch 22: keramik diatur per ruangan (Edit Ruangan › Lantai & Plafon) → daftar per produk, bukan satu pilihan.
  const products = useMemo(() => {
    if (!hasFloorTiles(site)) return null;
    const cv = calcView(site);
    return tileProducts(cv, (r) => roomQty(r, cv).LANTAI, (r) => unitCount(cv.unit_types, r.unit_type_id));
  }, [site]);
  const kmM2 = useMemo(() => site.rooms.filter((r) => isWet(r.name)).reduce((a, r) => a + roomQty(r, site).KELILING * 1.8, 0), [site]);
  // 31 Des: keramik dinding yang diatur di Finishing › Keramik.
  const walls = useMemo(() => (hasWallTiles(site) ? wallTileProducts(calcView(site), (r) => roomQty(r, site).KELILING) : null), [site]);
  const ps = useMemo(() => allPlumbing(site).pipes, [site]);
  const lq = pick.lantai ? tileQty(lantaiM2, pick.lantai, all) : null;
  const kq = pick.dinding_km ? tileQty(kmM2, pick.dinding_km, all) : null;
  const setPipe = (key: string, r?: RoofMatRef) => {
    const m = { ...(pick.pipe || {}) };
    if (r) m[key] = r;
    else delete m[key];
    setPick({ pipe: m });
  };
  return (
    <div data-testid="summary-pieces">
      <h4 className="text-sm font-bold text-slate-900">Material bijian (dus / batang)</h4>
      {!tiles.length && !pipes.length && (
        <p className="mt-2 rounded-control bg-amber-50 p-2 text-xs text-amber-800">Belum ada spesifikasi keramik (BIJI) atau pipa (BATANG). Tambahkan di Pengaturan › Master Data › Spesifikasi Material.</p>
      )}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-slate-600">Keramik lantai · {fmt(lantaiM2)} m²</span>
          {products ? (
            <ul className="flex flex-col gap-1 text-slate-600" data-testid="piece-tiles">
              {products.map((p) => (
                <li key={p.key}>
                  {tileDetail(site, p)} <span className="text-slate-500">({p.rooms.map((r) => r.name).join(', ')})</span>
                </li>
              ))}
            </ul>
          ) : (
            <Pick specs={tiles} value={pick.lantai} disabled={readOnly} onPick={(r) => setPick({ lantai: r })} testid="piece-lantai" empty="— pilih spesifikasi —" />
          )}
          {lq && !products && (
            <span className="text-slate-600" data-testid="piece-lantai-qty">
              <b className="text-slate-900">
                {fmt(lq.qty)} {lq.unit}
              </b>{' '}
              · {lq.detail}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-slate-600">{walls ? 'Keramik dinding' : 'Keramik dinding kamar mandi'} · {fmt(walls ? walls.reduce((a, p) => a + p.m2, 0) : kmM2)} m²</span>
          {walls ? (
            <ul className="flex flex-col gap-1 text-slate-600" data-testid="piece-walls">
              {walls.map((p) => (
                <li key={p.key}>
                  {wallTileDetail(site, p)} <span className="text-slate-500">({p.rooms.map((r) => r.name).join(', ')})</span>
                </li>
              ))}
            </ul>
          ) : <Pick specs={tiles} value={pick.dinding_km} disabled={readOnly} onPick={(r) => setPick({ dinding_km: r })} testid="piece-km" empty="— pilih spesifikasi —" />}
          {kq && !walls && (
            <span className="text-slate-600" data-testid="piece-km-qty">
              <b className="text-slate-900">
                {fmt(kq.qty)} {kq.unit}
              </b>{' '}
              · {kq.detail}
            </span>
          )}
        </div>
      </div>
      {ps.length > 0 && (
        <div className="mt-3 flex flex-col gap-1 text-xs" data-testid="piece-pipes">
          <span className="font-semibold text-slate-600">Pipa (dari gambar Pemipaan)</span>
          <Pick specs={pipes} value={pick.pipe?.['*']} disabled={readOnly} onPick={(r) => setPipe('*', r)} testid="piece-pipe-all" empty="— spesifikasi pipa untuk semua ukuran —" />
          <ul className="divide-y divide-slate-100">
            {ps.map((p) => {
              const key = pipeKey(p.kind, p.size);
              const ref = pipeRef(site, p.kind, p.size);
              const b = ref ? pipeBatang(p.m, ref, all) : null;
              return (
                <li key={key} className="grid grid-cols-1 items-center gap-1 py-1.5 sm:grid-cols-[1fr_200px]" data-testid="piece-pipe-row">
                  <div>
                    <div className="font-semibold text-slate-800">
                      {PIPE_LABEL[p.kind]} {p.size} · {fmt(p.m)} m
                    </div>
                    <div className="text-slate-500">{b ? `${b.qty} batang · ${b.detail}` : 'pilih spesifikasi pipa'}</div>
                  </div>
                  <Pick specs={pipes} value={pick.pipe?.[key]} disabled={readOnly} onPick={(r) => setPipe(key, r)} testid={`piece-pipe-${key}`} empty={pick.pipe?.['*'] ? `ikut: ${pick.pipe['*'].name}` : '— pilih —'} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="mt-2 text-[0.6875rem] text-slate-500">Volume pekerjaan di RAB tetap m² / m&apos;. Jumlah beli (dus / batang, termasuk % sisa potong dari spesifikasi) ditulis di penjelasan baris RAB.</p>
    </div>
  );
}
