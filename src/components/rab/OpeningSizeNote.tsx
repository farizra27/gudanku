/** Revisi 24 Des: penjelasan ukuran pintu/jendela di bawah kolom Lebar × Tinggi, dihitung dari angka yang sedang diisi. */
import type { RabOpeningType } from '@/types/rab';
import { hasKusen, holeH, holeW, KUSEN } from '@/lib/rab/rabOpeningSize';

const cm = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });

export function OpeningSizeNote({ t }: { t: Pick<RabOpeningType, 'kind' | 'width' | 'height'> }) {
  const k = cm(KUSEN);
  if (!hasKusen(t))
    return (
      <p className="text-xs leading-snug text-slate-500" data-testid="opening-size-note">
        Ukuran ini = bolongan dinding ({cm(holeW(t))} × {cm(holeH(t))} cm), karena {t.kind === 'PAGAR' ? 'pagar' : 'roster'} tidak memakai kusen.
      </p>
    );
  const door = t.kind === 'PINTU';
  return (
    <p className="text-xs leading-snug text-slate-500" data-testid="opening-size-note">
      Isi ukuran <b className="text-slate-700">daun</b>, bukan bolongan. Kusen {k} cm ditambahkan otomatis di kiri, kanan, {door ? 'dan atas' : 'atas, dan bawah'}. Bolongan dinding ={' '}
      <b className="text-slate-700">
        {cm(holeW(t))} × {cm(holeH(t))} cm
      </b>
      .
    </p>
  );
}
