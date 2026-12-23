import type { Metadata } from 'next';
import { RincianProyekApp } from '@/components/kasku/admin/RincianProyekApp';

export const metadata: Metadata = { title: 'KasKu — Rincian Proyek' };

export default function Page() {
  return <RincianProyekApp />;
}
