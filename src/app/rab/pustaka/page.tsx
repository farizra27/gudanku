'use client';

/** Pustaka RaB.Ku: penjelasan semua fitur, termasuk Editor DWG. Isinya dimuat belakangan karena besar. */
import dynamic from 'next/dynamic';

const AppPustaka = dynamic(() => import('@/components/rab/AppPustaka').then((m) => m.AppPustaka), {
  ssr: false,
  loading: () => <p className="text-sm text-slate-600">Memuat Pustaka…</p>,
});

export default function PustakaPage() {
  return <AppPustaka />;
}
