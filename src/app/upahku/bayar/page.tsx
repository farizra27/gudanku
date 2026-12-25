import type { Metadata } from 'next';
import { BayarApp } from '@/components/upahku/BayarApp';

export const metadata: Metadata = { title: 'UpahKu — Bayar Upah' };

export default function Page() {
  return <BayarApp />;
}
