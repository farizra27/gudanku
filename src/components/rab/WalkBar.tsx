'use client';

/** Mode Jalan 3D: lantai & ruangan tempat pejalan berdiri, tombol lantai, dan peringatan tangga tanpa void. */
import type { RabSiteModel } from '@/types/rab';
import type { Foot } from '@/lib/rab/rabWalk';
import { mezzById, mezzText } from '@/lib/rab/rabMezz';
import { floorName } from '@/lib/rab/rabFloors';

export function WalkBar({ site, at, floors, low, mobile, onFloor }: { site: RabSiteModel; at: { floor: number; id?: string; kind: Foot['kind']; bump: boolean }; floors: number[]; /** Geser ke bawah: tempat atasnya terisi panel lain. */ low: boolean; mobile: boolean; onFloor: (f: number) => void }) {
  const stair = at.kind === 'STEP' ? site.stairs?.find((s) => s.id === at.id) : undefined;
  const mezz = at.kind === 'STEP' && !stair ? mezzById(site, at.id) : undefined;
  const place = stair ? stair.name || 'Tangga' : mezz ? mezzText(mezz) : at.kind === 'SLAB' ? site.rooms.find((r) => r.id === at.id)?.name ?? '' : 'Halaman';
  const next = floors.find((f) => f > at.floor);
  return (
    <div className={`pointer-events-none absolute left-1/2 z-20 flex w-max -translate-x-1/2 flex-col items-center gap-1.5 ${mobile ? 'max-w-[calc(100%-7.5rem)]' : 'max-w-[calc(100%-34rem)]'} ${low ? 'top-16' : 'top-3'}`} data-testid="dwg3d-walkbar">
      <div className={`pointer-events-auto flex max-w-full items-center gap-1 rounded-card border border-slate-200 bg-white/95 p-1 shadow-md ${mobile ? 'flex-col' : ''}`}>
        <div className="flex max-w-full gap-1 overflow-x-auto" role="group" aria-label="Pindah ke lantai">
          {floors.map((f) => (
            <button
              key={f}
              type="button"
              className={`shrink-0 whitespace-nowrap rounded-control px-2.5 text-xs font-semibold ${mobile ? 'min-h-[36px]' : 'min-h-[30px]'} ${f === at.floor ? 'bg-primary/20 text-slate-900 ring-1 ring-inset ring-primary' : 'text-slate-600 hover:bg-slate-100'}`}
              aria-pressed={f === at.floor}
              onClick={(e) => {
                e.currentTarget.blur();
                onFloor(f);
              }}
              data-testid={`dwg3d-walk-floor-${f}`}
            >
              {floorName(site, f)}
            </button>
          ))}
        </div>
        {place && (
          <span className="max-w-[12rem] truncate px-2 text-xs font-semibold text-slate-700" data-testid="dwg3d-walk-place">
            {place}
          </span>
        )}
      </div>
      {at.bump && (
        <div className="max-w-[20rem] rounded-control border border-amber-300 bg-amber-50 px-3 py-1.5 text-center text-xs font-semibold text-amber-900 shadow-md" role="status" data-testid="dwg3d-walk-void">
          {stair?.name || 'Tangga ini'} belum punya void{next != null ? ` di dak ${floorName(site, next)}` : ''}, jadi kepala menembus dak.
        </div>
      )}
    </div>
  );
}
