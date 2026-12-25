'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, X } from 'lucide-react';
import { ULTRAWIDE_QUERY } from '@/lib/uiScale';

/**
 * Pembungkus layar UpahKu berdesain baru. Kolomnya mengikuti lebar isi (container query), bukan lebar jendela.
 * `buka` = panel rincian sedang terbuka; di ultrawide isi bergeser supaya panel tidak menutupinya.
 */
export function Layar({ judul, buka = false, children }: { judul: string; buka?: boolean; children: React.ReactNode }) {
  return (
    <div className={`up${buka ? ' buka' : ''}`}>
      <div className="muat">
        <div className="tumpuk">
          <h1>{judul}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Panel, dialog, dan kabar dipasang di body: container query di Layar akan mengurung `position: fixed` di dalamnya. */
export function Lapisan({ children }: { children: React.ReactNode }) {
  const [siap, setSiap] = useState(false);
  useEffect(() => setSiap(true), []);
  return siap ? createPortal(<div className="up">{children}</div>, document.body) : null;
}

export function useUltrawide(): boolean {
  const [lebar, setLebar] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(ULTRAWIDE_QUERY);
    const ukur = () => setLebar(mq.matches);
    ukur();
    mq.addEventListener('change', ukur);
    return () => mq.removeEventListener('change', ukur);
  }, []);
  return lebar;
}

const BISA_FOKUS = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';
/** Lapisan yang sedang terbuka, yang teratas terakhir. Hanya yang teratas menjawab Escape dan Tab. */
const tumpukan: object[] = [];

/** Fokus masuk saat terbuka, tertahan di dalam bila `modal`, dan kembali ke tombol asalnya saat ditutup. */
function useLapisan(tutup: () => void, modal: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const tutupRef = useRef(tutup);
  tutupRef.current = tutup;
  const modalRef = useRef(modal);
  modalRef.current = modal;

  useEffect(() => {
    const aku = {};
    const asal = document.activeElement as HTMLElement | null;
    tumpukan.push(aku);
    ref.current?.focus({ preventScroll: true });
    const tombol = (e: KeyboardEvent) => {
      const el = ref.current;
      if (!el || tumpukan[tumpukan.length - 1] !== aku) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        tutupRef.current();
      } else if (e.key === 'Tab' && modalRef.current) {
        const isi = [...el.querySelectorAll<HTMLElement>(BISA_FOKUS)].filter((x) => x.offsetParent !== null);
        const kini = document.activeElement;
        const ujung = e.shiftKey ? isi[0] : isi[isi.length - 1];
        if (isi.length === 0 || kini === ujung || kini === el || !el.contains(kini)) {
          e.preventDefault();
          (e.shiftKey ? isi[isi.length - 1] : isi[0])?.focus();
        }
      }
    };
    document.addEventListener('keydown', tombol);
    return () => {
      document.removeEventListener('keydown', tombol);
      tumpukan.splice(tumpukan.indexOf(aku), 1);
      if (asal?.isConnected) asal.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!modal) return;
    const lama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = lama;
    };
  }, [modal]);

  return ref;
}

/** Rincian satu hal: memenuhi layar di HP, di kanan pada laptop, di samping isi pada ultrawide. */
export function PanelRincian({ judul, tutup, kaki, children }: { judul: string; tutup: () => void; kaki?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Lapisan>
      <IsiPanel judul={judul} tutup={tutup} kaki={kaki}>
        {children}
      </IsiPanel>
    </Lapisan>
  );
}

function IsiPanel({ judul, tutup, kaki, children }: { judul: string; tutup: () => void; kaki?: React.ReactNode; children: React.ReactNode }) {
  const modal = !useUltrawide();
  const ref = useLapisan(tutup, modal);
  return (
    <>
      <button type="button" className="tirai" aria-label="Tutup rincian" tabIndex={-1} onClick={tutup} />
      <div ref={ref} tabIndex={-1} className="panel" role="dialog" aria-modal={modal} aria-label={judul} style={{ outline: 0 }}>
        <header>
          <h2>{judul}</h2>
          <button type="button" className="ik" aria-label="Tutup" onClick={tutup}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="gulir">{children}</div>
        {kaki && <footer>{kaki}</footer>}
      </div>
    </>
  );
}

/** Hanya untuk tindakan yang mengunci uang. Judulnya pertanyaan tentang kejadian nyata. */
export function Dialog(props: { judul: string; ya: string; tidak?: string; sibuk?: boolean; galat?: string | null; onYa: () => void; tutup: () => void; children: React.ReactNode }) {
  return (
    <Lapisan>
      <IsiDialog {...props} />
    </Lapisan>
  );
}

function IsiDialog({ judul, ya, tidak = 'Belum', sibuk = false, galat, onYa, tutup, children }: React.ComponentProps<typeof Dialog>) {
  const ref = useLapisan(() => !sibuk && tutup(), true);
  return (
    <div className="dlg">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={judul} style={{ outline: 0 }}>
        <h2>{judul}</h2>
        {children}
        {galat && (
          <p className="err" role="alert">
            {galat}
          </p>
        )}
        <div className="dg">
          <button type="button" className="btn" disabled={sibuk} onClick={tutup}>
            {tidak}
          </button>
          <button type="button" className="btn utama" disabled={sibuk} onClick={onYa}>
            {sibuk ? 'Menyimpan...' : ya}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pesan singkat sesudah menyimpan. Pasang `kabar` sekali di layar, panggil `beri('Amplop Yono dibayar, Rp. 1.340.000')`. */
export function useKabar(): { kabar: React.ReactNode; beri: (teks: string) => void } {
  const [teks, setTeks] = useState('');
  const jam = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(jam.current), []);
  const beri = useCallback((t: string) => {
    window.clearTimeout(jam.current);
    setTeks(t);
    jam.current = window.setTimeout(() => setTeks(''), 5000);
  }, []);
  return {
    beri,
    kabar: (
      <Lapisan>
        <div role="status">
          {teks && (
            <div className="kabar">
              <CircleCheck size={18} aria-hidden="true" />
              <span>{teks}</span>
            </div>
          )}
        </div>
      </Lapisan>
    ),
  };
}
