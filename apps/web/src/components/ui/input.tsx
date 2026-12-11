import * as React from 'react';
import { cn } from '@resqnet/ui';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-slate-400 focus:border-emergency focus:outline-none focus:ring-2 focus:ring-emergency/20 disabled:cursor-not-allowed disabled:bg-surface-secondary',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('text-sm font-medium text-ink-primary', className)}
    {...props}
  />
));
Label.displayName = 'Label';
