import type { Metadata } from 'next';
import { ImportApp } from '@/components/upahku/ImportApp';

export const metadata: Metadata = { title: 'UpahKu — Import Excel' };

export default function Page() {
  return <ImportApp />;
}
