'use client';

/**
 * RaB.Ku (/rab) — Guard OWNER, ADMIN & STAFF_RAB untuk seluruh rute di bawah /rab.
 * Lapis 1: guard ini (ADMIN_GUDANG & MANDOR tidak bisa membuka halaman apa pun di /rab).
 * Lapis 2: RLS Supabase (migration_rab_notulen1.sql) — record 'rab_%' di sync_records dan tabel rab_*
 *          hanya bisa dibaca/ditulis OWNER & ADMIN, jadi data RAB tidak pernah terkirim ke HP Staff Gudang/Mandor.
 * Catatan: sesi login aplikasi tersimpan di browser (Supabase JS, bukan cookie), sehingga Next.js
 * Middleware di server tidak bisa mengetahui role; pemeriksaan role dilakukan di sini + RLS.
 */
import React from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { canUseRabApp, roleLabel } from '@/lib/roles';
import { RabDataProvider } from '@/context/RabDataContext';

export default function RabLayout({ children }: { children: React.ReactNode }) {
  const { activeUser } = useAppData();
  if (!activeUser || !activeUser.is_active || !canUseRabApp(activeUser)) {
    return (
      <div className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-card border border-red-200 bg-white p-6 text-center shadow-sm">
        <div className="grid h-12 w-12 place-items-center rounded-full bg-red-50 text-red-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Akses Ditolak</h1>
        <p className="text-sm text-slate-600">
          Aplikasi <b>RaB.Ku</b> (Rencana Anggaran Biaya) khusus untuk role <b>Owner</b>, <b>Admin</b>, dan <b>Staff RaB.Ku</b>.
          {activeUser ? ` Akun Anda saat ini: ${roleLabel(activeUser.role)}.` : ''}
        </p>
        <Link href="/" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-control border-[1.5px] border-slate-200 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 md:w-auto">
          Kembali ke GudanKu
        </Link>
      </div>
    );
  }
  return <RabDataProvider>{children}</RabDataProvider>;
}
