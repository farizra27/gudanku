import { NextResponse } from 'next/server';
import { assertPublicHttpUrl, fetchText } from '@/lib/priceScraper';
import { toGoogleSheetCsvUrl } from '@/lib/spreadsheetParser';

export const dynamic = 'force-dynamic';

/** GET /api/price-import/sheet?url=... -> isi CSV dari Google Sheet publik / URL CSV. */
export async function GET(req: Request) {
  try {
    const raw = new URL(req.url).searchParams.get('url') || '';
    if (!raw.trim()) return NextResponse.json({ error: 'Isi link Google Sheet atau URL CSV.' }, { status: 400 });
    const csvUrl = toGoogleSheetCsvUrl(raw);
    assertPublicHttpUrl(csvUrl);
    const { text, contentType } = await fetchText(csvUrl, 15000, 5_000_000);
    if (/text\/html/i.test(contentType) && /<html/i.test(text.slice(0, 500))) {
      return NextResponse.json(
        {
          error:
            'Sheet tidak bisa dibaca. Pastikan akses berbagi "Siapa saja yang memiliki link" (Viewer) atau gunakan File > Bagikan > Publikasikan ke web (CSV).',
        },
        { status: 422 }
      );
    }
    return NextResponse.json({ csv: text, source_url: csvUrl });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Gagal mengambil Google Sheet.' }, { status: 502 });
  }
}
