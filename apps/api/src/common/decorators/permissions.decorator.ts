import { SetMetadata } from '@nestjs/common';
import { PermissionCode } from '@resqnet/shared-types';

export const PERMISSIONS_KEY = 'resqnet:permissions';
export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
