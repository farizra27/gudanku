'use client';

/**
 * QA 11 Des 2026: sidebar RaB.Ku = rail ikon yang bisa disembunyikan. Halaman yang punya top bar
 * sendiri (Lembar Kerja RAB) memakai konteks ini untuk tombol sidebar di kiri top bar.
 */
import React, { createContext, useContext } from 'react';

export interface ShellCtx {
  /** Rail sidebar sedang tampil (desktop/tablet). Di HP = drawer. */
  railOpen: boolean;
  toggleRail: () => void;
}

const Ctx = createContext<ShellCtx>({ railOpen: false, toggleRail: () => undefined });

export function ShellProvider({ value, children }: { value: ShellCtx; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShell(): ShellCtx {
  return useContext(Ctx);
}
