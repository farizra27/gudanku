import type { Metadata } from 'next';
import { Suspense } from 'react';
import { KasbonApp } from '@/components/upahku/KasbonApp';

export const metadata: Metadata = { title: 'UpahKu — Kasbon' };

export default function Page() {
  return (
    <Suspense>
      <KasbonApp />
    </Suspense>
  );
}
