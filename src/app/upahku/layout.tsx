'use client';

/**
 * UpahKu (/upahku) — penjaga OWNER & ADMIN untuk seluruh rute di bawahnya.
 * Lapis 1: penjaga ini. Lapis 2: RLS upahku_boleh() (migration_upahku1.sql), jadi role lain tidak bisa membaca lewat API.
 */
import './upahku.css';
import React from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { PengirimAbsen } from '@/components/upahku/PengirimAbsen';
import { useAppData } from '@/context/AppDataContext';
import { canUseUpahku, roleLabel } from '@/lib/roles';

export default function UpahkuLayout({ children }: { children: React.ReactNode }) {
  const { activeUser } = useAppData();
  if (canUseUpahku(activeUser))
    return (
      <>
        <PengirimAbsen />
        {children}
      </>
    );
  return (
    <div className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-card border border-red-200 bg-white p-6 text-center shadow-sm">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-red-50 text-red-700">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-bold text-slate-900">Akses Ditolak</h1>
      <p className="text-sm text-slate-600">
        Aplikasi <b>UpahKu</b> khusus untuk role <b>Owner</b> dan <b>Admin</b>.
        {activeUser ? ` Akun Anda saat ini: ${roleLabel(activeUser.role)}.` : ''}
      </p>
      <Link href="/" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-control border-[1.5px] border-slate-200 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 md:w-auto">
        Kembali ke GudanKu
      </Link>
    </div>
  );
}
