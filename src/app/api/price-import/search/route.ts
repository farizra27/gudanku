import { NextResponse } from 'next/server';
import { marketplaceSearchLinks, searchMarketPrices } from '@/lib/priceScraper';

export const dynamic = 'force-dynamic';

/** GET /api/price-import/search?q=nama barang -> kandidat harga pasar + link pencarian marketplace. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') || '').trim().slice(0, 120);
  if (!q) return NextResponse.json({ error: 'Isi nama barang.' }, { status: 400 });
  const links = marketplaceSearchLinks(q);
  try {
    const results = await searchMarketPrices(q);
    return NextResponse.json({ query: q, results, links });
  } catch (err) {
    return NextResponse.json({
      query: q,
      results: [],
      links,
      error: err instanceof Error ? `Pencarian otomatis gagal: ${err.message}` : 'Pencarian otomatis gagal.',
    });
  }
}
