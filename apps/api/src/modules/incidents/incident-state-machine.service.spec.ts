import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { IncidentStatus, RoleCode } from '@resqnet/shared-types';
import { IncidentStateMachineService } from './incident-state-machine.service';

describe('IncidentStateMachineService', () => {
  const machine = new IncidentStateMachineService();

  it('rejects arbitrary skipping from OPEN directly to RESOLVED', () => {
    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.OPEN,
        targetStatus: IncidentStatus.RESOLVED,
        actorRoles: [RoleCode.COORDINATOR],
        isReporter: false,
        note: 'Attempted skip',
      }),
    ).toThrow(BadRequestException);
  });

  it('allows reporter to cancel their own OPEN incident', () => {
    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.OPEN,
        targetStatus: IncidentStatus.CANCELLED,
        actorRoles: [RoleCode.CITIZEN],
        isReporter: true,
        note: 'Official ambulance arrived',
      }),
    ).not.toThrow();
  });

  it('prevents non-coordinator reporter from verifying an incident', () => {
    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.OPEN,
        targetStatus: IncidentStatus.VERIFIED,
        actorRoles: [RoleCode.CITIZEN],
        isReporter: true,
      }),
    ).toThrow(ForbiddenException);
  });

  it('prevents self-cancellation once responders are EN_ROUTE', () => {
    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.EN_ROUTE,
        targetStatus: IncidentStatus.CANCELLED,
        actorRoles: [RoleCode.CITIZEN],
        isReporter: true,
        note: 'Cancelling late',
      }),
    ).toThrow(BadRequestException);
  });

  it('requires confirmation note or evidence before marking RESOLVED', () => {
    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.ASSISTANCE_PROVIDED,
        targetStatus: IncidentStatus.RESOLVED,
        actorRoles: [RoleCode.COORDINATOR],
        isReporter: false,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      machine.validateTransition({
        currentStatus: IncidentStatus.ASSISTANCE_PROVIDED,
        targetStatus: IncidentStatus.RESOLVED,
        actorRoles: [RoleCode.COORDINATOR],
        isReporter: false,
        note: 'Citizen safely evacuated to relief center #3',
      }),
    ).not.toThrow();
  });
});
