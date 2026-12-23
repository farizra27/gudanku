import type { Metadata } from 'next';
import { LaporanApp } from '@/components/kasku/admin/LaporanApp';

export const metadata: Metadata = { title: 'KasKu — Laporan' };

export default function Page() {
  return <LaporanApp />;
}
