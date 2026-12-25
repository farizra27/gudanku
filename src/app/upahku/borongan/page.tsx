import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BoronganApp } from '@/components/upahku/BoronganApp';

export const metadata: Metadata = { title: 'UpahKu — Borongan' };

export default function Page() {
  return (
    <Suspense>
      <BoronganApp />
    </Suspense>
  );
}
