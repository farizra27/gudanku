'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { saveMasterCategory } from '@/lib/inventoryEngine';
import { normalizeText, sanitizePrefix, suggestUniquePrefix } from '@/lib/categoryEngine';
import type { CategoryType, MasterCategory } from '@/types/database';

interface CategoryFormModalProps {
  open: boolean;
  onClose: () => void;
  initial?: MasterCategory | null;
  defaultType?: CategoryType;
  lockType?: boolean;
  onSaved?: (cat: MasterCategory) => void;
}

/**
 * Form Master Kategori (dipakai di Settings > Master Kategori dan modal cepat "+ Kategori Baru").
 * - Prefix otomatis = 3 konsonan pertama + cek bentrok UNIQUE secara real-time.
 * - Mode Edit: prefix dikunci (readOnly) agar stiker QR yang tercetak tidak berubah.
 */
export function CategoryFormModal({
  open,
  onClose,
  initial = null,
  defaultType = 'ASET',
  lockType = false,
  onSaved,
}: CategoryFormModalProps) {
  const { snapshot, reload, notify } = useAppData();
  const isEdit = Boolean(initial);
  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>(defaultType);
  const [prefix, setPrefix] = useState('');
  const [prefixTouched, setPrefixTouched] = useState(false);
  const [standby, setStandby] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [rackNote, setRackNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.category_name || '');
    setType(initial?.category_type || defaultType);
    setPrefix(initial?.prefix_code || '');
    setPrefixTouched(false);
    setStandby(initial?.is_default_standby || false);
    setKeywords(initial?.auto_keywords || '');
    setRackNote(initial?.rack_note || '');
  }, [open, initial, defaultType]);

  const cats = useMemo(() => snapshot?.master_categories || [], [snapshot]);
  const takenPrefixes = useMemo(
    () => new Set(cats.filter((c) => c.category_id !== initial?.category_id).map((c) => c.prefix_code)),
    [cats, initial]
  );
  const nameClash = cats.some(
    (c) => c.category_id !== initial?.category_id && name.trim() && normalizeText(c.category_name) === normalizeText(name)
  );
  const prefixClash = !isEdit && prefix.length === 3 && takenPrefixes.has(prefix);

  if (!open || !snapshot || typeof document === 'undefined') return null;

  // Portal: modal ini bisa dibuka dari dalam form lain (Tambah Aset / Material) — hindari <form> bersarang
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-3"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Edit Kategori' : 'Kategori Baru'}
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (nameClash || prefixClash) return;
          setSaving(true);
          try {
            const rec = await saveMasterCategory(snapshot, {
              category_id: initial?.category_id,
              category_name: name,
              category_type: type,
              prefix_code: prefix,
              is_default_standby: standby,
              auto_keywords: keywords,
              rack_note: rackNote || null,
            });
            notify(`Kategori ${rec.category_name} (${rec.prefix_code}) tersimpan.`, 'success');
            await reload();
            onSaved?.(rec);
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal simpan kategori', 'error');
          } finally {
            setSaving(false);
          }
        }}
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? `Edit Kategori: ${initial?.category_name}` : 'Kategori Baru'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Nama Kategori *
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
              if (!isEdit && !prefixTouched) setPrefix(suggestUniquePrefix(v, takenPrefixes));
            }}
            placeholder="Misal: Alat Las & Potong"
            className={`min-h-[42px] rounded-control border px-3 text-sm ${nameClash ? 'border-red-400' : 'border-slate-300'}`}
          />
          {nameClash && <span className="text-[0.6875rem] font-bold text-red-600">Nama kategori sudah ada.</span>}
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Tipe *
            <select
              value={type}
              disabled={isEdit || lockType}
              onChange={(e) => setType(e.target.value as CategoryType)}
              className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
            >
              <option value="ASET">Aset</option>
              <option value="MATERIAL">Material</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            <span className="inline-flex items-center gap-1">
              Prefix Kode (3 huruf) * {isEdit && <Lock className="h-3 w-3 text-slate-500" />}
            </span>
            <input
              type="text"
              required
              readOnly={isEdit}
              maxLength={3}
              value={prefix}
              onChange={(e) => {
                setPrefixTouched(true);
                setPrefix(sanitizePrefix(e.target.value));
              }}
              className={`min-h-[42px] rounded-control border px-3 font-mono text-sm font-bold uppercase ${
                isEdit ? 'bg-slate-100 text-slate-600' : prefixClash ? 'border-red-400' : 'border-slate-300'
              }`}
            />
          </label>
        </div>
        {!isEdit && prefix.length === 3 && (
          <div
            className={`inline-flex items-center gap-1 text-[0.6875rem] font-bold ${prefixClash ? 'text-red-600' : 'text-emerald-700'}`}
          >
            {prefixClash ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {prefixClash
              ? `Prefix ${prefix} sudah dipakai — saran: ${suggestUniquePrefix(name || prefix, takenPrefixes)}`
              : `Prefix ${prefix} tersedia. Setelah disimpan prefix dikunci permanen.`}
          </div>
        )}
        {isEdit && (
          <p className="text-[0.6875rem] text-slate-500">
            Prefix dikunci agar ID & stiker QR yang sudah tercetak tidak berubah.
          </p>
        )}

        {type === 'ASET' && (
          <label className="flex items-start gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 font-semibold text-slate-700">
            <input type="checkbox" checked={standby} onChange={(e) => setStandby(e.target.checked)} className="mt-0.5" />
            <span>
              Default <strong>Alat Stand-by Proyek</strong>
              <span className="block text-[0.6875rem] font-normal text-slate-500">
                SKU baru di kategori ini otomatis tinggal di proyek selama proyek Berjalan (tidak masuk Saran Retur).
              </span>
            </span>
          </label>
        )}

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Kata Kunci Auto-Detect (pisahkan dengan koma)
          <textarea
            rows={3}
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="mata bor, gerinda, ..."
            className="rounded-control border border-slate-300 p-2.5 text-sm font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Catatan Rak (opsional)
          <input
            type="text"
            value={rackNote}
            onChange={(e) => setRackNote(e.target.value)}
            placeholder="Misal: Rak C lantai 2"
            className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm font-normal"
          />
        </label>

        <button
          type="submit"
          disabled={saving || nameClash || prefixClash || prefix.length !== 3}
          className="min-h-[44px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
        >
          {isEdit ? 'Simpan Perubahan' : 'Simpan Kategori'}
        </button>
      </form>
    </div>,
    document.body
  );
}
