import { CalendarCheck, LayoutDashboard, Users } from 'lucide-react';
import type React from 'react';

export interface MenuUpahku {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Satu-satunya daftar menu UpahKu: dipakai sidebar, laci HP, dan bar ultrawide. Tiap kelompok dipisah garis.
 * Tahap 2 menambah Borongan, Kasbon, dan Bayar Upah di kelompok pertama; tahap 3 menambah kelompok Biaya Proyek.
 */
export const UPAHKU_MENU: { nama: string; menu: MenuUpahku[] }[] = [
  {
    nama: 'Menu utama UpahKu',
    menu: [
      { href: '/upahku', label: 'Beranda', shortLabel: 'Beranda', icon: LayoutDashboard },
      { href: '/upahku/absen', label: 'Absen', shortLabel: 'Absen', icon: CalendarCheck },
    ],
  },
  {
    nama: 'Data UpahKu',
    menu: [{ href: '/upahku/tukang', label: 'Tukang', shortLabel: 'Tukang', icon: Users }],
  },
];

/** Bar bawah HP, paling banyak 5. */
export const UPAHKU_BAR_BAWAH: MenuUpahku[] = UPAHKU_MENU.flatMap((k) => k.menu).slice(0, 5);
