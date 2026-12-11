import {
  AssignmentStatus,
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  LocationSource,
  ResourceAvailability,
  ResourceType,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from './enums.js';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    requestId?: string;
    pagination?: PaginationMeta;
  };
  timestamp: string;
}

export interface ApiErrorDetail {
  field?: string;
  code?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
    timestamp: string;
  };
}

export interface CitizenProfileDto {
  id: string;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  accessibilityNotes: string | null;
  preferredContactMethod: string | null;
  defaultRegion: string | null;
}

export interface VolunteerProfileSummaryDto {
  id: string;
  verificationStatus: VolunteerVerificationStatus;
  availability: VolunteerAvailability;
  locationSharingConsent: boolean;
  city: string | null;
  region: string | null;
  maxRadiusKm: number;
}

export interface AuthUserDto {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  preferredLanguage: string;
  isActive: boolean;
  roles: RoleCode[];
  permissions: string[];
  citizenProfile: CitizenProfileDto | null;
  volunteerProfile: VolunteerProfileSummaryDto | null;
  createdAt: string;
}

export interface AuthSessionResponseDto {
  user: AuthUserDto;
  accessToken: string;
  accessTokenExpiresIn: string;
  /** Returned only to mobile clients authenticating via X-Client-Type: mobile */
  refreshToken?: string;
}

export interface NotificationDto {
  id: string;
  title: string;
  body: string;
  channel: string;
  status: string;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface HealthReadinessDto {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  uptimeSeconds: number;
  checks: {
    database: 'up' | 'down';
    postgis: 'up' | 'down';
    redis: 'up' | 'down';
  };
  timestamp: string;
}

export type MedicalUrgencyLevel = 'NONE' | 'MODERATE' | 'SEVERE' | 'LIFE_THREATENING';

export interface PriorityFactorBreakdown {
  factor: string;
  points: number;
  detail: string;
}

export interface IncidentLocationDto {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  addressText: string | null;
  landmark: string | null;
  source: LocationSource;
  isExactRestricted: boolean;
}

export interface IncidentAttachmentDto {
  key: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface IncidentUpdateDto {
  id: string;
  actorUserId: string;
  actorName: string | null;
  previousStatus: IncidentStatus | null;
  newStatus: IncidentStatus | null;
  previousPriority: IncidentPriority | null;
  newPriority: IncidentPriority | null;
  note: string | null;
  createdAt: string;
}

export interface IncidentAssignmentSummaryDto {
  id: string;
  volunteerProfileId: string;
  volunteerName: string;
  status: string;
  acceptedAt: string | null;
  enRouteAt: string | null;
}

export interface IncidentDto {
  id: string;
  referenceCode: string;
  idempotencyKey: string;
  reporterUserId: string;
  reporterName: string | null;
  category: IncidentCategory;
  hazardType: HazardType;
  priority: IncidentPriority;
  calculatedPriorityScore: number;
  priorityBreakdown?: PriorityFactorBreakdown[];
  priorityOverriddenBy: string | null;
  status: IncidentStatus;
  title: string | null;
  description: string;
  affectedPeopleCount: number;
  immediateDanger: boolean;
  medicalUrgency: MedicalUrgencyLevel;
  environmentalHazards: string[];
  vulnerabilityContext: string | null;
  requiredAssistance: string[];
  contactPreference: ContactPreference;
  attachments: IncidentAttachmentDto[];
  location: IncidentLocationDto | null;
  updates?: IncidentUpdateDto[];
  activeAssignment?: IncidentAssignmentSummaryDto | null;
  idempotentReplay?: boolean;
  verifiedAt: string | null;
  assignedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface MapIncidentMarkerDto {
  id: string;
  referenceCode: string;
  category: IncidentCategory;
  hazardType: HazardType;
  priority: IncidentPriority;
  effectiveDisplayPriority: IncidentPriority;
  status: IncidentStatus;
  affectedPeopleCount: number;
  verified: boolean;
  latitude: number;
  longitude: number;
  isExactCoordinates: boolean;
  distanceMeters: number | null;
  assignedVolunteerName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MapClusterDto {
  clusterId: string;
  latitude: number;
  longitude: number;
  count: number;
  maxPriority: IncidentPriority;
}

export interface MapHeatmapPointDto {
  latitude: number;
  longitude: number;
  count: number;
  intensity: number;
}

export interface MapVolunteerMarkerDto {
  volunteerProfileId: string;
  fullName: string;
  availability: VolunteerAvailability;
  verificationStatus: VolunteerVerificationStatus;
  latitude: number;
  longitude: number;
  recordedAt: string;
}

export interface DisasterZoneDto {
  id: string;
  name: string;
  hazardType: HazardType;
  severity: IncidentPriority;
  description: string | null;
  centerLatitude: number | null;
  centerLongitude: number | null;
  radiusMeters: number | null;
  geojson: GeoJsonPolygon | null;
  isActive: boolean;
  createdAt: string;
}

export interface RoutePreviewDto {
  distanceMeters: number;
  durationSeconds: number;
  geometry: Array<[number, number]>;
  provider: string;
}

export interface MapQueryResponseDto {
  incidents: MapIncidentMarkerDto[];
  clusters: MapClusterDto[];
  zones: DisasterZoneDto[];
  volunteers: MapVolunteerMarkerDto[];
  totalMatched: number;
  privacyMode: 'PUBLIC_APPROXIMATE' | 'OPERATIONAL_EXACT';
}

export interface SkillDto {
  id: string;
  code: string;
  name: string;
  category: string;
  requiresCertification: boolean;
  description: string | null;
}

export interface VolunteerSkillDto {
  id: string;
  skillId: string;
  code: string;
  name: string;
  category: string;
  certificationRef: string | null;
  yearsExperience: number;
  verifiedByCoordinator: boolean;
}

export interface VolunteerVerificationDto {
  id: string;
  documentType: string;
  status: VolunteerVerificationStatus;
  reviewNotes: string | null;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface VolunteerProfileDetailDto {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  verificationStatus: VolunteerVerificationStatus;
  availability: VolunteerAvailability;
  locationSharingConsent: boolean;
  baseLatitude: number | null;
  baseLongitude: number | null;
  city: string | null;
  region: string | null;
  maxRadiusKm: number;
  availableResources: string[];
  bio: string | null;
  verifiedAt: string | null;
  skills: VolunteerSkillDto[];
  verifications: VolunteerVerificationDto[];
  createdAt: string;
  updatedAt: string;
}

export interface VolunteerMatchCandidateDto {
  volunteerProfileId: string;
  userId: string;
  fullName: string;
  verificationStatus: VolunteerVerificationStatus;
  availability: VolunteerAvailability;
  city: string | null;
  region: string | null;
  distanceKm: number | null;
  matchedSkills: string[];
  availableResources: string[];
  activeAssignmentsCount: number;
  eligible: boolean;
  ineligibleReason: string | null;
  totalScore: number;
  scoreBreakdown: {
    skillScore: number;
    proximityScore: number;
    availabilityScore: number;
    resourceScore: number;
    workloadScore: number;
  };
}

export interface AssignmentDto {
  id: string;
  incidentId: string;
  volunteerProfileId: string;
  volunteerName: string;
  assignedByUserId: string;
  status: AssignmentStatus;
  matchScore: number;
  coordinatorConfirmed: boolean;
  declineReason: string | null;
  safetyConcernNote: string | null;
  acceptedAt: string | null;
  enRouteAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  incident: {
    id: string;
    referenceCode: string;
    category: IncidentCategory;
    hazardType: HazardType;
    priority: IncidentPriority;
    status: IncidentStatus;
    title: string | null;
    description: string;
    affectedPeopleCount: number;
    requiredAssistance: string[];
    latitude: number | null;
    longitude: number | null;
    isApproximateLocation: boolean;
    addressText: string | null;
  };
}

export interface ResourceCatalogDto {
  id: string;
  code: string;
  name: string;
  resourceType: ResourceType;
  unit: string;
  description: string | null;
}

export interface ResourceInventoryDto {
  id: string;
  resourceId: string;
  resourceCode: string;
  resourceName: string;
  resourceType: ResourceType;
  unit: string;
  disasterZoneId: string | null;
  disasterZoneName: string | null;
  ownerUserId: string | null;
  organizationName: string | null;
  quantity: number;
  availability: ResourceAvailability;
  locationName: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  lastRestockedAt: string;
  updatedAt: string;
}

export interface CommandCenterStatsDto {
  totalIncidents: number;
  criticalIncidents: number;
  highPriorityIncidents: number;
  unverifiedReports: number;
  availableVolunteers: number;
  activeAssignments: number;
  resolvedIncidents: number;
}

export interface AnalyticsOverviewDto {
  headerStats: CommandCenterStatsDto;
  byCategory: Array<{ category: IncidentCategory; count: number }>;
  byPriority: Array<{ priority: IncidentPriority; count: number }>;
  byRegion: Array<{ regionName: string; count: number }>;
  openVsResolved: {
    openCount: number;
    resolvedCount: number;
    otherClosedCount: number;
  };
  timingMetrics: {
    avgAcknowledgementMinutes: number | null;
    avgAssignmentMinutes: number | null;
    disclaimer: string;
  };
  volunteerUtilization: {
    verifiedVolunteers: number;
    availableCount: number;
    busyCount: number;
    activeAssignmentsCount: number;
    utilizationRatePercent: number;
  };
  resourceDistribution: Array<{
    resourceType: ResourceType;
    totalQuantity: number;
    locationsCount: number;
    lowOrDepletedCount: number;
  }>;
  unresolvedConcentrations: Array<{
    latitude: number;
    longitude: number;
    unresolvedCount: number;
  }>;
  generatedAt: string;
}
