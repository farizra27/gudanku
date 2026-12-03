'use client';

/**
 * Modal Opname Material di Proyek (dipakai di Master Material → Detail Stok dan di Detail Unit Material).
 * Wajib terkait task berjalan (aturan ON) atau Nama Task manual (aturan OFF), Dasar Hitung Luas + ruangan.
 */
import { isOwnerLike } from '@/lib/roles';
import React, { useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import {
  formatPcsBreakdown,
  formatShortDate,
  getBaseUnitLabel,
  getRunningTasksForMaterial,
  performProjectOpname,
} from '@/lib/inventoryEngine';
import type { AreaBasis, MaterialRecord, OpnameRoomEntry, ProjectRecord } from '@/types/database';
import { OpnameRoomPicker, type PickedRoom } from '@/components/RoomTools';
import {
  AREA_BASIS_OPTIONS,
  areaUnit,
  basisUsesRooms,
  describeRoomEntries,
  formatUsageRate,
  getMaterialUsageRates,
  roomAreaFor,
  roomDisplayName,
  setTaskAreaBasis,
} from '@/lib/roomEngine';
import { NumberInput } from '@/components/ui/number-input';
import { isOpnameTaskRuleOn, performProjectOpnameManualTask, setOpnameTaskRule } from '@/lib/notulen11Engine';
import {
  buildOpnameUsageSentence,
  findTaskMasterByName,
  getLastProjectMaterialChange,
  getProjectOpnameBlockReason,
  searchTaskMasters,
} from '@/lib/opnameUsage';

/** "12,5" / "12.5" → 12.5 (kosong / tidak valid → 0). */
function parseDec(v: string): number {
  const n = Number(String(v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatArea(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function ProjectOpnameModal({
  project,
  mat,
  current,
  onClose,
}: {
  project: ProjectRecord;
  mat: MaterialRecord;
  current: number;
  onClose: () => void;
}) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [projOpnameQty, setProjOpnameQty] = useState(current);
  const [projOpnameTask, setProjOpnameTask] = useState(() => {
    if (!snapshot) return '';
    const t = getRunningTasksForMaterial(snapshot, project.project_id, mat.material_id);
    return t.length === 1 ? t[0].checklist.checklist_id : '';
  });
  const [projOpnameNotes, setProjOpnameNotes] = useState('');
  const [projOpnameManualTask, setProjOpnameManualTask] = useState('');
  const [projAreaL, setProjAreaL] = useState('');
  const [projAreaW, setProjAreaW] = useState('');
  const [ruleBusy, setRuleBusy] = useState(false);
  const [projTaskFocus, setProjTaskFocus] = useState(false);
  const [projBasis, setProjBasis] = useState<AreaBasis | null>(null);
  const [projRooms, setProjRooms] = useState<PickedRoom[]>([]);
  const [opnameBusy, setOpnameBusy] = useState(false);

  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const tasks = getRunningTasksForMaterial(snapshot, project.project_id, mat.material_id);
  const diff = projOpnameQty - current;
  const ruleOn = isOpnameTaskRuleOn(snapshot);
  const useManual = !ruleOn && !projOpnameTask;
  const canSubmit = ruleOn ? tasks.length > 0 && Boolean(projOpnameTask) : Boolean(projOpnameTask) || projOpnameManualTask.trim().length >= 3;
  // Update 2 Des 2026: alasan tombol Simpan belum aktif selalu ditampilkan (sebelumnya abu-abu tanpa pesan)
  const qtyBlock = getProjectOpnameBlockReason(current, projOpnameQty);
  const taskBlock = canSubmit
    ? null
    : ruleOn
    ? tasks.length > 0
      ? 'Pilih task berjalan yang memakai material ini.'
      : null
    : 'Isi atau cari Nama Task yang sedang dikerjakan (minimal 3 huruf).';
  const blockReason = taskBlock || qtyBlock;
  const chosenRunning = tasks.find((t) => t.checklist.checklist_id === projOpnameTask);
  const chosenTaskName = chosenRunning ? chosenRunning.checklist.task_name : projOpnameManualTask.trim();
  const lastChange = getLastProjectMaterialChange(snapshot, project.project_id, mat.material_id);
  const masterMatch = !ruleOn ? findTaskMasterByName(snapshot, projOpnameManualTask) : undefined;
  // PR Master Ruangan: dasar hitung luas dari Master Task (bisa diganti untuk opname ini)
  const chosenTaskMaster = chosenRunning
    ? snapshot.task_masters.find((t) => t.task_master_id === chosenRunning.checklist.task_master_id)
    : masterMatch;
  const basis: AreaBasis = projBasis || chosenTaskMaster?.area_basis || 'MANUAL';
  const roomEntries: OpnameRoomEntry[] = basisUsesRooms(basis)
    ? projRooms
        .map((pr) => {
          const room = (snapshot.project_rooms || []).find((r) => r.project_room_id === pr.project_room_id);
          return room
            ? { project_room_id: room.project_room_id, room_name: roomDisplayName(snapshot, room), sides: pr.sides, area: roomAreaFor(room, basis, pr.sides) }
            : null;
        })
        .filter((x): x is OpnameRoomEntry => Boolean(x))
    : [];
  const extraArea = basis === 'LUAS_TANAH' ? 0 : basis === 'METER_LARI' ? parseDec(projAreaL) : parseDec(projAreaL) * parseDec(projAreaW);
  const areaM2 =
    basis === 'LUAS_TANAH'
      ? Number(project.land_area_m2 || 0)
      : roomEntries.reduce((sum, r) => sum + r.area, 0) + extraArea;
  const roomsText = describeRoomEntries(roomEntries);
  const usageSentence =
    diff < 0 && chosenTaskName ? buildOpnameUsageSentence(mat, -diff, chosenTaskName, areaM2, { basis, roomsText }) : '';
  const work = { basis, rooms: roomEntries, total: areaM2 };
  const usageRates = getMaterialUsageRates(snapshot, mat.material_id).filter(
    (r) => !chosenTaskMaster || r.task_master_id === chosenTaskMaster.task_master_id
  );
  const isOwner = isOwnerLike(activeUser?.role);
  const taskSuggestions =
    !ruleOn && projTaskFocus && !masterMatch ? searchTaskMasters(snapshot, projOpnameManualTask) : [];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => onClose()}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (opnameBusy) return;
          setOpnameBusy(true);
          try {
            if (useManual) {
              const res = await performProjectOpnameManualTask(snapshot, {
                project_id: project.project_id,
                material_id: mat.material_id,
                physical_qty: projOpnameQty,
                manual_task_name: projOpnameManualTask,
                notes: projOpnameNotes,
                area: basis === 'MANUAL' ? { length: parseDec(projAreaL), width: parseDec(projAreaW) } : null,
                usage_note: usageSentence,
                work,
              });
              // OWNER: task baru / task tanpa Dasar Hitung Luas ikut menyimpan dasar hitung yang dipakai
              if (isOwner && !masterMatch?.area_basis && basis !== 'MANUAL') {
                await setTaskAreaBasis(snapshot, res.taskMasterId, basis).catch(() => undefined);
              }
              onClose();
              notify(
                `Opname ${mat.material_name} di ${project.project_name} tersimpan · task "${projOpnameManualTask.trim()}" ${
                  res.createdTask ? 'disimpan ke Master Task (Input Manual)' : 'sudah ada di Master Task'
                }.`,
                'success'
              );
            } else {
              await performProjectOpname(snapshot, {
                project_id: project.project_id,
                material_id: mat.material_id,
                physical_qty: projOpnameQty,
                task_checklist_id: projOpnameTask,
                notes: projOpnameNotes,
                area: basis === 'MANUAL' ? { length: parseDec(projAreaL), width: parseDec(projAreaW) } : null,
                usage_note: usageSentence,
                work,
              });
              if (isOwner && chosenTaskMaster && !chosenTaskMaster.area_basis && basis !== 'MANUAL') {
                await setTaskAreaBasis(snapshot, chosenTaskMaster.task_master_id, basis).catch(() => undefined);
              }
              onClose();
              notify(`Opname ${mat.material_name} di ${project.project_name} tersimpan.`, 'success');
            }
            await reload();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Opname gagal disimpan.', 'error');
          } finally {
            setOpnameBusy(false);
          }
        }}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <h2 className="text-base font-bold text-slate-900">Opname Proyek: {mat.material_name}</h2>
        <p className="text-slate-500">
          {project.project_name}
        </p>
        {/* Update 2 Des 2026: card Jumlah Stok Material Terakhir */}
        <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
          <span className="block text-[0.625rem] font-bold uppercase tracking-wide text-slate-500">Jumlah Stok Material Terakhir</span>
          <span className="mt-0.5 block text-lg font-bold text-slate-900">{formatPcsBreakdown(mat, current)}</span>
          <span className="block text-[0.625rem] font-medium text-slate-500">
            {lastChange ? `Perubahan terakhir ${formatShortDate(lastChange.created_at)}` : 'Belum ada riwayat di proyek ini'}
          </span>
        </div>
        {/* Notulen 11: Toggle ON/OFF aturan "Opname hanya bila material punya task & task sedang berjalan" */}
        <div className="flex items-center justify-between gap-3 rounded-control border border-slate-200 bg-slate-50 p-2.5">
          <span className="min-w-0 text-[0.6875rem] font-semibold text-slate-700">
            Aturan: opname hanya bila material punya task yang sedang berjalan
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={ruleOn}
            aria-label="Aturan opname wajib task berjalan"
            disabled={!canEdit || ruleBusy}
            onClick={async () => {
              setRuleBusy(true);
              try {
                await setOpnameTaskRule(snapshot, !ruleOn);
                notify(`Aturan opname task berjalan ${ruleOn ? 'OFF — boleh isi Nama Task manual' : 'ON'}.`, 'info');
                await reload();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal mengubah aturan', 'error');
              } finally {
                setRuleBusy(false);
              }
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-0 transition disabled:opacity-50 ${
              ruleOn ? 'bg-primary' : 'bg-slate-300'
            }`}
          >
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${ruleOn ? 'translate-x-6' : 'translate-x-1'}`} />
            <span className="sr-only">{ruleOn ? 'ON' : 'OFF'}</span>
          </button>
        </div>
        {!ruleOn && (
          <div className="relative flex flex-col gap-1 font-bold text-slate-700">
            <label htmlFor="opname-task-input">Nama Task yang sedang dikerjakan (ketik atau cari Master Task)</label>
            <input
              id="opname-task-input"
              type="text"
              autoComplete="off"
              value={projOpnameManualTask}
              onFocus={() => setProjTaskFocus(true)}
              onBlur={() => setTimeout(() => setProjTaskFocus(false), 150)}
              onChange={(e) => {
                setProjOpnameManualTask(e.target.value);
                setProjTaskFocus(true);
                if (e.target.value) setProjOpnameTask('');
              }}
              placeholder={`Misal: Pasang ${mat.material_name}`}
              className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
            />
            {taskSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
                {taskSuggestions.map((t) => (
                  <li key={t.task_master_id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setProjOpnameManualTask(t.task_name);
                        setProjOpnameTask('');
                        setProjTaskFocus(false);
                      }}
                      className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="min-w-0 font-bold text-slate-900">{t.task_name}</span>
                      <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                        {t.is_manual_opname_input ? 'Input Manual' : 'Master Task'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <span className="text-[0.625rem] font-medium text-slate-500">
              {masterMatch
                ? `Terhubung ke Master Task "${masterMatch.task_name}"${masterMatch.is_manual_opname_input ? ' (Input Manual)' : ''}.`
                : projOpnameManualTask.trim().length >= 3
                ? 'Task baru: otomatis masuk Master Task (filter Input Manual) beserta waktu inputnya.'
                : 'Ketik untuk mencari task di Master Task. Bila tidak ada yang cocok, nama yang diketik disimpan sebagai task baru.'}
            </span>
          </div>
        )}
        {!ruleOn && tasks.length === 0 ? null : tasks.length === 0 ? (
          <div className="rounded-control border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            Belum ada task berjalan di {project.project_name} yang memakai {mat.material_name}. Opname material di
            proyek harus terkait task yang sedang berjalan (fase progres aktif). Tambahkan {mat.material_name} ke
            kebutuhan material di Master Task, lalu pastikan fase task tersebut sedang berjalan di proyek ini.
          </div>
        ) : (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 font-bold text-slate-700">Task berjalan yang memakai material ini</legend>
            {tasks.map(({ checklist, instance }) => (
              <label
                key={checklist.checklist_id}
                className={`flex min-h-[42px] cursor-pointer items-center gap-2 rounded-control border px-3 py-2 ${
                  projOpnameTask === checklist.checklist_id ? 'border-primary bg-primary/10' : 'border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="proj-opname-task"
                  checked={projOpnameTask === checklist.checklist_id}
                  onChange={() => {
                    setProjOpnameTask(checklist.checklist_id);
                    setProjOpnameManualTask('');
                  }}
                />
                <span className="min-w-0">
                  <span className="block font-bold text-slate-900">{checklist.task_name}</span>
                  <span className="block text-slate-500">
                    {instance.progress_name}
                    {checklist.is_done ? ' · sudah dicentang selesai' : ''}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {/* PR Master Ruangan: Dasar Hitung Luas + ruangan yang dikerjakan + area tambahan (P x L) */}
        <div className="flex flex-col gap-2 rounded-control border border-slate-200 p-2.5">
          <div className="flex flex-col gap-1">
            <span className="font-bold text-slate-700">Dasar Hitung Luas</span>
            <div className="flex flex-wrap gap-1">
              {AREA_BASIS_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  title={o.hint}
                  onClick={() => setProjBasis(o.value)}
                  className={`min-h-[34px] rounded-full border px-2.5 text-[0.6875rem] font-bold ${
                    basis === o.value ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <span className="text-[0.625rem] font-medium text-slate-500">
              {AREA_BASIS_OPTIONS.find((o) => o.value === basis)?.hint}
              {chosenTaskMaster?.area_basis
                ? projBasis && projBasis !== chosenTaskMaster.area_basis
                  ? ' · diganti khusus opname ini'
                  : ' · dari Master Task'
                : chosenTaskMaster && isOwner && basis !== 'MANUAL'
                ? ' · akan disimpan ke Master Task'
                : ''}
            </span>
          </div>
          {basisUsesRooms(basis) && (
            <OpnameRoomPicker project={project} basis={basis} value={projRooms} onChange={setProjRooms} canEdit={canEdit} />
          )}
          {basis === 'LUAS_TANAH' ? (
            <p className="rounded-control bg-slate-100 p-2 font-semibold text-slate-800">
              Luas tanah {project.project_name}:{' '}
              {project.land_area_m2 ? `${formatArea(Number(project.land_area_m2))} m²` : 'belum diisi di Detail Proyek'}
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="font-bold text-slate-700">
                {basis === 'MANUAL'
                  ? 'Luas area dikerjakan (opsional)'
                  : basis === 'METER_LARI'
                  ? 'Panjang tambahan di luar ruangan (opsional)'
                  : 'Area tambahan di luar ruangan (opsional)'}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Panjang (m)"
                  placeholder="P (m)"
                  value={projAreaL}
                  onChange={(e) => setProjAreaL(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="min-h-[44px] w-0 min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
                {basis !== 'METER_LARI' && (
                  <>
                    <span className="font-bold text-slate-500">×</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Lebar (m)"
                      placeholder="L (m)"
                      value={projAreaW}
                      onChange={(e) => setProjAreaW(e.target.value.replace(/[^0-9.,]/g, ''))}
                      className="min-h-[44px] w-0 min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-sm font-medium"
                    />
                  </>
                )}
                <span className="shrink-0 rounded-control bg-slate-100 px-2.5 py-2 text-sm font-bold text-slate-900">
                  = {formatArea(extraArea)} {areaUnit(basis)}
                </span>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 rounded-control bg-slate-900 px-3 py-2 text-white dark:bg-slate-700">
            <span className="font-semibold">Total {basis === 'METER_LARI' ? 'panjang' : 'luas'} dikerjakan</span>
            <strong className="text-sm">
              {formatArea(areaM2)} {areaUnit(basis)}
            </strong>
          </div>
          {usageRates.length > 0 && (
            <span className="text-[0.625rem] font-medium text-slate-500">
              Rata-rata pemakaian sebelumnya:{' '}
              {usageRates
                .slice(0, 2)
                .map((r) => `${formatUsageRate(snapshot, mat.material_id, r)} (${r.task_name}, ${r.count}x opname)`)
                .join(' · ')}
            </span>
          )}
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Stok Setelah Task Dilakukan ({getBaseUnitLabel(mat)})
          <NumberInput
            min={0}
            decimals={2}
            value={projOpnameQty}
            onChange={(e) => setProjOpnameQty(Number(e.target.value))}
            className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
          />
        </label>
        {usageSentence && (
          <p className="rounded-control border border-emerald-300 bg-emerald-50 p-2.5 font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
            {usageSentence}
          </p>
        )}
        <input
          type="text"
          value={projOpnameNotes}
          onChange={(e) => setProjOpnameNotes(e.target.value)}
          placeholder="Catatan opname..."
          className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
        />
        {blockReason && (
          <p role="status" className="rounded-control border border-amber-300 bg-amber-50 p-2.5 font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            {blockReason}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => onClose()} className="rounded-control border px-4 py-2 font-bold">
            Batal
          </button>
          <button
            type="submit"
            disabled={!canSubmit || Boolean(qtyBlock) || opnameBusy}
            className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg disabled:opacity-50"
          >
            Simpan Opname
          </button>
        </div>
      </form>
    </div>
  );
}
