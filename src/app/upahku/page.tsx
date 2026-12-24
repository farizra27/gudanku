import type { Metadata } from 'next';
import { LayarMenyusul } from '@/components/upahku/LayarMenyusul';

export const metadata: Metadata = { title: 'UpahKu — Beranda' };

export default function Page() {
  return <LayarMenyusul judul="Beranda" />;
}
