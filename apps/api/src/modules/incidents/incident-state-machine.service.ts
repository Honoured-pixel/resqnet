import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  INCIDENT_ALLOWED_TRANSITIONS,
  IncidentStatus,
  RoleCode,
} from '@resqnet/shared-types';

export interface ValidateTransitionParams {
  currentStatus: IncidentStatus;
  targetStatus: IncidentStatus;
  actorRoles: RoleCode[];
  isReporter: boolean;
  note?: string | null;
  evidenceKeys?: string[];
}

@Injectable()
export class IncidentStateMachineService {
  validateTransition(params: ValidateTransitionParams): void {
    const { currentStatus, targetStatus, actorRoles, isReporter, note, evidenceKeys } =
      params;

    if (currentStatus === targetStatus) {
      throw new BadRequestException({
        code: 'INCIDENT_NOOP_TRANSITION',
        message: `Incident is already in ${currentStatus} status`,
      });
    }

    const allowedNext = INCIDENT_ALLOWED_TRANSITIONS[currentStatus] ?? [];
    if (!allowedNext.includes(targetStatus)) {
      throw new BadRequestException({
        code: 'INCIDENT_INVALID_TRANSITION',
        message: `Transition from ${currentStatus} to ${targetStatus} is not permitted`,
      });
    }

    const isCoordinatorOrAdmin =
      actorRoles.includes(RoleCode.COORDINATOR) ||
      actorRoles.includes(RoleCode.ADMINISTRATOR);

    if (targetStatus === IncidentStatus.CANCELLED) {
      if (!isCoordinatorOrAdmin && !isReporter) {
        throw new ForbiddenException({
          code: 'INCIDENT_CANCEL_FORBIDDEN',
          message: 'Only the incident reporter or an authorized coordinator can cancel this incident',
        });
      }
      if (
        isReporter &&
        !isCoordinatorOrAdmin &&
        ![IncidentStatus.OPEN, IncidentStatus.VERIFIED, IncidentStatus.NEEDS_REVIEW].includes(
          currentStatus,
        )
      ) {
        throw new BadRequestException({
          code: 'INCIDENT_CANCEL_DISPATCHED',
          message: 'Cannot self-cancel after responders are assigned or en route; contact a coordinator',
        });
      }
    } else if (!isCoordinatorOrAdmin) {
      throw new ForbiddenException({
        code: 'INCIDENT_TRANSITION_FORBIDDEN',
        message: `Only authorized coordinators may transition incidents to ${targetStatus}`,
      });
    }

    if (targetStatus === IncidentStatus.RESOLVED) {
      const hasNote = Boolean(note && note.trim().length >= 5);
      const hasEvidence = Boolean(evidenceKeys && evidenceKeys.length > 0);
      if (!hasNote && !hasEvidence) {
        throw new BadRequestException({
          code: 'INCIDENT_RESOLUTION_CONFIRMATION_REQUIRED',
          message:
            'Resolving an incident requires a coordinator confirmation note (min 5 chars) or supporting evidence',
        });
      }
    }
  }
}
