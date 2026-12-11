import { ShieldAlert } from 'lucide-react';
import { cn } from '@resqnet/ui';

export function ResqnetLogo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emergency text-white shadow-sm">
        <ShieldAlert className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="leading-tight">
        <span className="block text-lg font-bold tracking-tight text-ink-primary">
          Res<span className="text-emergency">Q</span>Net
        </span>
        <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
          Emergency Response
        </span>
      </div>
    </div>
  );
}
