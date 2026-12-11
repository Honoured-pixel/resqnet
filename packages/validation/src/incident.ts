import { z } from 'zod';
import {
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  LocationSource,
} from '@resqnet/shared-types';

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90, 'Latitude must be >= -90').max(90, 'Latitude must be <= 90'),
  longitude: z.number().min(-180, 'Longitude must be >= -180').max(180, 'Longitude must be <= 180'),
  accuracyMeters: z.number().min(0).max(50000).optional(),
});

export const createSosIncidentSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  category: z.nativeEnum(IncidentCategory),
  hazardType: z.nativeEnum(HazardType).default(HazardType.OTHER),
  title: z.string().trim().min(4).max(160).optional(),
  description: z
    .string()
    .trim()
    .min(10, 'Describe the emergency briefly (min 10 characters)')
    .max(2000),
  location: coordinatesSchema.extend({
    source: z.nativeEnum(LocationSource),
    addressText: z.string().trim().max(300).optional(),
    landmark: z.string().trim().max(200).optional(),
  }),
  affectedPeopleCount: z.coerce.number().int().min(1).max(10000).default(1),
  immediateDanger: z.boolean().default(false),
  medicalUrgency: z
    .enum(['NONE', 'MODERATE', 'SEVERE', 'LIFE_THREATENING'])
    .default('NONE'),
  environmentalHazards: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  vulnerabilityContext: z.string().trim().max(400).optional(),
  requiredAssistance: z
    .array(z.string().trim().min(1).max(100))
    .min(1, 'Select or enter at least one required assistance item')
    .max(10),
  contactPreference: z.nativeEnum(ContactPreference).default(ContactPreference.ANY),
});

export const updateSosIncidentSchema = z.object({
  title: z.string().trim().min(4).max(160).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  affectedPeopleCount: z.coerce.number().int().min(1).max(10000).optional(),
  immediateDanger: z.boolean().optional(),
  medicalUrgency: z.enum(['NONE', 'MODERATE', 'SEVERE', 'LIFE_THREATENING']).optional(),
  environmentalHazards: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  vulnerabilityContext: z.string().trim().max(400).nullable().optional(),
  requiredAssistance: z.array(z.string().trim().min(1).max(100)).min(1).max(10).optional(),
  contactPreference: z.nativeEnum(ContactPreference).optional(),
  note: z.string().trim().max(500).optional(),
});

export const cancelIncidentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a brief reason').max(400),
});

export const verifyIncidentSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const overrideIncidentPrioritySchema = z.object({
  priority: z.nativeEnum(IncidentPriority),
  reason: z.string().trim().min(5, 'Provide a clear audit reason (min 5 chars)').max(400),
});

export const transitionIncidentStatusSchema = z.object({
  status: z.nativeEnum(IncidentStatus),
  note: z.string().trim().max(500).optional(),
  evidenceKeys: z.array(z.string().trim().min(1)).max(5).optional(),
});

export const listIncidentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(IncidentStatus).optional(),
  priority: z.nativeEnum(IncidentPriority).optional(),
  category: z.nativeEnum(IncidentCategory).optional(),
  search: z.string().trim().max(100).optional(),
});

export type CreateSosIncidentFormInput = z.input<typeof createSosIncidentSchema>;
export type CreateSosIncidentInput = z.infer<typeof createSosIncidentSchema>;
export type UpdateSosIncidentInput = z.infer<typeof updateSosIncidentSchema>;
export type CancelIncidentInput = z.infer<typeof cancelIncidentSchema>;
export type VerifyIncidentInput = z.infer<typeof verifyIncidentSchema>;
export type OverrideIncidentPriorityInput = z.infer<typeof overrideIncidentPrioritySchema>;
export type TransitionIncidentStatusInput = z.infer<typeof transitionIncidentStatusSchema>;
export type ListIncidentsQueryInput = z.infer<typeof listIncidentsQuerySchema>;
