'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Type } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { isKaskuPath } from '@/lib/roles';
import { useAppData } from '@/context/AppDataContext';
import { useFontScale } from '@/context/FontScaleContext';
import { DEVICE_CLASS_OPTIONS, FONT_SCALE_OPTIONS, type DeviceClass, type FontScale } from '@/lib/fontScale';
import { ThemeSettingsSection } from '@/components/ThemeSettingsSection';
import { ContrastSettingsSection } from '@/components/ContrastSettingsSection';
import { UiScaleSettingsSection } from '@/components/UiScaleSettingsSection';

/** Notulen 7/8/8.1: Tab Pengaturan Aplikasi — Tema + Ukuran Font Aplikasi per user + Pratinjau Teks langsung. */
export function AppSettingsPanel() {
  const { activeUser, notify } = useAppData();
  const diKasku = isKaskuPath(usePathname());
  const { deviceClass, scaleFor, saveFontScale } = useFontScale();
  // Update 3 Des 2026 22:44: ukuran font terpisah untuk HP / Tablet / PC (default tab = perangkat ini)
  const [device, setDevice] = useState<DeviceClass>(deviceClass);
  const fontScale = scaleFor(device);
  const [choice, setChoice] = useState<FontScale>(fontScale);
  const [busy, setBusy] = useState(false);

  useEffect(() => setChoice(fontScale), [fontScale]);
  const deviceOpt = DEVICE_CLASS_OPTIONS.find((d) => d.value === device) || DEVICE_CLASS_OPTIONS[0];
  const deviceLabel = deviceOpt.label;
  const thisDeviceLabel = DEVICE_CLASS_OPTIONS.find((d) => d.value === deviceClass)?.label || 'HP';

  const chosen = FONT_SCALE_OPTIONS.find((o) => o.value === choice) || FONT_SCALE_OPTIONS[0];
  const base = chosen.px; // ukuran dasar pratinjau (px), tidak bergantung ukuran yang sedang aktif
  const dirty = choice !== fontScale;

  const preview = (
    <section aria-label="Pratinjau teks" className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Pratinjau Teks</h3>
        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
          {deviceLabel} · {chosen.label} · teks isi {chosen.bodyPx}px
        </span>
      </div>
      {/* Ukuran px eksplisit agar pratinjau menunjukkan hasil pilihan, bukan ukuran yang aktif sekarang */}
      <div className="rounded-control border border-slate-200 bg-white p-3.5">
        <div className="font-bold uppercase tracking-wide text-slate-400" style={{ fontSize: `${base * 0.625}px` }}>
          Fase 2: Struktur Bawah
        </div>
        <div className="font-bold text-slate-900" style={{ fontSize: `${base * 1.25}px`, lineHeight: 1.3 }}>
          Barang yang dibutuhkan
        </div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-bold text-slate-700" style={{ fontSize: `${base * 0.6875}px` }}>
            Total dibutuhkan
          </span>
          <span className="font-bold text-slate-900" style={{ fontSize: `${base * 1.5}px` }}>
            128 item
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
          <span className="text-slate-600" style={{ fontSize: `${base * 0.875}px` }}>
            Scaffolding Frame 1,7 m
          </span>
          <span className="font-bold text-emerald-700" style={{ fontSize: `${base}px` }}>
            Rp. 1.250.000
          </span>
        </div>
      </div>
    </section>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Notulen 8.1: Tema Mode Siang / Malam / Otomatis */}
      <ThemeSettingsSection />
      {/* QA 11 Des 2026: kontras per user & perangkat (monitor tua) */}
      <ContrastSettingsSection />
      <UiScaleSettingsSection />
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:max-w-3xl">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Type className="h-4 w-4 text-primary-ink" /> Ukuran Font Aplikasi
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Berlaku untuk seluruh halaman dan hanya untuk akun <strong>{activeUser?.full_name || '-'}</strong>. Akun lain tetap
            memakai pilihannya sendiri. Tersimpan di profil Anda sehingga ikut terbawa ke HP lain. Ukuran bisa dibedakan untuk HP,
            Tablet dan PC (dipilih otomatis sesuai lebar layar).
            {diKasku && ' Isi halaman Buku Kas tetap memakai huruf besar.'}
          </p>
        </div>

        {/* Update 3 Des 2026 23:02: info perangkat yang sedang diatur + perangkat yang terdeteksi */}
        <div className="flex flex-col gap-0.5 rounded-control border border-primary/40 bg-primary-soft px-3 py-2.5 text-sm">
          <span className="text-slate-800">
            Kamu sedang mengatur font untuk: <strong className="text-slate-900">{deviceLabel}</strong>{' '}
            <span className="text-xs text-slate-500">({deviceOpt.hint.replace('Lebar layar ', 'layar ')})</span>
          </span>
          <span className="text-xs text-slate-600">
            Perangkat ini terdeteksi sebagai: <strong className="text-slate-800">{thisDeviceLabel}</strong>
          </span>
        </div>

        <div role="tablist" aria-label="Jenis perangkat" className="grid grid-cols-3 gap-1 rounded-control bg-slate-100 p-1">
          {DEVICE_CLASS_OPTIONS.map((d) => {
            const active = device === d.value;
            const label = FONT_SCALE_OPTIONS.find((o) => o.value === scaleFor(d.value))?.label || 'Normal';
            return (
              <button
                key={d.value}
                type="button"
                role="tab"
                aria-selected={active}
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

        {/* Notulen 8: Pratinjau Teks langsung di bawah deskripsi, di atas pilihan "Kecil" */}
        {preview}

        <div role="radiogroup" aria-label="Pilih ukuran font" className="flex flex-col gap-2">
          {FONT_SCALE_OPTIONS.map((o, idx) => {
            const active = choice === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setChoice(o.value)}
                className={`flex min-h-[44px] items-center gap-3 rounded-control border-2 px-3 py-2.5 text-left transition ${
                  active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:border-primary'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${
                    active ? 'border-primary-ink' : 'border-slate-300'
                  }`}
                >
                  {active && <span className="h-2.5 w-2.5 rounded-full bg-primary-ink" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-bold text-slate-900">
                    {idx + 1}. {o.label}
                    {o.value === 'NORMAL' ? ' (bawaan)' : ''}{' '}
                    <span className="font-medium text-slate-500">
                      ({o.percent.toLocaleString('id-ID')}% / {o.px.toLocaleString('id-ID')}px)
                    </span>
                  </span>
                  <span className="text-xs text-slate-500">
                    {o.hint} Teks isi ±{o.bodyPx.toLocaleString('id-ID')}px.
                  </span>
                </span>
                {fontScale === o.value && (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Dipakai</span>
                )}
                {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-ink" />}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 md:flex md:justify-end">
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={() => setChoice(fontScale)}
            className="min-h-[44px] rounded-control border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await saveFontScale(choice, device);
                notify(`Ukuran font ${deviceLabel} diubah ke ${chosen.label} (teks isi ±${chosen.bodyPx}px).`, 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menyimpan ukuran font', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? 'Menyimpan...' : 'Simpan Ukuran Font'}
          </button>
        </div>
      </section>
    </div>
  );
}
