import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus } from 'lucide-react';
import {
  PaginationMeta,
  ResourceAvailability,
  ResourceCatalogDto,
  ResourceInventoryDto,
  ResourceType,
} from '@resqnet/shared-types';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export function ResourcesPanel() {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [resourceId, setResourceId] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [quantity, setQuantity] = useState<number>(50);
  const [locationName, setLocationName] = useState('');
  const [latitude, setLatitude] = useState<number>(19.076);
  const [longitude, setLongitude] = useState<number>(72.8777);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['resources', 'catalog'],
    queryFn: () => apiRequest<ResourceCatalogDto[]>('/resources/catalog'),
  });

  const inventoryQuery = useQuery({
    queryKey: ['resources', 'inventory', typeFilter],
    queryFn: () => {
      const qs = typeFilter ? `?resourceType=${typeFilter}&limit=50` : '?limit=50';
      return apiRequest<{ items: ResourceInventoryDto[]; pagination: PaginationMeta }>(
        `/resources/inventory${qs}`,
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<ResourceInventoryDto>('/resources/inventory', {
        method: 'POST',
        body: JSON.stringify({
          resourceId,
          organizationName,
          quantity: Number(quantity),
          availability:
            quantity === 0
              ? ResourceAvailability.DEPLETED
              : ResourceAvailability.AVAILABLE,
          locationName,
          latitude: Number(latitude),
          longitude: Number(longitude),
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setOrganizationName('');
      setLocationName('');
      void queryClient.invalidateQueries({ queryKey: ['resources'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save resource stock.',
      );
    },
  });

  const adjustMutation = useMutation({
    mutationFn: ({
      id,
      nextQty,
      availability,
    }: {
      id: string;
      nextQty: number;
      availability: ResourceAvailability;
    }) =>
      apiRequest<ResourceInventoryDto>(`/resources/inventory/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: Math.max(0, nextQty), availability }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['resources'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const catalog = catalogQuery.data ?? [];
  const inventory = inventoryQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      {errorMsg && <Alert variant="emergency">{errorMsg}</Alert>}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-4 w-4 text-emergency" />
              Register Relief Resource Stock
            </CardTitle>
            <CardDescription>
              Track food, water, medical kits, vehicles, shelters, and blankets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="res-cat">Resource Item</Label>
              <select
                id="res-cat"
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select resource catalog item...</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="res-org">Organization / Owner</Label>
                <Input
                  id="res-org"
                  placeholder="Community Relief Hub"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="res-qty">Quantity</Label>
                <Input
                  id="res-qty"
                  type="number"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="res-loc">Depot / Location Name</Label>
              <Input
                id="res-loc"
                placeholder="Ward 4 Municipal Shelter"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="res-lat">Latitude</Label>
                <Input
                  id="res-lat"
                  type="number"
                  step="0.0001"
                  value={latitude}
                  onChange={(e) => setLatitude(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="res-lng">Longitude</Label>
                <Input
                  id="res-lng"
                  type="number"
                  step="0.0001"
                  value={longitude}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                />
              </div>
            </div>

            <Button
              type="button"
              className="w-full"
              disabled={
                !resourceId ||
                organizationName.trim().length < 2 ||
                locationName.trim().length < 2 ||
                createMutation.isPending
              }
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? 'Saving Stock...' : 'Add Resource Inventory'}
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Package className="h-4 w-4 text-emergency" />
                  Active Relief Inventory ({inventory.length})
                </CardTitle>
                <CardDescription>
                  Live database stock with geospatial coordinates for incident matching.
                </CardDescription>
              </div>
              <select
                aria-label="Filter resources by type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium"
              >
                <option value="">All Resource Types</option>
                {Object.values(ResourceType).map((rt) => (
                  <option key={rt} value={rt}>
                    {rt.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {inventoryQuery.isLoading ? (
              <p className="text-sm text-ink-secondary">Loading inventory...</p>
            ) : inventory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-ink-secondary">
                No relief resource inventory records registered yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {inventory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink-primary">
                          {item.resourceName}
                        </span>
                        <Badge
                          tone={
                            item.availability === ResourceAvailability.AVAILABLE
                              ? 'green'
                              : item.availability === ResourceAvailability.LOW_STOCK
                                ? 'yellow'
                                : 'red'
                          }
                        >
                          {item.availability}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-ink-secondary">
                        {item.organizationName ?? 'Unassigned Org'} &bull; {item.locationName}
                      </p>
                      <p className="text-ink-secondary">
                        Qty: <strong>{item.quantity}</strong> {item.unit} &bull; Updated{' '}
                        {new Date(item.updatedAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={adjustMutation.isPending || item.quantity <= 0}
                        onClick={() => {
                          const nextQty = Math.max(0, item.quantity - 10);
                          adjustMutation.mutate({
                            id: item.id,
                            nextQty,
                            availability:
                              nextQty === 0
                                ? ResourceAvailability.DEPLETED
                                : nextQty <= 15
                                  ? ResourceAvailability.LOW_STOCK
                                  : ResourceAvailability.AVAILABLE,
                          });
                        }}
                      >
                        -10
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={adjustMutation.isPending}
                        onClick={() =>
                          adjustMutation.mutate({
                            id: item.id,
                            nextQty: item.quantity + 25,
                            availability: ResourceAvailability.AVAILABLE,
                          })
                        }
                      >
                        +25
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
