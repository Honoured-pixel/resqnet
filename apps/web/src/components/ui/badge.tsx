import * as React from 'react';
import { cn } from '@resqnet/ui';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'red' | 'green' | 'yellow' | 'orange' | 'blue' | 'slate';
}

const TONE_CLASSES: Record<NonNullable<BadgeProps['tone']>, string> = {
  red: 'bg-red-100 text-red-800 border-red-200',
  green: 'bg-green-100 text-green-800 border-green-200',
  yellow: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  orange: 'bg-orange-100 text-orange-800 border-orange-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function Badge({ className, tone = 'slate', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
