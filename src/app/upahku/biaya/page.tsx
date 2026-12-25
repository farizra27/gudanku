import type { Metadata } from 'next';
import { BiayaApp } from '@/components/upahku/BiayaApp';

export const metadata: Metadata = { title: 'UpahKu — Biaya Proyek' };

export default function Page() {
  return <BiayaApp />;
}
