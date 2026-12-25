import { Building2, CalendarCheck, FolderKanban, Hammer, HandCoins, LayoutDashboard, Users, Wallet } from 'lucide-react';
import type React from 'react';

export interface MenuUpahku {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Satu-satunya daftar menu UpahKu: dipakai sidebar, laci HP, dan bar ultrawide. Tiap kelompok dipisah garis.
 * Urutannya: Beranda, Absen, Borongan, Kasbon, Bayar Upah | Biaya Proyek | Proyek, Tukang. Tiap menu ditambahkan bersama layarnya.
 */
export const UPAHKU_MENU: { nama: string; menu: MenuUpahku[] }[] = [
  {
    nama: 'Menu utama UpahKu',
    menu: [
      { href: '/upahku', label: 'Beranda', shortLabel: 'Beranda', icon: LayoutDashboard },
      { href: '/upahku/absen', label: 'Absen', shortLabel: 'Absen', icon: CalendarCheck },
      { href: '/upahku/borongan', label: 'Borongan', shortLabel: 'Borongan', icon: Hammer },
      { href: '/upahku/kasbon', label: 'Kasbon', shortLabel: 'Kasbon', icon: HandCoins },
      { href: '/upahku/bayar', label: 'Bayar Upah', shortLabel: 'Bayar Upah', icon: Wallet },
    ],
  },
  {
    nama: 'Biaya UpahKu',
    menu: [{ href: '/upahku/biaya', label: 'Biaya Proyek', shortLabel: 'Biaya', icon: Building2 }],
  },
  {
    nama: 'Data UpahKu',
    menu: [
      { href: '/upahku/proyek', label: 'Proyek', shortLabel: 'Proyek', icon: FolderKanban },
      { href: '/upahku/tukang', label: 'Tukang', shortLabel: 'Tukang', icon: Users },
    ],
  },
];

/** Layar yang memakai Design System UpahKu. Di layar ini warna kerangka ikut dinetralkan (class upk di upahku.css). */
const DESAIN_BARU = ['/upahku/bayar', '/upahku/borongan', '/upahku/kasbon', '/upahku/biaya', '/upahku/proyek'];
export const pakaiDesainBaru = (pathname: string) => DESAIN_BARU.some((h) => pathname === h || pathname.startsWith(`${h}/`));

/** Bar bawah HP, paling banyak 5. */
export const UPAHKU_BAR_BAWAH: MenuUpahku[] = UPAHKU_MENU.flatMap((k) => k.menu).slice(0, 5);
