'use client';

/**
 * Revisi 20 Des: Settings › Master Data › Desain Pintu.
 * Foto / gambar tampak depan daun pintu. Dipilih per tipe pintu (Bukaan & Pagar) dan ditempel di muka daun pintu 3D.
 * Format: foto JPG/PNG/WEBP (otomatis diperkecil) atau gambar garis DXF/SVG. DWG perlu disimpan ulang sebagai DXF.
 */
import React, { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { DOOR_DESIGN_TARGET, deleteAsset, importDoorDesign, updateAsset, useFinishAssets } from '@/lib/rab/rabAssets';

const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm focus:border-primary focus:outline-none';

export function MasterDoorDesignPanel() {
  const { rows } = useFinishAssets();
  const designs = rows.filter((r) => r.target === DOOR_DESIGN_TARGET);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <section className="flex flex-col gap-3" data-testid="master-door-design">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-slate-900">Desain Pintu</h3>
          <p className="text-xs text-slate-500">
            Foto tampak depan daun pintu. Pilih desainnya di tipe pintu (Bukaan &amp; Pagar); fotonya ditempel di muka daun pintu pada tampilan 3D. Format yang
            paling mudah: <b>foto JPG/PNG langsung dari HP</b> (otomatis diperkecil, potong dulu supaya hanya daun pintunya). Gambar garis bisa DXF/SVG; file DWG
            simpan ulang sebagai DXF dulu.
          </p>
        </div>
        <input
          ref={ref}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.heic,.dxf,.svg,.dwg,image/*"
          multiple
          className="hidden"
          data-testid="door-design-file"
          onChange={async (e) => {
            const files = [...(e.target.files || [])];
            e.target.value = '';
            if (!files.length) return;
            setBusy(true);
            const out: string[] = [];
            for (const f of files) {
              try {
                const a = await importDoorDesign(f);
                out.push(`"${a.name}" ditambahkan.`);
              } catch (err) {
                out.push(`${f.name}: ${err instanceof Error ? err.message : 'gagal diimpor.'}`);
              }
            }
            setBusy(false);
            setMsg(out.join(' '));
          }}
        />
        <button
          type="button"
          disabled={busy}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60 [&_svg]:h-4 [&_svg]:w-4"
          onClick={() => ref.current?.click()}
          data-testid="door-design-add"
        >
          <Upload /> {busy ? 'Mengimpor…' : 'Tambah Desain Pintu'}
        </button>
      </div>
      {msg && (
        <div className="rounded-control border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800" role="status">
          {msg}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {designs.map((a) => (
          <div key={a.asset_id} className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-2" data-testid="door-design-card">
            {a.image ? (
              <img src={a.image} alt={a.name} className="h-40 w-full rounded border border-slate-100 bg-slate-50 object-contain" />
            ) : (
              <div className="grid h-40 place-items-center rounded border border-dashed border-slate-300 text-xs text-slate-400">tanpa gambar</div>
            )}
            <input
              className={inp}
              defaultValue={a.name}
              aria-label="Nama desain pintu"
              onBlur={(e) => e.target.value.trim() && e.target.value !== a.name && void updateAsset(a.asset_id, { name: e.target.value.trim() })}
            />
            <button
              type="button"
              className="inline-flex min-h-[30px] items-center gap-1 self-start rounded-full px-2 text-xs font-semibold text-red-700 hover:bg-red-50 [&_svg]:h-3.5 [&_svg]:w-3.5"
              onClick={() => void deleteAsset(a.asset_id)}
            >
              <Trash2 /> Hapus
            </button>
          </div>
        ))}
        {!designs.length && <span className="col-span-full text-xs text-slate-400">Belum ada desain pintu.</span>}
      </div>
    </section>
  );
}
