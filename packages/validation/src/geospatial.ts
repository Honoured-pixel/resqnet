import { z } from 'zod';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
} from '@resqnet/shared-types';

export const mapIncidentsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(500).optional(),
  minLat: z.coerce.number().min(-90).max(90).optional(),
  minLng: z.coerce.number().min(-180).max(180).optional(),
  maxLat: z.coerce.number().min(-90).max(90).optional(),
  maxLng: z.coerce.number().min(-180).max(180).optional(),
  category: z.nativeEnum(IncidentCategory).optional(),
  priority: z.nativeEnum(IncidentPriority).optional(),
  status: z.nativeEnum(IncidentStatus).optional(),
  includeResolved: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
  cluster: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v !== false && v !== 'false'),
});

export const heatmapQuerySchema = z.object({
  minLat: z.coerce.number().min(-90).max(90).optional(),
  minLng: z.coerce.number().min(-180).max(180).optional(),
  maxLat: z.coerce.number().min(-90).max(90).optional(),
  maxLng: z.coerce.number().min(-180).max(180).optional(),
  category: z.nativeEnum(IncidentCategory).optional(),
  status: z.nativeEnum(IncidentStatus).optional(),
  cellSizeDegrees: z.coerce.number().min(0.002).max(1).default(0.02),
});

export const createDisasterZoneSchema = z.object({
  name: z.string().trim().min(3).max(160),
  hazardType: z.nativeEnum(HazardType),
  severity: z.nativeEnum(IncidentPriority).default(IncidentPriority.HIGH),
  description: z.string().trim().max(500).optional(),
  centerLatitude: z.number().min(-90).max(90),
  centerLongitude: z.number().min(-180).max(180),
  radiusMeters: z.number().min(100).max(200000).optional(),
  polygonCoordinates: z
    .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
    .min(4)
    .max(200)
    .optional(),
});

export const routePreviewQuerySchema = z.object({
  fromLat: z.coerce.number().min(-90).max(90),
  fromLng: z.coerce.number().min(-180).max(180),
  toLat: z.coerce.number().min(-90).max(90),
  toLng: z.coerce.number().min(-180).max(180),
});

export type MapIncidentsQueryInput = z.infer<typeof mapIncidentsQuerySchema>;
export type HeatmapQueryInput = z.infer<typeof heatmapQuerySchema>;
export type CreateDisasterZoneInput = z.infer<typeof createDisasterZoneSchema>;
export type RoutePreviewQueryInput = z.infer<typeof routePreviewQuerySchema>;
