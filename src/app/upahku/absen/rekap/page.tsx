import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RekapApp } from '@/components/upahku/RekapApp';

export const metadata: Metadata = { title: 'UpahKu — Rekap absen' };

export default function Page() {
  return (
    <Suspense>
      <RekapApp />
    </Suspense>
  );
}
