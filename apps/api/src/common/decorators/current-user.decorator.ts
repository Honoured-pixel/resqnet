import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RoleCode } from '@resqnet/shared-types';

export interface AuthenticatedPrincipal {
  userId: string;
  email: string;
  roles: RoleCode[];
  permissions: string[];
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedPrincipal | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthenticatedPrincipal }>();
    const user = request.user;
    if (!user) return undefined;
    return data ? user[data] : user;
  },
);
