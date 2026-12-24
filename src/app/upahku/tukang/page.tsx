import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TukangApp } from '@/components/upahku/TukangApp';

export const metadata: Metadata = { title: 'UpahKu — Tukang' };

export default function Page() {
  return (
    <Suspense>
      <TukangApp />
    </Suspense>
  );
}
