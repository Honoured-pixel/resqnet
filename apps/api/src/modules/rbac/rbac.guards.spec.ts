import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import { PermissionsGuard } from './guards/permissions.guard';
import { RolesGuard } from './guards/roles.guard';

function makeContext(user?: { roles: RoleCode[]; permissions: string[] }): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RBAC Guards', () => {
  it('RolesGuard denies citizen access to administrator route', () => {
    const reflector = {
      getAllAndOverride: () => [RoleCode.ADMINISTRATOR],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(() =>
      guard.canActivate(makeContext({ roles: [RoleCode.CITIZEN], permissions: [] })),
    ).toThrow(ForbiddenException);
  });

  it('RolesGuard allows coordinator access to coordinator/admin route', () => {
    const reflector = {
      getAllAndOverride: () => [RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(makeContext({ roles: [RoleCode.COORDINATOR], permissions: [] })),
    ).toBe(true);
  });

  it('PermissionsGuard denies user missing required permission', () => {
    const reflector = {
      getAllAndOverride: () => [PERMISSIONS.AUDIT_READ],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(
        makeContext({
          roles: [RoleCode.COORDINATOR],
          permissions: [PERMISSIONS.INCIDENT_READ_ALL],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('PermissionsGuard allows user with all required permissions', () => {
    const reflector = {
      getAllAndOverride: () => [PERMISSIONS.USER_MANAGE],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(
      guard.canActivate(
        makeContext({
          roles: [RoleCode.ADMINISTRATOR],
          permissions: [PERMISSIONS.USER_MANAGE, PERMISSIONS.AUDIT_READ],
        }),
      ),
    ).toBe(true);
  });
});
