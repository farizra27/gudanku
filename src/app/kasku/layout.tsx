import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { PenjagaAkses } from '@/components/kasku/PenjagaAkses';
import s from '@/components/kasku/kasku.module.css';

// Atkinson Hyperlegible (OFL, lihat fonts/LICENSE.txt): dirancang supaya angka dan huruf tidak tertukar.
const atkinson = localFont({
  src: [
    { path: './fonts/atkinson-hyperlegible-latin-400-normal.woff2', weight: '400' },
    { path: './fonts/atkinson-hyperlegible-latin-700-normal.woff2', weight: '700' },
  ],
  display: 'swap',
  variable: '--font-kasku',
});

export const metadata: Metadata = {
  title: 'Buku Kas',
  description: 'Buku kas harian dan proyek',
  manifest: '/kasku/manifest.json',
  icons: { icon: '/kasku/icon-192.png', apple: '/kasku/icon-192.png' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5, // boleh dicubit untuk memperbesar
  themeColor: '#FBF6E9',
};

export default function KasKuLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${atkinson.variable} ${s.akar}`}><PenjagaAkses>{children}</PenjagaAkses></div>;
}
