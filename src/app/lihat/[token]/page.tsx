import type { Metadata } from 'next';
import { ClientViewer } from '@/components/rab/ClientViewer';

/** Halaman klien: rumah 3D hanya lihat (tanpa login). Tidak diindeks & token tidak bocor lewat referrer. */
export const metadata: Metadata = {
  title: 'Rumah 3D',
  description: 'Lihat desain rumah dalam 3D.',
  manifest: null,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function LihatPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ClientViewer token={token} />;
}
