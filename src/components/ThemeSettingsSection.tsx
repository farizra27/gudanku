'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, LocateFixed, Moon, SunMoon, Sun } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useTheme } from '@/context/ThemeContext';
import { formatMinutes, readGeo, readSunTimes, THEME_MODE_OPTIONS, type ThemeMode } from '@/lib/themeMode';

const ICONS: Record<ThemeMode, React.ComponentType<{ className?: string }>> = {
  LIGHT: Sun,
  DARK: Moon,
  AUTO_SUNRISE_SUNSET: SunMoon,
};

/** Notulen 8.1: Settings › Pengaturan Aplikasi › Tema Tampilan (Siang / Malam / Otomatis Sunrise-Sunset). */
export function ThemeSettingsSection() {
  const { activeUser, notify } = useAppData();
  const { themeMode, resolved, saveThemeMode, locateMe } = useTheme();
  const [busy, setBusy] = useState(false);
  const [sun, setSun] = useState({ rise: 360, set: 1080 });
  const [hasGeo, setHasGeo] = useState(false);

  useEffect(() => {
    setSun(readSunTimes());
    setHasGeo(Boolean(readGeo()));
  }, [themeMode]);

  const choose = async (mode: ThemeMode) => {
    if (mode === themeMode) return;
    setBusy(true);
    try {
      await saveThemeMode(mode);
      notify(`Tema diubah ke ${THEME_MODE_OPTIONS.find((o) => o.value === mode)?.label}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan tema', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:max-w-3xl">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <SunMoon className="h-4 w-4 text-primary-ink" /> Tema Tampilan (Mode Siang / Malam)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Berlaku untuk akun <strong>{activeUser?.full_name || '-'}</strong> di semua HP. Sekarang tampil:{' '}
          <strong>{resolved === 'DARK' ? 'Mode Malam' : 'Mode Siang'}</strong>. Toggle cepat juga ada di sebelah judul aplikasi
          pada menu samping.
        </p>
      </div>

      <div role="radiogroup" aria-label="Pilih tema" className="grid gap-2 md:grid-cols-3">
        {THEME_MODE_OPTIONS.map((o, idx) => {
          const active = themeMode === o.value;
          const Icon = ICONS[o.value];
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              onClick={() => void choose(o.value)}
              className={`flex min-h-[44px] items-start gap-3 rounded-control border-2 px-3 py-2.5 text-left transition disabled:opacity-60 ${
                active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:border-primary'
              }`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${active ? 'text-primary-ink' : 'text-slate-500'}`} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-bold text-slate-900">
                  {idx + 1}. {o.label}
                </span>
                <span className="text-xs text-slate-500">{o.hint}</span>
              </span>
              {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-ink" />}
            </button>
          );
        })}
      </div>

      {themeMode === 'AUTO_SUNRISE_SUNSET' && (
        <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Siang mulai <strong>{formatMinutes(sun.rise)}</strong>, malam mulai <strong>{formatMinutes(sun.set)}</strong>{' '}
            {hasGeo ? '(dihitung dari lokasi HP ini).' : '(jam standar).'}
          </span>
          <button
            type="button"
            onClick={async () => {
              try {
                const t = await locateMe();
                setSun(t);
                setHasGeo(true);
                notify(`Jam matahari disesuaikan lokasi: terbit ${formatMinutes(t.rise)}, terbenam ${formatMinutes(t.set)}.`);
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Lokasi tidak tersedia', 'error');
              }
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LocateFixed className="h-3.5 w-3.5" /> {hasGeo ? 'Perbarui lokasi' : 'Pakai lokasi saya'}
          </button>
        </div>
      )}
    </section>
  );
}
