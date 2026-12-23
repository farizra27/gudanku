import type { Metadata } from 'next';
import { SemuaCatatanApp } from '@/components/kasku/admin/SemuaCatatanApp';

export const metadata: Metadata = { title: 'KasKu — Semua Catatan' };

export default function Page() {
  return <SemuaCatatanApp />;
}
