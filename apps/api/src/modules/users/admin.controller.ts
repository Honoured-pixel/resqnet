import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  PaginationQueryInput,
  paginationQuerySchema,
  UpdateUserRolesInput,
  updateUserRolesSchema,
} from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuditService } from '../audit/audit.service';
import { UsersService } from './users.service';

@ApiTags('Administration')
@ApiBearerAuth()
@Roles(RoleCode.ADMINISTRATOR)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auditService: AuditService,
  ) {}

  @Get('users')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: 'List registered users and their assigned roles' })
  listUsers(
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQueryInput,
  ) {
    return this.usersService.listUsers(query);
  }

  @Patch('users/:id/roles')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: 'Update roles assigned to a user account' })
  updateUserRoles(
    @Param('id', new ParseUUIDPipe()) targetUserId: string,
    @Body(new ZodValidationPipe(updateUserRolesSchema)) body: UpdateUserRolesInput,
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Req() req: RequestWithMeta,
  ) {
    return this.usersService.updateUserRoles(targetUserId, body, actor.userId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    });
  }

  @Get('audit-logs')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  @ApiOperation({ summary: 'Query immutable security and operational audit logs' })
  getAuditLogs(
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQueryInput,
  ) {
    return this.auditService.findPaginated({
      page: query.page,
      limit: query.limit,
      action: query.search,
    });
  }
}
