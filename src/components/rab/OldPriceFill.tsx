'use client';

/** 31 Des: isi baris Rp. 0 dengan harga terakhir dari Excel RAB lama, dengan daftar yang bisa dipilih sebelum dijalankan. */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { History } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { oldPriceFinder, oldSourceOf } from '@/lib/rab/autoRab';
import { isItemRow } from '@/lib/rab/rabSheet';
import { fmt } from '@/lib/rab/rabRooms';
import { fillOldPrices } from '@/lib/rab/rabStore';
import type { RabWorkItem } from '@/types/rab';
import { RabModal, btnPrimary, btnSecondary, rp } from './RabUi';

export function OldPriceFill({ rabId, rows }: { rabId: string; rows: RabWorkItem[] }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [ask, setAsk] = useState(false);
  const [off, setOff] = useState<Set<string>>(() => new Set());
  const masters = rab?.rab_work_masters;
  const imports = rab?.rab_historical_imports;
  const zero = useMemo(() => rows.filter((r) => isItemRow(r) && r.work_name.trim() && !(Number(r.unit_price_rab) > 0)), [rows]);
  const list = useMemo(() => {
    if (!zero.length || !imports?.length) return [];
    const find = oldPriceFinder(masters || [], imports);
    return zero.flatMap((it) => {
      const h = find(it.work_name, it.unit);
      return h ? [{ it, price: h.price, source: oldSourceOf(h.from) }] : [];
    });
  }, [zero, masters, imports]);
  if (!zero.length) return null;
  if (!imports?.length)
    return (
      <p className="rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700" data-testid="old-price-empty">
        {zero.length} baris masih Rp. 0. Impor Excel RAB lama supaya bisa diisi dengan harga proyek terakhir.{' '}
        <Link href="/rab?aksi=impor" className="font-semibold underline">
          Impor Excel RAB Lama
        </Link>
      </p>
    );
  if (!list.length) return null;
  const chosen = list.filter((x) => !off.has(x.it.id));
  const sum = chosen.reduce((a, x) => a + x.price * (Number(x.it.volume) || 0), 0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2" data-testid="old-price">
        <p className="min-w-0 flex-1 text-xs text-slate-700">
          {zero.length} baris masih Rp. 0, {list.length} di antaranya ada harganya di RAB lama.
        </p>
        <button type="button" className={`${btnSecondary} max-sm:w-full max-sm:justify-center`} onClick={() => { setOff(new Set()); setAsk(true); }} data-testid="old-price-open">
          <History /> Isi harga RAB lama
        </button>
      </div>
      {ask && (
        <RabModal
          size="lg"
          title="Isi harga dari RAB lama"
          subtitle="Harga terakhir dari proyek terakhir untuk pekerjaan yang sama. Baris yang sudah berharga tidak diubah."
          onClose={() => setAsk(false)}
          footer={
            <>
              <button type="button" className={btnSecondary} onClick={() => setAsk(false)}>
                Batal
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={!chosen.length}
                data-testid="old-price-ok"
                onClick={() => {
                  setAsk(false);
                  void run(() => fillOldPrices(activeUser, rabId, chosen.map((x) => ({ id: x.it.id, price: x.price, source: x.source }))), (n) => `${n} harga diisi dari RAB lama dan ditandai Cek Harga.`);
                }}
              >
                <History /> Isi {chosen.length} harga
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-slate-700">
            Menambah <b className="tabular-nums text-slate-900">{rp(sum)}</b> ke RAB. Semua baris ini ditandai Cek Harga.
          </p>
          <ul className="flex flex-col divide-y divide-slate-100 rounded-card border border-slate-200">
            {list.map((x) => (
              <li key={x.it.id}>
                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    checked={!off.has(x.it.id)}
                    onChange={() =>
                      setOff((cur) => {
                        const n = new Set(cur);
                        if (!n.delete(x.it.id)) n.add(x.it.id);
                        return n;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3 max-sm:flex-col max-sm:gap-0">
                      <span className="min-w-0 font-semibold text-slate-900">{x.it.work_name}</span>
                      <span className="shrink-0 tabular-nums text-slate-900">
                        {rp(x.price)} /{x.it.unit}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {x.source} · {fmt(Number(x.it.volume))} {x.it.unit} = {rp(x.price * Number(x.it.volume))}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </RabModal>
      )}
    </>
  );
}
