import type { Metadata } from 'next';
import { RingkasanApp } from '@/components/kasku/admin/RingkasanApp';

export const metadata: Metadata = { title: 'KasKu — Ringkasan' };

export default function Page() {
  return <RingkasanApp />;
}
