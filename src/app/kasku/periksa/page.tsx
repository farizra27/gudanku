import type { Metadata } from 'next';
import { PeriksaApp } from '@/components/kasku/admin/PeriksaApp';

export const metadata: Metadata = { title: 'KasKu — Perlu Diperiksa' };

export default function Page() {
  return <PeriksaApp />;
}
