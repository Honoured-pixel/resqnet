import { IncidentCategory, IncidentPriority, IncidentStatus } from './enums.js';

export const REALTIME_EVENTS = {
  INCIDENT_CREATED: 'incident.created',
  INCIDENT_UPDATED: 'incident.updated',
  INCIDENT_PRIORITY_CHANGED: 'incident.priority_changed',
  INCIDENT_VERIFIED: 'incident.verified',
  INCIDENT_ASSIGNED: 'incident.assigned',
  ASSIGNMENT_ACCEPTED: 'assignment.accepted',
  ASSIGNMENT_DECLINED: 'assignment.declined',
  ASSIGNMENT_EN_ROUTE: 'assignment.en_route',
  INCIDENT_RESOLVED: 'incident.resolved',
  VOLUNTEER_LOCATION_UPDATED: 'volunteer.location_updated',
  NOTIFICATION_CREATED: 'notification.created',
} as const;

export type RealtimeEventName = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

export interface IncidentRealtimePayload {
  incidentId: string;
  referenceCode: string;
  category: IncidentCategory;
  priority: IncidentPriority;
  status: IncidentStatus;
  approximateLocation?: {
    latitude: number;
    longitude: number;
  };
  updatedAt: string;
}

export interface AssignmentRealtimePayload {
  assignmentId: string;
  incidentId: string;
  volunteerProfileId: string;
  status: string;
  updatedAt: string;
}

export interface VolunteerLocationRealtimePayload {
  volunteerProfileId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
}

export interface NotificationRealtimePayload {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}
