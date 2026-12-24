import type { Metadata } from 'next';
import { LayarMenyusul } from '@/components/upahku/LayarMenyusul';

export const metadata: Metadata = { title: 'UpahKu — Tukang' };

export default function Page() {
  return <LayarMenyusul judul="Tukang" />;
}
