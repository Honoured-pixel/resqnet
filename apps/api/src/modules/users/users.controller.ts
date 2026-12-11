import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateProfileInput, updateProfileSchema } from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Retrieve authenticated user profile' })
  getProfile(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.usersService.getProfile(user.userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update authenticated user and citizen profile details' })
  updateProfile(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.usersService.updateProfile(user.userId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    });
  }
}
