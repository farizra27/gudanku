import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

// Satu takaran untuk semua badge (mengikuti badge status Barang di Gudang):
// latar tingkat 50, tulisan tingkat 700, ketebalan 500, ukuran 12px.
export const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium [&_svg]:h-3.5 [&_svg]:w-3.5',
  {
    variants: {
      tone: {
        ok: 'bg-emerald-50 text-emerald-700', // stok aman, selesai, disetujui
        warn: 'bg-amber-50 text-amber-700', // menipis, menunggu
        bad: 'bg-red-50 text-red-700', // habis, rusak, ditolak
        info: 'bg-blue-50 text-blue-700', // dalam perjalanan, baru tiba, aset
        neutral: 'bg-slate-100 text-slate-700', // arsip, dummy, lain-lain
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
