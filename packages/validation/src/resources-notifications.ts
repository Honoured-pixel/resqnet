import { z } from 'zod';
import {
  NotificationChannel,
  ResourceAvailability,
  ResourceType,
  RoleCode,
} from '@resqnet/shared-types';

export const createResourceInventorySchema = z.object({
  resourceId: z.string().uuid('resourceId must be a valid UUID'),
  disasterZoneId: z.string().uuid().optional().nullable(),
  organizationName: z.string().trim().min(2).max(160),
  quantity: z.coerce.number().int().min(0).max(1000000),
  availability: z.nativeEnum(ResourceAvailability).default(ResourceAvailability.AVAILABLE),
  locationName: z.string().trim().min(2).max(200),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const updateResourceInventorySchema = z.object({
  quantity: z.coerce.number().int().min(0).max(1000000).optional(),
  availability: z.nativeEnum(ResourceAvailability).optional(),
  organizationName: z.string().trim().min(2).max(160).optional(),
  locationName: z.string().trim().min(2).max(200).optional(),
  disasterZoneId: z.string().uuid().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const listResourcesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  resourceType: z.nativeEnum(ResourceType).optional(),
  availability: z.nativeEnum(ResourceAvailability).optional(),
  search: z.string().trim().max(100).optional(),
});

export const nearbyResourcesQuerySchema = z.object({
  incidentId: z.string().uuid().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).default(25),
  resourceType: z.nativeEnum(ResourceType).optional(),
});

export const registerDeviceTokenSchema = z.object({
  platform: z.enum(['WEB', 'IOS', 'ANDROID']),
  provider: z.enum(['FCM', 'EXPO']),
  token: z.string().trim().min(10).max(512),
});

export const broadcastNotificationSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(1500),
  targetRoles: z.array(z.nativeEnum(RoleCode)).min(1).optional(),
  targetUserIds: z.array(z.string().uuid()).min(1).optional(),
  channels: z
    .array(z.nativeEnum(NotificationChannel))
    .min(1)
    .default([NotificationChannel.IN_APP]),
});

export type CreateResourceInventoryInput = z.infer<typeof createResourceInventorySchema>;
export type UpdateResourceInventoryInput = z.infer<typeof updateResourceInventorySchema>;
export type ListResourcesQueryInput = z.infer<typeof listResourcesQuerySchema>;
export type NearbyResourcesQueryInput = z.infer<typeof nearbyResourcesQuerySchema>;
export type RegisterDeviceTokenInput = z.infer<typeof registerDeviceTokenSchema>;
export type BroadcastNotificationInput = z.infer<typeof broadcastNotificationSchema>;
