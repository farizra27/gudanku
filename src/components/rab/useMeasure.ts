'use client';
/** 28 Des: isi & langkah alat Ukur jarak, dipakai lapisan kanvas dan panelnya. */
import React from 'react';
import type { RabMeasure, RabMeasureEnd, RabSiteModel } from '@/types/rab';
import { measureBetween, measureRows, measureStation, measureTargets, measureToward, type MeasureHit, type MeasureObj, type MeasureRow, type MeasureTargets } from '@/lib/rab/rabMeasure';
import type { Pt } from '@/lib/rab/rabGeom';
import { rabUid } from '@/lib/rab/rabId';

const NO_ROWS: MeasureRow[] = [];

export interface MeasureTool {
  open: boolean;
  setOpen: (v: boolean) => void;
  /** null selama alatnya tertutup. */
  targets: MeasureTargets | null;
  rows: MeasureRow[];
  shown: boolean;
  setShown: (v: boolean) => void;
  /** Terkunci: ukuran hanya sementara, denah tidak berubah. */
  temp: boolean;
  first: MeasureObj | null;
  /** Kembali satu langkah: lepas objek pertama. false = tidak ada yang dilepas. */
  back: () => boolean;
  end: RabMeasureEnd;
  setEnd: (e: RabMeasureEnd) => void;
  /** Objek pertama tetap terpilih sesudah satu ukuran jadi. */
  hold: boolean;
  setHold: (v: boolean) => void;
  sel: string | null;
  setSel: (id: string | null) => void;
  /** Ukuran yang menjadi patokan perbandingan. */
  base: string | null;
  setBase: (id: string) => void;
  said: string;
  preview: (o: MeasureObj, p: Pt) => MeasureHit | null;
  pick: (o: MeasureObj, p: Pt) => void;
  patch: (id: string, p: Partial<RabMeasure>) => void;
  remove: (id: string | null) => void;
}

export function useMeasure({ site, floor, hidden, readOnly, active, onChange }: { site: RabSiteModel; floor: number; hidden: Set<string>; readOnly: boolean; active: boolean; onChange: (s: RabSiteModel) => void }): MeasureTool {
  const [open, setOpen] = React.useState(false);
  const [temp, setTemp] = React.useState<RabMeasure[] | null>(null);
  const [off, setOff] = React.useState<boolean | null>(null);
  const [first, setFirst] = React.useState<{ o: MeasureObj; p: Pt } | null>(null);
  const [end, setEnd] = React.useState<RabMeasureEnd>('AS');
  const [hold, setHold] = React.useState(false);
  const [sel, setSel] = React.useState<string | null>(null);
  const [base, setBase] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState('');
  const list = (readOnly ? temp : null) ?? site.measures;
  const shown = !((readOnly ? off : null) ?? site.measures_off);
  const on = open && active;
  const targets = React.useMemo(() => (on ? measureTargets(site, floor, hidden) : null), [on, site, floor, hidden]);
  const rows = React.useMemo(() => ((on || shown) && list?.length ? measureRows(site, list, floor, targets ?? measureTargets(site, floor, hidden)) : NO_ROWS), [on, shown, site, list, floor, hidden, targets]);
  React.useEffect(() => {
    if (readOnly) return;
    setTemp(null);
    setOff(null);
  }, [readOnly]);
  // Denahnya berubah (mis. Undo) atau pindah lantai: objek pertama dipilih ulang.
  React.useEffect(() => setFirst(null), [on, floor, site.rooms]);
  React.useEffect(() => {
    if (!on) setSel(null);
  }, [on]);
  React.useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(''), 3500);
    return () => window.clearTimeout(t);
  }, [said]);

  const save = (next: RabMeasure[]) => {
    if (readOnly) setTemp(next);
    else onChange({ ...site, measures: next.length ? next : undefined });
  };
  const draft = (o: MeasureObj, p: Pt): RabMeasure => ({ id: '', ...(first!.o.ref.k === 'TANAH' && o.ref.k === 'TANAH' ? { floor } : {}), a: first!.o.ref, b: o.ref, ea: end, eb: end, ...(first!.o.k === 'W' && o.k === 'W' ? { at: measureStation(first!.o, p) } : {}) });
  const between = (o: MeasureObj, p: Pt) => (first && first.o.id !== o.id ? measureBetween(first.o, o, draft(o, p), floor, measureToward(site, first.o, o)) : null);
  return {
    open,
    setOpen,
    targets,
    rows,
    shown,
    setShown: (v) => (readOnly ? setOff(!v) : onChange({ ...site, measures_off: v ? undefined : true })),
    temp: readOnly,
    first: first?.o ?? null,
    back: () => {
      if (!first) return false;
      setFirst(null);
      return true;
    },
    end,
    setEnd,
    hold,
    setHold,
    sel,
    setSel,
    base: rows.some((r) => r.m.id === base && r.hit) ? base : (rows.find((r) => r.hit)?.m.id ?? null),
    setBase,
    said,
    preview: between,
    pick: (o, p) => {
      setSaid('');
      if (!first) {
        setSel(null);
        return setFirst({ o, p });
      }
      if (first.o.id === o.id) return setFirst(null);
      if (!between(o, p)) return setSaid('Keduanya segaris atau menempel. Pilih objek lain.');
      const id = rabUid();
      save([...(list || []), { ...draft(o, p), id }]);
      setSel(id);
      if (!hold) setFirst(null);
    },
    patch: (id, p) => save((list || []).map((m) => (m.id === id ? { ...m, ...p } : m))),
    remove: (id) => {
      const gone = new Set(id ? [id] : rows.map((r) => r.m.id));
      save((list || []).filter((m) => !gone.has(m.id)));
      setSel(null);
    },
  };
}
