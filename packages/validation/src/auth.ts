import { z } from 'zod';
import { RoleCode } from '@resqnet/shared-types';

const phoneRegex = /^\+?[0-9\s\-()]{7,20}$/;

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please provide a valid phone number')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  password: passwordSchema,
  accountType: z.enum(['CITIZEN', 'VOLUNTEER']).default('CITIZEN'),
  preferredLanguage: z.string().trim().min(2).max(10).default('en'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please provide a valid phone number')
    .nullable()
    .optional(),
  preferredLanguage: z.string().trim().min(2).max(10).optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactPhone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Invalid emergency contact phone')
    .nullable()
    .optional(),
  accessibilityNotes: z.string().trim().max(500).nullable().optional(),
  defaultRegion: z.string().trim().max(120).nullable().optional(),
});

export const updateUserRolesSchema = z.object({
  roles: z
    .array(z.nativeEnum(RoleCode))
    .min(1, 'A user must have at least one assigned role'),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

export type RegisterFormInput = z.input<typeof registerSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateUserRolesInput = z.infer<typeof updateUserRolesSchema>;
export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;
