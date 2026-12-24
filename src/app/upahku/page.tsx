import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BerandaApp } from '@/components/upahku/BerandaApp';

export const metadata: Metadata = { title: 'UpahKu — Beranda' };

export default function Page() {
  return (
    <Suspense>
      <BerandaApp />
    </Suspense>
  );
}
