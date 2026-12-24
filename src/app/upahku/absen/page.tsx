import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AbsenApp } from '@/components/upahku/AbsenApp';

export const metadata: Metadata = { title: 'UpahKu — Absen' };

export default function Page() {
  return (
    <Suspense>
      <AbsenApp />
    </Suspense>
  );
}
