'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Monitor } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { isKaskuPath } from '@/lib/roles';
import { useAppData } from '@/context/AppDataContext';
import { useUiScale } from '@/context/UiScaleContext';
import { DEVICE_CLASS_OPTIONS, type DeviceClass } from '@/lib/fontScale';
import { UI_SCALE_DEVICES, UI_SCALE_OPTIONS, autoUiZoom, type UiScale } from '@/lib/uiScale';

const labelOf = (s: UiScale) => UI_SCALE_OPTIONS.find((o) => o.value === s)?.label || 'Otomatis';

/** 15 Des 2026: Skala UI per user & per perangkat (Tablet / PC) untuk monitor di bawah 1920x1080. */
export function UiScaleSettingsSection() {
  const { activeUser, notify } = useAppData();
  const { deviceClass, scaleFor, saveUiScale, preview, zoom } = useUiScale();
  const diKasku = isKaskuPath(usePathname());
  const thisDevice = UI_SCALE_DEVICES.includes(deviceClass);
  const [device, setDevice] = useState<DeviceClass>(thisDevice ? deviceClass : 'DESKTOP');
  const saved = scaleFor(device);
  const [choice, setChoice] = useState<UiScale>(saved);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => setChoice(saved), [saved]);
  useEffect(() => {
    const on = () => setScreen({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // Pratinjau langsung di seluruh halaman bila yang diatur = perangkat ini
  useEffect(() => {
    preview(device === deviceClass && choice !== saved ? choice : null);
  }, [device, deviceClass, choice, saved, preview]);
  useEffect(() => () => preview(null), [preview]);

  const devices = DEVICE_CLASS_OPTIONS.filter((d) => UI_SCALE_DEVICES.includes(d.value));
  const deviceLabel = devices.find((d) => d.value === device)?.label || 'PC / Laptop';
  const dirty = choice !== saved;
  const autoPct = Math.round(autoUiZoom(screen?.w) * 100);

  return (
    <section data-testid="ui-scale-settings" className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:max-w-3xl">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Monitor className="h-4 w-4 text-primary-ink" /> Skala UI
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Untuk monitor dengan resolusi di bawah 1920x1080 (laptop 1366, 1440, 1536px). Seluruh tampilan (teks, tombol, tabel, panel, Editor DWG)
          diperkecil bersama seperti zoom browser, sehingga lebih banyak isi muat di layar. Hanya berlaku untuk akun{' '}
          <strong>{activeUser?.full_name || '-'}</strong> dan bisa dibedakan untuk Tablet dan PC. HP tidak memakai Skala UI.
        </p>
        {diKasku && (
          <p className="mt-1 text-xs font-semibold text-slate-700">Berlaku di GudanKu dan RaB.Ku. Tampilan KasKu tetap 100%, jadi pilihan di sini tidak terlihat berubah.</p>
        )}
        {screen && !diKasku && (
          <p className="mt-1 text-xs text-slate-500" data-testid="ui-scale-screen">
            Jendela ini: <strong>{screen.w}x{screen.h}px</strong> · skala dipakai sekarang <strong>{Math.round(zoom * 100)}%</strong>
            {thisDevice ? '' : ' (layar HP: Skala UI tidak dipakai)'}
          </p>
        )}
      </div>

      <div role="tablist" aria-label="Jenis perangkat skala UI" className="grid grid-cols-2 gap-1 rounded-control bg-slate-100 p-1">
        {devices.map((d) => {
          const active = device === d.value;
          return (
            <button
              key={d.value}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`ui-scale-device-${d.value}`}
              title={d.hint}
              onClick={() => setDevice(d.value)}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-control px-2 py-1 text-center ${
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="text-sm font-bold">{d.label}</span>
              <span className="text-[0.6875rem] text-slate-500">
                {labelOf(scaleFor(d.value))}
                {d.value === deviceClass ? ' · perangkat ini' : ''}
              </span>
            </button>
          );
        })}
      </div>

      <div role="radiogroup" aria-label="Pilih skala UI" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {UI_SCALE_OPTIONS.map((o) => {
          const active = choice === o.value;
          const isAuto = o.value === 'AUTO';
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`ui-scale-${o.value}`}
              title={o.hint}
              onClick={() => setChoice(o.value)}
              className={`flex min-h-[44px] flex-col gap-1 rounded-control border-2 p-2.5 text-left transition ${isAuto ? 'col-span-2 sm:col-span-1' : ''} ${
                active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:border-primary'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {o.label}
                  {o.value === 'AUTO' ? ' (bawaan)' : ''}
                  {isAuto && device === deviceClass ? ` · ${autoPct}%` : ''}
                </span>
                {active ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-ink" />
                ) : saved === o.value ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Dipakai</span>
                ) : null}
              </span>
              <span className="text-xs text-slate-500">{o.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 md:flex md:justify-end">
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={() => setChoice(saved)}
          className="min-h-[44px] rounded-control border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          Batal
        </button>
        <button
          type="button"
          data-testid="ui-scale-save"
          disabled={!dirty || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await saveUiScale(choice, device);
              notify(`Skala UI ${deviceLabel} diubah ke ${labelOf(choice)}.`, 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal menyimpan Skala UI', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
        >
          {busy ? 'Menyimpan...' : 'Simpan Skala UI'}
        </button>
      </div>
    </section>
  );
}
