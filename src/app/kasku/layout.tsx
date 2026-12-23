import type { Metadata, Viewport } from 'next';
import { PenjagaAkses } from '@/components/kasku/PenjagaAkses';
import s from '@/components/kasku/kasku.module.css';

export const metadata: Metadata = {
  title: 'KasKu — Buku Kas',
  description: 'Buku kas harian dan proyek',
  manifest: '/kasku/manifest.json',
  icons: { icon: '/kasku/icon-192.png', apple: '/kasku/icon-192.png' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5, // boleh dicubit untuk memperbesar
  themeColor: '#F4F6F9',
};

export default function KasKuLayout({ children }: { children: React.ReactNode }) {
  return <div className={s.akar}><PenjagaAkses>{children}</PenjagaAkses></div>;
}
