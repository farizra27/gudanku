'use client';

/**
 * Notulen 02 (B): tab "Bukaan & Pagar" dengan sub-menu Pintu, Pintu Garasi Indoor (28 Des), Jendela, Pagar, Roster.
 * Pagar & Roster memakai pengaturan yang sama dengan pintu/jendela (kode, nama, lebar, tinggi) dan dipasang di dinding
 * ruangan. Pagar/roster lama yang berdiri sendiri (sub-tab Dinding Tambahan yang dihapus) tetap ada di sub-menu masing-masing.
 */
import React from 'react';
import type { OpeningKind, RabSiteModel } from '@/types/rab';
import { openingTypes } from '@/lib/rab/rabRooms';
import { Table2 } from 'lucide-react';
import type { OpeningUnit } from '@/lib/rab/rabOpeningTable';
import { OpeningTableModal } from './OpeningTableModal';
import { btnSecondary } from './RabUi';
import { installedCounts } from '@/lib/rab/rabOpeningUse';
import { isGarage } from '@/lib/rab/rabGarage';
import { GARAGE_META, OPENING_KIND_META, OpeningTypesSection } from './SiteFormSections';
import type { OpeningDrag } from './OpeningDrop';
import { WallsExtraSection } from './ExteriorSections';

type Sub = OpeningKind | 'GARASI' | 'KANTILEVER' | 'SUDUT' | 'ARCH' | 'KM';
const SUBS: Sub[] = ['PINTU', 'GARASI', 'JENDELA', 'PAGAR', 'ROSTER', 'SUDUT', 'KANTILEVER', 'ARCH', 'KM'];

export function BukaanPagarSection({ drag, site, readOnly, onSave, floor, roster, cantilever, corner, arch, bath, projectName, onGoUnit, rabId }: { rabId?: string; /** Seret kartu ke denah / 3D (hanya di Editor DWG). */ drag?: OpeningDrag; projectName?: string; /** Tabel Pintu & Jendela: tunjukkan satu unit di denah (hanya di Editor DWG). */ onGoUnit?: (u: OpeningUnit) => void; site: RabSiteModel; readOnly: boolean; onSave: (next: RabSiteModel) => void; floor?: number; /** Palet roster berkeping (hanya di Editor DWG, karena dipasang di denah). */ roster?: React.ReactNode; /** Palet bentuk kantilever jendela (hanya di Editor DWG). */ cantilever?: React.ReactNode; /** Palet kaca mati sudut (hanya di Editor DWG). */ corner?: React.ReactNode; /** Palet ornamen arch (hanya di Editor DWG). */ arch?: React.ReactNode; /** Kamar mandi: shower screen, niche, kemiringan & waterproofing (hanya di Editor DWG). */ bath?: React.ReactNode }) {
  const [sub, setSub] = React.useState<Sub>('PINTU');
  const [table, setTable] = React.useState(false);
  const types = openingTypes(site);
  const installed = installedCounts(site);
  const cants = site.rooms.reduce((a, r) => a + (r.openings ?? []).reduce((n, o) => n + (o.placements ?? []).slice(0, o.count).filter((p) => p?.topian?.box).length, 0), 0);
  const count = (k: Sub) =>
    k === 'KM' ? site.rooms.reduce((a, r) => a + (r.screens?.length ?? 0) + (r.niches?.length ?? 0), 0) : k === 'KANTILEVER' ? cants : k === 'ARCH' ? site.rooms.reduce((a, r) => a + (r.arches?.length ?? 0), 0) : k === 'SUDUT' ? site.rooms.reduce((a, r) => a + (r.corner_glass?.length ?? 0), 0) :
    types.filter((t) => (installed.get(t.id) ?? 0) > 0 && (k === 'GARASI' ? isGarage(t) : t.kind === k && !isGarage(t))).length +
    (k === 'PAGAR' ? site.walls.filter((w) => w.kind !== 'PAGAR_ROSTER').length : k === 'ROSTER' ? site.walls.filter((w) => w.kind === 'PAGAR_ROSTER').length + [...site.rooms, ...site.walls].reduce((a, x) => a + (x.rosters?.length || 0), 0) : 0);
  return (
    <div className="flex flex-col gap-3" data-testid="bukaan-pagar">
      <button type="button" className={`${btnSecondary} w-full justify-center sm:w-auto sm:self-start`} onClick={() => setTable(true)} data-testid="open-opening-table">
        <Table2 /> Tabel Pintu &amp; Jendela
      </button>
      {table && <OpeningTableModal site={site} readOnly={readOnly} projectName={projectName} onSave={onSave} onGo={onGoUnit && ((u) => { setTable(false); onGoUnit(u); })} onClose={() => setTable(false)} />}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Bukaan & Pagar">
        {SUBS.filter((k) => (k !== 'KANTILEVER' || cantilever) && (k !== 'SUDUT' || corner) && (k !== 'ARCH' || arch) && (k !== 'KM' || bath)).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={sub === k}
            onClick={() => setSub(k)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${sub === k ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {k === 'GARASI' ? GARAGE_META.label : k === 'KANTILEVER' ? 'Kantilever' : k === 'SUDUT' ? 'Kaca Sudut' : k === 'ARCH' ? 'Ornamen Arch' : k === 'KM' ? 'Kamar Mandi' : OPENING_KIND_META[k].label} ({count(k)})
          </button>
        ))}
      </div>
      {sub === 'ROSTER' && roster}
      {sub === 'KANTILEVER' ? cantilever : sub === 'SUDUT' ? corner : sub === 'ARCH' ? arch : sub === 'KM' ? bath : <OpeningTypesSection rabId={rabId} site={site} readOnly={readOnly} onSave={onSave} compact kinds={[sub === 'GARASI' ? 'PINTU' : sub]} garage={sub === 'GARASI'} drag={drag} />}
      {sub === 'PAGAR' && <WallsExtraSection site={site} readOnly={readOnly} onSave={onSave} floor={floor} kinds={['PAGAR_DINDING', 'PAGAR_BESI', 'NONE']} title="Pagar & dinding berdiri sendiri" />}
      {sub === 'ROSTER' && <WallsExtraSection site={site} readOnly={readOnly} onSave={onSave} floor={floor} kinds={['PAGAR_ROSTER']} title="Pagar roster berdiri sendiri" />}
    </div>
  );
}
