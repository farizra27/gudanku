import type { Metadata } from 'next';
import { SettingsKasKu } from '@/components/kasku/SettingsKasKu';

export const metadata: Metadata = { title: 'KasKu — Settings' };

export default function Page() {
  return <SettingsKasKu />;
}
