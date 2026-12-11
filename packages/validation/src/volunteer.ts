import { z } from 'zod';
import {
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';

export const volunteerSkillInputSchema = z.object({
  skillId: z.string().uuid('skillId must be a valid UUID'),
  certificationRef: z.string().trim().max(120).optional(),
  yearsExperience: z.coerce.number().int().min(0).max(70).default(0),
});

export const volunteerOnboardingSchema = z.object({
  city: z.string().trim().min(2).max(120),
  region: z.string().trim().min(2).max(120),
  baseLatitude: z.number().min(-90).max(90),
  baseLongitude: z.number().min(-180).max(180),
  maxRadiusKm: z.coerce.number().int().min(1).max(200).default(15),
  bio: z.string().trim().max(500).optional(),
  availableResources: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
  skills: z.array(volunteerSkillInputSchema).min(1, 'Select at least one skill').max(15),
  locationSharingConsent: z.boolean().default(false),
});

export const updateVolunteerAvailabilitySchema = z.object({
  availability: z.nativeEnum(VolunteerAvailability),
  locationSharingConsent: z.boolean().optional(),
});

export const recordVolunteerLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000).optional(),
  heading: z.number().min(0).max(360).optional(),
  speedMps: z.number().min(0).max(150).optional(),
});

export const reviewVolunteerVerificationSchema = z.object({
  status: z.enum([
    VolunteerVerificationStatus.VERIFIED,
    VolunteerVerificationStatus.REJECTED,
    VolunteerVerificationStatus.SUSPENDED,
  ]),
  reviewNotes: z.string().trim().max(500).optional(),
});

export const createAssignmentSchema = z.object({
  incidentId: z.string().uuid('incidentId must be a valid UUID'),
  volunteerProfileId: z.string().uuid('volunteerProfileId must be a valid UUID'),
  coordinatorConfirmed: z.boolean().default(false),
});

export const respondAssignmentSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
  reason: z.string().trim().max(400).optional(),
});

export const updateAssignmentProgressSchema = z.object({
  status: z.enum(['EN_ROUTE', 'ON_SCENE', 'COMPLETED', 'FAILED']),
  note: z.string().trim().max(500).optional(),
  safetyConcernNote: z.string().trim().max(500).optional(),
});

export type VolunteerOnboardingInput = z.infer<typeof volunteerOnboardingSchema>;
export type UpdateVolunteerAvailabilityInput = z.infer<typeof updateVolunteerAvailabilitySchema>;
export type RecordVolunteerLocationInput = z.infer<typeof recordVolunteerLocationSchema>;
export type ReviewVolunteerVerificationInput = z.infer<typeof reviewVolunteerVerificationSchema>;
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type RespondAssignmentInput = z.infer<typeof respondAssignmentSchema>;
export type UpdateAssignmentProgressInput = z.infer<typeof updateAssignmentProgressSchema>;
