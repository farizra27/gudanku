'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Contrast } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useContrast } from '@/context/ContrastContext';
import { DEVICE_CLASS_OPTIONS, type DeviceClass } from '@/lib/fontScale';
import { CONTRAST_OPTIONS, type ContrastLevel } from '@/lib/contrast';

/** QA 11 Des 2026: Setting Kontras per user & per perangkat (HP / Tablet / PC). */
export function ContrastSettingsSection() {
  const { activeUser, notify } = useAppData();
  const { deviceClass, contrastFor, saveContrast, preview } = useContrast();
  const [device, setDevice] = useState<DeviceClass>(deviceClass);
  const saved = contrastFor(device);
  const [choice, setChoice] = useState<ContrastLevel>(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChoice(saved), [saved]);
  // Pratinjau langsung di seluruh halaman bila yang diatur = perangkat ini
  useEffect(() => {
    preview(device === deviceClass && choice !== saved ? choice : null);
  }, [device, deviceClass, choice, saved, preview]);
  useEffect(() => () => preview(null), [preview]);

  const deviceLabel = DEVICE_CLASS_OPTIONS.find((d) => d.value === device)?.label || 'HP';
  const chosen = CONTRAST_OPTIONS.find((o) => o.value === choice) || CONTRAST_OPTIONS[0];
  const dirty = choice !== saved;

  return (
    <section data-testid="contrast-settings" className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:max-w-3xl">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Contrast className="h-4 w-4 text-primary-ink" /> Kontras Tampilan
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Untuk layar yang abu-abu mudanya sulit dibedakan dari putih (misalnya monitor tua). Hanya berlaku untuk akun{' '}
          <strong>{activeUser?.full_name || '-'}</strong> dan bisa dibedakan untuk HP, Tablet dan PC. Pilihan untuk perangkat ini langsung
          terlihat sebagai pratinjau sebelum disimpan.
        </p>
      </div>

      <div role="tablist" aria-label="Jenis perangkat kontras" className="grid grid-cols-3 gap-1 rounded-control bg-slate-100 p-1">
        {DEVICE_CLASS_OPTIONS.map((d) => {
          const active = device === d.value;
          const label = CONTRAST_OPTIONS.find((o) => o.value === contrastFor(d.value))?.label || 'Normal';
          return (
            <button
              key={d.value}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`contrast-device-${d.value}`}
              title={d.hint}
              onClick={() => setDevice(d.value)}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-control px-2 py-1 text-center ${
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="text-sm font-bold">{d.label}</span>
              <span className="text-[0.6875rem] text-slate-500">
                {label}
                {d.value === deviceClass ? ' · perangkat ini' : ''}
              </span>
            </button>
          );
        })}
      </div>

      <div role="radiogroup" aria-label="Pilih kontras" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CONTRAST_OPTIONS.map((o) => {
          const active = choice === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`contrast-${o.value}`}
              onClick={() => setChoice(o.value)}
              className={`flex min-h-[44px] flex-col gap-2 rounded-control border-2 p-3 text-left transition ${
                active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:border-primary'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {o.label}
                  {o.value === 'NORMAL' ? ' (bawaan)' : ''}
                </span>
                {active ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-ink" />
                ) : saved === o.value ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Dipakai</span>
                ) : null}
              </span>
              {/* Contoh kecil: kartu putih di atas latar abu + garis tepi + teks abu, sesuai tingkat kontras */}
              <span data-contrast-sample={o.value} aria-hidden="true" className="flex gap-1.5 rounded-control p-1.5" style={SAMPLE[o.value].bg}>
                <span className="flex flex-1 flex-col gap-1 rounded-[6px] bg-white p-1.5" style={SAMPLE[o.value].card}>
                  <span className="h-1.5 w-3/4 rounded-full" style={SAMPLE[o.value].text} />
                  <span className="h-1.5 w-1/2 rounded-full" style={SAMPLE[o.value].muted} />
                </span>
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
          data-testid="contrast-save"
          disabled={!dirty || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await saveContrast(choice, device);
              notify(`Kontras ${deviceLabel} diubah ke ${chosen.label}.`, 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal menyimpan kontras', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
        >
          {busy ? 'Menyimpan...' : 'Simpan Kontras'}
        </button>
      </div>
    </section>
  );
}

// Warna contoh tetap (tidak ikut variabel) agar ketiga pilihan bisa dibandingkan berdampingan
const SAMPLE: Record<ContrastLevel, { bg: React.CSSProperties; card: React.CSSProperties; text: React.CSSProperties; muted: React.CSSProperties }> = {
  NORMAL: { bg: { background: '#F4F6F9' }, card: { border: '1px solid #E2E8F0' }, text: { background: '#334155' }, muted: { background: '#CBD5E1' } },
  HIGH: { bg: { background: '#E2E7EE' }, card: { border: '1px solid #A8B3C3' }, text: { background: '#202A3C' }, muted: { background: '#5C6A80' } },
  MAX: { bg: { background: '#D0D6E0' }, card: { border: '1.5px solid #6C788C' }, text: { background: '#0E1420' }, muted: { background: '#34405A' } },
};
