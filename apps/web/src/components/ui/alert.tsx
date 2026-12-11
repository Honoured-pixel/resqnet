import * as React from 'react';
import { cn } from '@resqnet/ui';

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'emergency' | 'info' | 'success' | 'warning';
}

const ALERT_STYLES: Record<NonNullable<AlertProps['variant']>, string> = {
  emergency: 'border-red-200 bg-emergency-soft text-red-900',
  info: 'border-slate-200 bg-surface-secondary text-ink-primary',
  success: 'border-green-200 bg-green-50 text-green-900',
  warning: 'border-yellow-200 bg-yellow-50 text-yellow-900',
};

export function Alert({ className, variant = 'info', ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        'rounded-2xl border p-4 text-sm leading-relaxed',
        ALERT_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}
