'use client';

/**
 * Revisi 16 Des: Settings › Master Data › Master Spesifikasi Material.
 * Ukuran per biji / lembar / batang + tumpang (overlap) untuk hitungan kebutuhan material RaB.Ku (atap, finishing,
 * pemipaan). Ubah ukuran = versi baru dengan tanggal berlaku (riwayat tetap tersimpan). Tautkan ke Master Barang
 * GudanKu atau tambah barang baru (RaB.Ku tidak mengubah/menghapus barang GudanKu).
 */
import React, { useMemo, useState } from 'react';
import { Archive, History, Link2, PencilLine, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  activeVersion,
  addSpecVersion,
  CALC_FIELDS,
  createSpec,
  describeVersion,
  FIELD_LABEL,
  patchSpec,
  rabCreateMaterial,
  ROOF_MATERIAL_KINDS,
  ROOF_MATERIAL_LABEL,
  seedSpecs,
  SPEC_CALC_LABEL,
  SPEC_GROUP_LABEL,
  SPEC_GROUPS,
  SPEC_SEED,
  slopeQty,
  useMaterialSpecs,
  versionAt,
  versionNo,
} from '@/lib/rab/materialSpecs';
import type { MasterMaterialSpec, MaterialSpecCalc, MaterialSpecGroup, MaterialSpecVersion, RoofMaterialKind } from '@/types/rab';

const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums focus:border-primary focus:outline-none';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const chip = (on: boolean) =>
  `inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-bold ${on ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'}`;
const btn = 'inline-flex min-h-[34px] items-center gap-1 rounded-control border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Draft = Partial<Record<keyof MaterialSpecVersion, string>>;
const toDraft = (v: MaterialSpecVersion | null): Draft => {
  const d: Draft = {};
  if (!v) return d;
  for (const k of Object.keys(FIELD_LABEL) as (keyof MaterialSpecVersion)[]) if (v[k] != null) d[k] = String(v[k]);
  return d;
};
const fromDraft = (d: Draft) => {
  const o: Record<string, number | string> = {};
  for (const [k, val] of Object.entries(d)) {
    if (k === 'note' || k === 'valid_from') {
      if (val) o[k] = val;
    } else {
      const n = Number(String(val ?? '').replace(',', '.'));
      if (Number.isFinite(n) && n > 0) o[k] = n;
    }
  }
  return o;
};

function VersionFields({ calc, draft, onChange }: { calc: MaterialSpecCalc; draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {CALC_FIELDS[calc].map((k) => (
        <label key={k} className={lbl}>
          {FIELD_LABEL[k]}
          <input className={`${inp} text-right`} inputMode="decimal" value={draft[k] ?? ''} onChange={(e) => onChange({ ...draft, [k]: e.target.value })} aria-label={FIELD_LABEL[k]} data-testid={`spec-f-${k}`} />
        </label>
      ))}
    </div>
  );
}

export function MasterMaterialSpecPanel() {
  const { snapshot, notify } = useAppData();
  const rows = useMaterialSpecs();
  const [group, setGroup] = useState<MaterialSpecGroup | 'ALL'>('ALL');
  const [q, setQ] = useState('');
  const [showArch, setShowArch] = useState(false);
  const [adding, setAdding] = useState(false);
  const missingSeed = SPEC_SEED.filter((s) => !rows.some((r) => r.name.trim().toLowerCase() === s.name.toLowerCase())).length;

  const shown = rows
    .filter((r) => !!r.is_archived === showArch)
    .filter((r) => group === 'ALL' || r.group === group)
    .filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <section className="flex flex-col gap-4" data-testid="master-material-specs">
      <div>
        <h3 className="text-base font-bold text-slate-900">Master Spesifikasi Material</h3>
        <p className="text-xs text-slate-500">
          Ukuran per biji, lembar atau batang beserta tumpangnya (overlap). Sistem memakai ukuran efektif (ukuran − tumpang) untuk menghitung kebutuhan material atap, finishing dan pemipaan. Mengubah ukuran membuat <b>versi baru</b> dengan tanggal berlaku, jadi riwayat penyusutan ukuran tetap terlihat (juga di Master Barang GudanKu). SKU tetap sama selama produknya sama; buat spesifikasi baru hanya bila merek, tipe, ukuran nominal atau kode pabrik berbeda.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg" onClick={() => setAdding((v) => !v)} data-testid="spec-add-toggle">
          <Plus className="h-4 w-4" /> Tambah spesifikasi
        </button>
        {missingSeed > 0 && (
          <button
            type="button"
            className={btn}
            onClick={async () => {
              const n = await seedSpecs(snapshot);
              notify(`${n} spesifikasi contoh ditambahkan. Cek ukurannya sebelum dipakai.`, 'success');
            }}
            data-testid="spec-seed"
          >
            <Sparkles className="h-4 w-4" /> Isi data contoh ({missingSeed})
          </button>
        )}
        <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <input type="checkbox" checked={showArch} onChange={(e) => setShowArch(e.target.checked)} /> Arsip
        </label>
      </div>

      {adding && <AddSpecForm onDone={() => setAdding(false)} />}

      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        <button type="button" className={chip(group === 'ALL')} onClick={() => setGroup('ALL')}>
          Semua ({rows.filter((r) => !!r.is_archived === showArch).length})
        </button>
        {SPEC_GROUPS.map((g) => {
          const n = rows.filter((r) => r.group === g && !!r.is_archived === showArch).length;
          if (!n && g !== 'ATAP') return null;
          return (
            <button key={g} type="button" className={chip(group === g)} onClick={() => setGroup(g)}>
              {SPEC_GROUP_LABEL[g]} ({n})
            </button>
          );
        })}
      </div>
      <input className={inp} placeholder="Cari nama spesifikasi..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari spesifikasi" />

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {shown.length === 0 && <p className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">{rows.length ? 'Tidak ada data.' : 'Belum ada spesifikasi. Tekan "Isi data contoh" atau "Tambah spesifikasi".'}</p>}
        {shown.map((r) => (
          <SpecCard key={r.spec_id} spec={r} />
        ))}
      </div>
    </section>
  );
}

function AddSpecForm({ onDone }: { onDone: () => void }) {
  const { snapshot, notify } = useAppData();
  const [name, setName] = useState('');
  const [group, setGroup] = useState<MaterialSpecGroup>('ATAP');
  const [calc, setCalc] = useState<MaterialSpecCalc>('BIJI');
  const [roof, setRoof] = useState<RoofMaterialKind>('GENTENG_BETON');
  const [draft, setDraft] = useState<Draft>({});
  return (
    <div className="flex flex-col gap-3 rounded-card border-2 border-primary/60 bg-white p-3" data-testid="spec-add-form">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={`${lbl} col-span-2`}>
          Nama
          <input className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Genteng beton Kanmuri" data-testid="spec-name" />
        </label>
        <label className={lbl}>
          Kelompok
          <select className={inp} value={group} onChange={(e) => setGroup(e.target.value as MaterialSpecGroup)}>
            {SPEC_GROUPS.map((g) => (
              <option key={g} value={g}>
                {SPEC_GROUP_LABEL[g]}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Cara hitung
          <select className={inp} value={calc} onChange={(e) => setCalc(e.target.value as MaterialSpecCalc)} data-testid="spec-calc">
            {(Object.keys(SPEC_CALC_LABEL) as MaterialSpecCalc[]).map((c) => (
              <option key={c} value={c}>
                {SPEC_CALC_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        {group === 'ATAP' && (
          <label className={`${lbl} col-span-2`}>
            Jenis material atap
            <select className={inp} value={roof} onChange={(e) => setRoof(e.target.value as RoofMaterialKind)}>
              {ROOF_MATERIAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ROOF_MATERIAL_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <VersionFields calc={calc} draft={draft} onChange={setDraft} />
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onDone}>
          Batal
        </button>
        <button
          type="button"
          className="inline-flex min-h-[34px] items-center gap-1 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg"
          data-testid="spec-add-save"
          onClick={async () => {
            if (!name.trim()) return notify('Nama wajib diisi.', 'error');
            await createSpec({ name, group, calc, roof_kind: group === 'ATAP' ? roof : undefined, v: fromDraft(draft) }, snapshot);
            notify(`Spesifikasi "${name.trim()}" ditambahkan.`, 'success');
            onDone();
          }}
        >
          Simpan
        </button>
      </div>
    </div>
  );
}

function SpecCard({ spec }: { spec: MasterMaterialSpec }) {
  const { snapshot, notify } = useAppData();
  const [mode, setMode] = useState<null | 'edit' | 'history' | 'link'>(null);
  const v = activeVersion(spec);
  const no = versionNo(spec, v);
  const mat = spec.material_id ? snapshot?.materials.find((m) => m.material_id === spec.material_id) : undefined;
  const ex = v && spec.group === 'ATAP' ? slopeQty(spec.calc, v, 10, 5) : null;
  return (
    <div className={`flex flex-col gap-2 rounded-card border bg-white p-3 ${spec.is_archived ? 'border-dashed border-slate-300 opacity-70' : 'border-slate-200'}`} data-testid="spec-card">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold text-slate-900">{spec.name}</div>
          <div className="text-[0.6875rem] text-slate-500">
            {SPEC_GROUP_LABEL[spec.group]}
            {spec.roof_kind ? ` · ${ROOF_MATERIAL_LABEL[spec.roof_kind]}` : ''} · {SPEC_CALC_LABEL[spec.calc]}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-900/85 px-2 py-0.5 text-[0.6875rem] font-bold text-white" title="Versi aktif">
          v{no}
        </span>
      </div>
      <div className="text-xs text-slate-700" data-testid="spec-desc">
        {describeVersion(spec.calc, v)}
        {v && <span className="text-slate-500"> · berlaku sejak {v.valid_from}</span>}
      </div>
      {ex && ex.qty > 0 && (
        <div className="rounded-control bg-amber-50 px-2 py-1 text-[0.6875rem] text-amber-900" data-testid="spec-example">
          Contoh: bidang atap 10 × 5 m (50 m²) butuh <b>{fmt(ex.qty)} {ex.unit}</b> ({ex.detail}, sudah termasuk sisa potong).
        </div>
      )}
      <div className="flex items-center gap-1.5 text-[0.6875rem]">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        {mat ? (
          <span className="truncate text-slate-700">
            Master Barang: <b>{mat.material_name}</b> {mat.size !== '-' ? mat.size : ''} <span className="font-mono text-slate-400">{mat.material_id}</span>
          </span>
        ) : (
          <span className="text-slate-500">Belum ditautkan ke Master Barang GudanKu</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {!spec.is_archived && (
          <>
            <button type="button" className={btn} onClick={() => setMode(mode === 'edit' ? null : 'edit')} data-testid="spec-edit">
              <PencilLine className="h-3.5 w-3.5" /> Ubah ukuran
            </button>
            <button type="button" className={btn} onClick={() => setMode(mode === 'link' ? null : 'link')} data-testid="spec-link">
              <Link2 className="h-3.5 w-3.5" /> Tautkan
            </button>
          </>
        )}
        <button type="button" className={btn} onClick={() => setMode(mode === 'history' ? null : 'history')} data-testid="spec-history">
          <History className="h-3.5 w-3.5" /> Riwayat ({spec.versions.length})
        </button>
        <button
          type="button"
          className={btn}
          onClick={async () => {
            await patchSpec(spec.spec_id, { is_archived: !spec.is_archived || undefined });
            notify(spec.is_archived ? `${spec.name} dipulihkan.` : `${spec.name} diarsipkan (riwayat tetap tersimpan).`, 'success');
          }}
        >
          {spec.is_archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />} {spec.is_archived ? 'Pulihkan' : 'Arsipkan'}
        </button>
      </div>
      {mode === 'edit' && <EditVersion spec={spec} onDone={() => setMode(null)} />}
      {mode === 'link' && <LinkMaterial spec={spec} onDone={() => setMode(null)} />}
      {mode === 'history' && <SpecHistory spec={spec} />}
    </div>
  );
}

function EditVersion({ spec, onDone }: { spec: MasterMaterialSpec; onDone: () => void }) {
  const { snapshot, notify } = useAppData();
  const [draft, setDraft] = useState<Draft>(() => toDraft(activeVersion(spec)));
  const [from, setFrom] = useState(today());
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-col gap-2 rounded-control border border-primary/50 bg-primary-soft/40 p-2" data-testid="spec-edit-form">
      <VersionFields calc={spec.calc} draft={draft} onChange={setDraft} />
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Berlaku sejak
          <input type="date" className={inp} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className={lbl}>
          Catatan (alasan)
          <input className={inp} value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. ukuran menyusut dari pabrik" data-testid="spec-note" />
        </label>
      </div>
      <p className="text-[0.6875rem] text-slate-500">Disimpan sebagai versi baru. Versi lama tetap ada di riwayat dan tetap dipakai batch stok yang masuk sebelum tanggal berlaku.</p>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onDone}>
          Batal
        </button>
        <button
          type="button"
          className="inline-flex min-h-[34px] items-center gap-1 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg"
          data-testid="spec-edit-save"
          onClick={async () => {
            await addSpecVersion(spec.spec_id, { ...fromDraft(draft), valid_from: from, note }, snapshot);
            notify(`${spec.name}: versi baru disimpan.`, 'success');
            onDone();
          }}
        >
          Simpan versi baru
        </button>
      </div>
    </div>
  );
}

function LinkMaterial({ spec, onDone }: { spec: MasterMaterialSpec; onDone: () => void }) {
  const { snapshot, notify, reload } = useAppData();
  const [q, setQ] = useState(spec.name);
  const mats = useMemo(() => (snapshot?.materials || []).filter((m) => !m.is_archived), [snapshot]);
  const cats = (snapshot?.master_categories || []).filter((c) => c.category_type === 'MATERIAL');
  const [cat, setCat] = useState(cats[0]?.category_name || '');
  const [unit, setUnit] = useState(spec.calc === 'LEMBAR' ? 'Lembar' : spec.calc === 'BATANG' ? 'Batang' : spec.calc === 'LUAS' ? 'm²' : 'Biji');
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = mats.filter((m) => words.every((w) => `${m.material_name} ${m.size} ${m.material_id}`.toLowerCase().includes(w))).slice(0, 8);
  if (!snapshot) return null;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-2" data-testid="spec-link-form">
      <input className={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari barang di Master Barang..." aria-label="Cari barang" />
      <div className="flex flex-col gap-1">
        {found.length === 0 && <span className="text-[0.6875rem] text-slate-500">Tidak ada barang yang cocok.</span>}
        {found.map((m) => (
          <button
            key={m.material_id}
            type="button"
            className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-left text-xs hover:bg-primary-soft"
            onClick={async () => {
              await patchSpec(spec.spec_id, { material_id: m.material_id });
              notify(`${spec.name} ditautkan ke ${m.material_name}.`, 'success');
              onDone();
            }}
          >
            <span className="truncate">
              <b>{m.material_name}</b> {m.size !== '-' ? m.size : ''}
            </span>
            <span className="font-mono text-[0.625rem] text-slate-400">{m.material_id}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-2">
        <span className="text-[0.6875rem] font-semibold text-slate-600">Belum ada? Tambah ke Master Barang GudanKu (stok 0, barang lama tidak diubah):</span>
        <div className="grid grid-cols-2 gap-2">
          <select className={inp} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Kategori">
            {cats.map((c) => (
              <option key={c.category_id} value={c.category_name}>
                {c.category_name}
              </option>
            ))}
          </select>
          <input className={inp} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Satuan beli" placeholder="Satuan beli" />
        </div>
        <button
          type="button"
          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg"
          data-testid="spec-create-material"
          onClick={async () => {
            try {
              const v = activeVersion(spec);
              const size = v && (v.p_cm || v.l_cm) ? `${v.p_cm ?? '-'}×${v.l_cm ?? '-'} cm` : v?.len_m ? `${v.len_m} m` : '-';
              const res = await rabCreateMaterial(snapshot, { name: spec.name, size, category: cat, unit });
              await patchSpec(spec.spec_id, { material_id: res.material_id });
              await reload();
              notify(res.existed ? `Barang sudah ada (${res.material_id}), langsung ditautkan.` : `Barang ${res.material_id} ditambahkan ke Master Barang dan ditautkan.`, 'success');
              onDone();
            } catch (e) {
              notify(e instanceof Error ? e.message : 'Gagal menambah barang', 'error');
            }
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Tambah &quot;{spec.name}&quot; ke Master Barang
        </button>
        {spec.material_id && (
          <button
            type="button"
            className={btn}
            onClick={async () => {
              await patchSpec(spec.spec_id, { material_id: null });
              onDone();
            }}
          >
            Lepas tautan
          </button>
        )}
      </div>
    </div>
  );
}

/** Riwayat versi + batch stok GudanKu yang memakai tiap versi (berdasarkan tanggal masuk). Dipakai juga di Master Barang. */
export function SpecHistory({ spec }: { spec: MasterMaterialSpec }) {
  const { snapshot } = useAppData();
  const vs = [...spec.versions].sort((a, b) => a.valid_from.localeCompare(b.valid_from) || a.created_at.localeCompare(b.created_at));
  const act = activeVersion(spec);
  const users = new Map((snapshot?.users || []).map((u) => [u.user_id, u.full_name]));
  const batches = spec.material_id ? (snapshot?.material_stocks || []).filter((s) => s.material_id === spec.material_id && s.entry_date) : [];
  return (
    <ol className="flex flex-col gap-1.5" data-testid="spec-history-list">
      {vs
        .map((v, i) => {
          const used = batches.filter((b) => versionAt(spec, b.entry_date!)?.id === v.id);
          return (
            <li key={v.id} className={`rounded-control border px-2 py-1.5 text-[0.6875rem] ${act?.id === v.id ? 'border-primary bg-primary-soft/50' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                v{i + 1} · berlaku {v.valid_from}
                {act?.id === v.id && <span className="rounded-full bg-primary px-1.5 text-[0.625rem] text-primary-fg">aktif</span>}
              </div>
              <div className="text-slate-700">{describeVersion(spec.calc, v)}</div>
              <div className="text-slate-500">
                dicatat {v.created_at.slice(0, 10)}
                {v.created_by && users.get(v.created_by) ? ` oleh ${users.get(v.created_by)}` : ''}
                {v.note ? ` · ${v.note}` : ''}
                {spec.material_id ? ` · ${used.length} batch stok` : ''}
              </div>
            </li>
          );
        })
        .reverse()}
    </ol>
  );
}

/**
 * GudanKu (Master Barang & Detail Barang): spesifikasi RaB.Ku yang ditautkan ke barang ini — baca saja, beserta riwayat
 * versi dan jumlah batch stok per versi.
 */
export function MaterialSpecInfo({ materialId, variant = 'row' }: { materialId: string; variant?: 'row' | 'section' }) {
  const specs = useMaterialSpecs().filter((s) => s.material_id === materialId && !s.is_archived);
  const [open, setOpen] = useState(false);
  if (!specs.length) return null;
  const body = specs.map((s) => {
    const v = activeVersion(s);
    return (
      <div key={s.spec_id} className="flex flex-col gap-1">
        <div className="text-slate-600">
          <b className="text-slate-800">Spek ukuran (RaB.Ku):</b> {describeVersion(s.calc, v)} · v{versionNo(s, v)} sejak {v?.valid_from}
          {s.versions.length > 1 && <span className="ml-1 rounded-full bg-amber-100 px-1.5 font-semibold text-amber-800">{s.versions.length} versi</span>}
        </div>
        {open && <SpecHistory spec={s} />}
      </div>
    );
  });
  const toggle = (
    <button type="button" className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline" onClick={() => setOpen((x) => !x)} data-testid="material-spec-history-toggle">
      <History className="h-3.5 w-3.5" /> {open ? 'Tutup riwayat ukuran' : 'Riwayat ukuran'}
    </button>
  );
  if (variant === 'section')
    return (
      <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 text-xs shadow-sm" data-testid="material-spec-section">
        <h3 className="text-sm font-bold text-slate-900">Spesifikasi Ukuran</h3>
        {body}
        {toggle}
      </section>
    );
  return (
    <div className="mt-1 flex flex-col gap-1 text-[0.6875rem]" data-testid="material-spec-info">
      {body}
      {toggle}
    </div>
  );
}
