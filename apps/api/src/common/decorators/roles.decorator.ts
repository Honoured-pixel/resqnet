import { SetMetadata } from '@nestjs/common';
import { RoleCode } from '@resqnet/shared-types';

export const ROLES_KEY = 'resqnet:roles';
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);
