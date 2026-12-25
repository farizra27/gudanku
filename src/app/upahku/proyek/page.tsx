import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProyekApp } from '@/components/upahku/ProyekApp';

export const metadata: Metadata = { title: 'UpahKu — Proyek' };

export default function Page() {
  return (
    <Suspense>
      <ProyekApp />
    </Suspense>
  );
}
