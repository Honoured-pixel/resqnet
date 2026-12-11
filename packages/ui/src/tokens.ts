import {
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  RoleCode,
} from '@resqnet/shared-types';

export const RESQNET_COLORS = {
  primaryEmergencyRed: '#E53935',
  darkEmergencyRed: '#C62828',
  softRedBackground: '#FFF1F0',
  primaryBackground: '#FFFFFF',
  secondaryBackground: '#F7F8FA',
  primaryText: '#202124',
  secondaryText: '#667085',
  successGreen: '#16A34A',
  warningYellow: '#EAB308',
  criticalRed: '#DC2626',
  highOrange: '#EA580C',
  lowBlue: '#2563EB',
  unverifiedGrey: '#64748B',
} as const;

export const PRIORITY_META: Record<
  IncidentPriority,
  { label: string; color: string; bgHex: string; textHex: string }
> = {
  [IncidentPriority.CRITICAL]: {
    label: 'Critical',
    color: RESQNET_COLORS.criticalRed,
    bgHex: '#FEE2E2',
    textHex: '#991B1B',
  },
  [IncidentPriority.HIGH]: {
    label: 'High',
    color: RESQNET_COLORS.highOrange,
    bgHex: '#FFEDD5',
    textHex: '#9A3412',
  },
  [IncidentPriority.MEDIUM]: {
    label: 'Medium',
    color: RESQNET_COLORS.warningYellow,
    bgHex: '#FEF9C3',
    textHex: '#854D0E',
  },
  [IncidentPriority.LOW]: {
    label: 'Low',
    color: RESQNET_COLORS.lowBlue,
    bgHex: '#DBEAFE',
    textHex: '#1E40AF',
  },
  [IncidentPriority.RESOLVED]: {
    label: 'Resolved',
    color: RESQNET_COLORS.successGreen,
    bgHex: '#DCFCE7',
    textHex: '#166534',
  },
  [IncidentPriority.UNVERIFIED]: {
    label: 'Unverified',
    color: RESQNET_COLORS.unverifiedGrey,
    bgHex: '#F1F5F9',
    textHex: '#334155',
  },
};

export const INCIDENT_STATUS_META: Record<
  IncidentStatus,
  { label: string; color: string }
> = {
  [IncidentStatus.OPEN]: { label: 'Open', color: RESQNET_COLORS.unverifiedGrey },
  [IncidentStatus.VERIFIED]: { label: 'Verified', color: RESQNET_COLORS.highOrange },
  [IncidentStatus.ASSIGNED]: { label: 'Assigned', color: RESQNET_COLORS.lowBlue },
  [IncidentStatus.EN_ROUTE]: { label: 'En Route', color: RESQNET_COLORS.lowBlue },
  [IncidentStatus.ASSISTANCE_PROVIDED]: { label: 'Assistance Provided', color: RESQNET_COLORS.warningYellow },
  [IncidentStatus.RESOLVED]: { label: 'Resolved', color: RESQNET_COLORS.successGreen },
  [IncidentStatus.CANCELLED]: { label: 'Cancelled', color: RESQNET_COLORS.secondaryText },
  [IncidentStatus.DUPLICATE]: { label: 'Duplicate', color: RESQNET_COLORS.secondaryText },
  [IncidentStatus.REJECTED]: { label: 'Rejected', color: RESQNET_COLORS.criticalRed },
  [IncidentStatus.NEEDS_REVIEW]: { label: 'Needs Review', color: RESQNET_COLORS.warningYellow },
};

export const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  [IncidentCategory.MEDICAL]: 'Medical Emergency',
  [IncidentCategory.FOOD_AND_WATER]: 'Food & Water',
  [IncidentCategory.RESCUE]: 'Rescue & Evacuation',
  [IncidentCategory.SHELTER]: 'Emergency Shelter',
};

export const ROLE_LABELS: Record<RoleCode, string> = {
  [RoleCode.CITIZEN]: 'Citizen',
  [RoleCode.VOLUNTEER]: 'Volunteer',
  [RoleCode.COORDINATOR]: 'Emergency Coordinator',
  [RoleCode.ADMINISTRATOR]: 'System Administrator',
};

export const EMERGENCY_DISCLAIMER =
  'ResQNet connects communities with verified local volunteers to supplement official emergency services. It does not guarantee rescue or replace government emergency response systems (such as 112 or 911).';
