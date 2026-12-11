import { Badge } from '@/components/ui/badge';
import { EmergencyMapView } from '@/components/map/EmergencyMapView';

export function LiveEmergencyMapPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="red" className="mb-1">
            Live Geographical Intelligence
          </Badge>
          <h1 className="text-2xl font-bold text-ink-primary">
            Live Emergency Operations Map
          </h1>
          <p className="text-sm text-ink-secondary">
            Real-time emergency incidents, density concentrations, and affected disaster zones.
          </p>
        </div>
      </div>

      <EmergencyMapView />
    </div>
  );
}
