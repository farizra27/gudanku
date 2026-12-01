import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        /** Aksi utama di layar (satu per layar). */
        primary: 'bg-primary text-primary-fg shadow-sm hover:bg-primary-hover',
        /** Aksi pendamping. */
        secondary: 'border-[1.5px] border-slate-200 bg-transparent text-slate-800 hover:bg-slate-50',
        /** Aksi ringan tanpa bingkai. */
        ghost: 'text-slate-700 hover:bg-slate-100',
        /** Hapus / tindakan berbahaya. */
        danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
        /** Tombol gelap (warna kerangka). */
        brand: 'bg-brand text-brand-fg hover:bg-brand/90',
      },
      size: {
        sm: 'min-h-[36px] rounded-control px-3 text-xs',
        md: 'min-h-touch rounded-control px-4 text-sm',
        lg: 'min-h-touch-lg rounded-card px-5 text-base [&_svg]:h-5 [&_svg]:w-5',
        icon: 'h-11 w-11 rounded-control',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, block, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size, block }), className)} {...props} />
  ),
);
Button.displayName = 'Button';
