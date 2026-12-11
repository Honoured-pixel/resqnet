import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@resqnet/shared-types';
import {
  BroadcastNotificationInput,
  broadcastNotificationSchema,
  PaginationQueryInput,
  paginationQuerySchema,
  RegisterDeviceTokenInput,
  registerDeviceTokenSchema,
} from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for the authenticated user' })
  list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQueryInput,
  ) {
    return this.notificationsService.listForUser(
      user.userId,
      query.page,
      query.limit,
    );
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications for the current user as read' })
  markAllRead(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.notificationsService.markAllAsRead(user.userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.notificationsService.markAsRead(user.userId, notificationId);
  }

  @Post('device-tokens')
  @ApiOperation({ summary: 'Register FCM or Expo push notification token for user device' })
  registerDeviceToken(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(registerDeviceTokenSchema))
    body: RegisterDeviceTokenInput,
  ) {
    return this.notificationsService.registerDeviceToken(user.userId, body);
  }

  @Delete('device-tokens/:token')
  @ApiOperation({ summary: 'Unregister push notification device token' })
  removeDeviceToken(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('token') token: string,
  ) {
    return this.notificationsService.removeDeviceToken(user.userId, token);
  }

  @Post('broadcast')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'Send targeted operational notification broadcast to roles or users' })
  broadcast(
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(broadcastNotificationSchema))
    body: BroadcastNotificationInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.notificationsService.broadcast(actor, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    });
  }
}
