export enum RoleCode {
  CITIZEN = 'CITIZEN',
  VOLUNTEER = 'VOLUNTEER',
  COORDINATOR = 'COORDINATOR',
  ADMINISTRATOR = 'ADMINISTRATOR',
}

export const PERMISSIONS = {
  INCIDENT_CREATE: 'incident:create',
  INCIDENT_READ_OWN: 'incident:read_own',
  INCIDENT_READ_ALL: 'incident:read_all',
  INCIDENT_VERIFY: 'incident:verify',
  INCIDENT_OVERRIDE_PRIORITY: 'incident:override_priority',
  INCIDENT_ASSIGN: 'incident:assign',
  INCIDENT_RESOLVE: 'incident:resolve',
  VOLUNTEER_ONBOARD: 'volunteer:onboard',
  VOLUNTEER_VERIFY: 'volunteer:verify',
  VOLUNTEER_READ_ALL: 'volunteer:read_all',
  ASSIGNMENT_RESPOND: 'assignment:respond',
  ASSIGNMENT_UPDATE: 'assignment:update',
  RESOURCE_READ: 'resource:read',
  RESOURCE_MANAGE: 'resource:manage',
  ZONE_MANAGE: 'zone:manage',
  ANALYTICS_READ: 'analytics:read',
  USER_MANAGE: 'user:manage',
  AUDIT_READ: 'audit:read',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export enum IncidentCategory {
  MEDICAL = 'MEDICAL',
  FOOD_AND_WATER = 'FOOD_AND_WATER',
  RESCUE = 'RESCUE',
  SHELTER = 'SHELTER',
}

export enum HazardType {
  FLOOD = 'FLOOD',
  EARTHQUAKE = 'EARTHQUAKE',
  CYCLONE = 'CYCLONE',
  HEATWAVE = 'HEATWAVE',
  LANDSLIDE = 'LANDSLIDE',
  FIRE = 'FIRE',
  MEDICAL_EMERGENCY = 'MEDICAL_EMERGENCY',
  OTHER = 'OTHER',
}

export enum IncidentPriority {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
  RESOLVED = 'RESOLVED',
  UNVERIFIED = 'UNVERIFIED',
}

export enum IncidentStatus {
  OPEN = 'OPEN',
  VERIFIED = 'VERIFIED',
  ASSIGNED = 'ASSIGNED',
  EN_ROUTE = 'EN_ROUTE',
  ASSISTANCE_PROVIDED = 'ASSISTANCE_PROVIDED',
  RESOLVED = 'RESOLVED',
  CANCELLED = 'CANCELLED',
  DUPLICATE = 'DUPLICATE',
  REJECTED = 'REJECTED',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
}

export enum VolunteerVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum VolunteerAvailability {
  AVAILABLE = 'AVAILABLE',
  BUSY = 'BUSY',
  OFFLINE = 'OFFLINE',
  UNAVAILABLE = 'UNAVAILABLE',
}

export enum AssignmentStatus {
  PROPOSED = 'PROPOSED',
  PENDING_ACCEPTANCE = 'PENDING_ACCEPTANCE',
  ACCEPTED = 'ACCEPTED',
  DECLINED = 'DECLINED',
  EN_ROUTE = 'EN_ROUTE',
  ON_SCENE = 'ON_SCENE',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum ResourceType {
  FOOD = 'FOOD',
  DRINKING_WATER = 'DRINKING_WATER',
  MEDICAL_SUPPLIES = 'MEDICAL_SUPPLIES',
  VEHICLES = 'VEHICLES',
  TEMPORARY_SHELTER = 'TEMPORARY_SHELTER',
  BLANKETS = 'BLANKETS',
  OTHER_RELIEF = 'OTHER_RELIEF',
}

export enum ResourceAvailability {
  AVAILABLE = 'AVAILABLE',
  LOW_STOCK = 'LOW_STOCK',
  RESERVED = 'RESERVED',
  DEPLETED = 'DEPLETED',
  UNAVAILABLE = 'UNAVAILABLE',
}

export enum LocationSource {
  GPS = 'GPS',
  MANUAL_PIN = 'MANUAL_PIN',
  NETWORK = 'NETWORK',
  OFFLINE_DRAFT = 'OFFLINE_DRAFT',
}

export enum ContactPreference {
  PHONE = 'PHONE',
  IN_APP = 'IN_APP',
  SMS_FALLBACK = 'SMS_FALLBACK',
  ANY = 'ANY',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  PUSH_FCM = 'PUSH_FCM',
  PUSH_EXPO = 'PUSH_EXPO',
  EMAIL = 'EMAIL',
  SOCKET = 'SOCKET',
}

export enum NotificationStatus {
  PENDING = 'PENDING',
  QUEUED = 'QUEUED',
  SENT = 'SENT',
  FAILED = 'FAILED',
  READ = 'READ',
}

export const INCIDENT_ALLOWED_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  [IncidentStatus.OPEN]: [
    IncidentStatus.VERIFIED,
    IncidentStatus.NEEDS_REVIEW,
    IncidentStatus.DUPLICATE,
    IncidentStatus.REJECTED,
    IncidentStatus.CANCELLED,
  ],
  [IncidentStatus.NEEDS_REVIEW]: [
    IncidentStatus.VERIFIED,
    IncidentStatus.DUPLICATE,
    IncidentStatus.REJECTED,
    IncidentStatus.CANCELLED,
  ],
  [IncidentStatus.VERIFIED]: [
    IncidentStatus.ASSIGNED,
    IncidentStatus.NEEDS_REVIEW,
    IncidentStatus.DUPLICATE,
    IncidentStatus.CANCELLED,
  ],
  [IncidentStatus.ASSIGNED]: [
    IncidentStatus.EN_ROUTE,
    IncidentStatus.VERIFIED,
    IncidentStatus.NEEDS_REVIEW,
    IncidentStatus.CANCELLED,
  ],
  [IncidentStatus.EN_ROUTE]: [
    IncidentStatus.ASSISTANCE_PROVIDED,
    IncidentStatus.ASSIGNED,
    IncidentStatus.NEEDS_REVIEW,
    IncidentStatus.CANCELLED,
  ],
  [IncidentStatus.ASSISTANCE_PROVIDED]: [
    IncidentStatus.RESOLVED,
    IncidentStatus.NEEDS_REVIEW,
  ],
  [IncidentStatus.RESOLVED]: [],
  [IncidentStatus.CANCELLED]: [],
  [IncidentStatus.DUPLICATE]: [],
  [IncidentStatus.REJECTED]: [],
};
