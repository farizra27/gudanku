// Update 3 Des 2026 14:23: role ADMIN (akses semua data + semua menu Settings) & label "Staff Gudang".
// Kode internal ADMIN_GUDANG tetap (data lama aman); yang berubah hanya tulisan yang tampil.
// Update 11 Des 2026: role STAFF_RAB ("Staff RaB.Ku") — hanya aplikasi RaB.Ku + Pengaturan Akun/Aplikasi.
import type { UserRole } from '@/types/database';

export const ALL_ROLES: UserRole[] = ['ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR', 'STAFF_RAB'];

export const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: 'Admin',
  OWNER: 'Owner',
  ADMIN_GUDANG: 'Staff Gudang',
  MANDOR: 'Mandor',
  STAFF_RAB: 'Staff RaB.Ku',
};

export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_LABEL[role as UserRole]) || role || '-';
}

/** OWNER atau ADMIN: semua fitur "khusus Owner" di luar Settings. */
export function isOwnerLike(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

/** RaB.Ku (/rab): OWNER, ADMIN, dan STAFF_RAB, akun harus aktif. Sama dengan RLS gk_rab_is_owner(). */
export function canUseRabApp(user: { role?: string | null; is_active?: boolean | null } | null | undefined): boolean {
  return (
    !!user &&
    user.is_active !== false &&
    (user.role === 'OWNER' || user.role === 'ADMIN' || user.role === 'STAFF_RAB')
  );
}

/**
 * Role yang HANYA boleh memakai RaB.Ku (tidak bisa masuk GudanKu).
 * Sama dengan RLS gk_is_rab_only() di supabase/migration_role_staff_rab.sql.
 */
export function isRabOnlyRole(role: string | null | undefined): boolean {
  return role === 'STAFF_RAB';
}

/** Halaman awal role khusus RaB.Ku (setelah login / saat membuka rute GudanKu). */
export const RAB_HOME = '/rab';

/** Rute yang boleh dibuka role khusus RaB.Ku: semua /rab dan Settings (Akun & Aplikasi saja). */
export function isPathAllowedForRabOnly(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === '/rab' || pathname.startsWith('/rab/') || pathname === '/settings' || pathname.startsWith('/settings/');
}

/** Khusus ADMIN: Daftar Pengguna, Master Data, Arsip SKU, Data Dummy QA (Settings). */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'ADMIN';
}

/** KasKu (/kasku): ADMIN aktif mendapat jalan ke semua layarnya (buku dan halaman pendamping). */
export function canUseAllKasku(user: { role?: string | null; is_active?: boolean | null } | null | undefined): boolean {
  return !!user && user.is_active !== false && user.role === 'ADMIN';
}
