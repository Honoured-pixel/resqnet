import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@resqnet/ui';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emergency focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-emergency text-white hover:bg-emergency-dark shadow-sm',
        secondary: 'bg-emergency-soft text-emergency-dark hover:bg-red-100',
        outline:
          'border border-slate-200 bg-white text-ink-primary hover:bg-surface-secondary',
        ghost: 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary',
        danger: 'bg-priority-critical text-white hover:bg-emergency-dark',
      },
      size: {
        sm: 'h-9 px-3 text-xs',
        md: 'h-11 px-4',
        lg: 'h-12 px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
