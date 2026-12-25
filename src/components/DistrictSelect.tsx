'use client';

/** Revisi 25 Des 2026: pilihan Lokasi (kecamatan) & Tingkat Rumah di form proyek. */
import React from 'react';
import { DISTRICTS, detectDistrict } from '@/lib/projectFacets';

export function DistrictOptions() {
  return (
    <>
      {DISTRICTS.map((d) => (
        <optgroup key={d.city} label={d.city}>
          {d.names.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export function DistrictSelect({ value, address, onChange, className }: { value: string; address: string; onChange: (v: string) => void; className?: string }) {
  const auto = detectDistrict(address);
  return (
    <select aria-label="Lokasi (kecamatan)" value={value} onChange={(e) => onChange(e.target.value)} className={`${className || ''} bg-white`}>
      <option value="">{auto ? `Dari alamat: ${auto}` : 'Pilih kecamatan'}</option>
      <DistrictOptions />
    </select>
  );
}

export const STOREY_OPTIONS = [1, 2, 3, 4, 5];

export function StoreySelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select aria-label="Tingkat Rumah" value={value} onChange={(e) => onChange(e.target.value)} className={`${className || ''} bg-white`}>
      <option value="">Ikuti denah</option>
      {STOREY_OPTIONS.map((n) => (
        <option key={n} value={n}>{n} lantai</option>
      ))}
    </select>
  );
}
