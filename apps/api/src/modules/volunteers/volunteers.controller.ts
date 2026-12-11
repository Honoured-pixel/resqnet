import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  PERMISSIONS,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import {
  PaginationQueryInput,
  paginationQuerySchema,
  RecordVolunteerLocationInput,
  recordVolunteerLocationSchema,
  ReviewVolunteerVerificationInput,
  reviewVolunteerVerificationSchema,
  UpdateVolunteerAvailabilityInput,
  updateVolunteerAvailabilitySchema,
  VolunteerOnboardingInput,
  volunteerOnboardingSchema,
} from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequestClientContext } from '../auth/auth.service';
import { VolunteersService } from './volunteers.service';

@ApiTags('Volunteers')
@Controller('volunteers')
export class VolunteersController {
  constructor(private readonly volunteersService: VolunteersService) {}

  @Public()
  @Get('skills')
  @ApiOperation({ summary: 'List emergency response skills catalog' })
  listSkills() {
    return this.volunteersService.listSkills();
  }

  @ApiBearerAuth()
  @Get('me')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'Get authenticated volunteer profile, skills, and verification state' })
  getMyProfile(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.volunteersService.getMyProfile(user.userId);
  }

  @ApiBearerAuth()
  @Put('me/onboarding')
  @ApiOperation({ summary: 'Submit or update volunteer onboarding profile, skills, and resources' })
  completeOnboarding(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(volunteerOnboardingSchema))
    body: VolunteerOnboardingInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.volunteersService.completeOnboarding(
      user.userId,
      body,
      this.extractContext(req),
    );
  }

  @ApiBearerAuth()
  @Patch('me/availability')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'Update volunteer duty availability and location consent' })
  updateAvailability(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateVolunteerAvailabilitySchema))
    body: UpdateVolunteerAvailabilityInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.volunteersService.updateAvailability(
      user.userId,
      body,
      this.extractContext(req),
    );
  }

  @ApiBearerAuth()
  @Post('me/location')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'Record volunteer duty GPS coordinates (consent required)' })
  recordLocation(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(recordVolunteerLocationSchema))
    body: RecordVolunteerLocationInput,
  ) {
    return this.volunteersService.recordLocation(user.userId, body);
  }

  @ApiBearerAuth()
  @Post('me/verifications')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiOperation({ summary: 'Upload private identity/certification verification document' })
  uploadVerification(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body('documentType') documentType: string,
    @UploadedFile()
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    @Req() req: RequestWithMeta,
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'UPLOAD_FILE_REQUIRED',
        message: 'A verification document file under field "file" is required',
      });
    }
    return this.volunteersService.uploadVerificationDocument(
      user.userId,
      documentType ?? 'GOVERNMENT_ID',
      file,
      this.extractContext(req),
    );
  }

  @ApiBearerAuth()
  @Get('verifications/:id/document')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.VOLUNTEER_VERIFY)
  @ApiOperation({ summary: 'Download private volunteer verification document (Coordinator/Admin)' })
  async downloadVerificationDoc(
    @Param('id', new ParseUUIDPipe()) verificationId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.volunteersService.downloadVerificationDocument(verificationId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    return new StreamableFile(file.buffer);
  }

  @ApiBearerAuth()
  @Get()
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.VOLUNTEER_READ_ALL)
  @ApiOperation({ summary: 'List volunteers for coordinator operations and verification review' })
  listVolunteers(
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQueryInput,
    @Query('verificationStatus') verificationStatus?: VolunteerVerificationStatus,
    @Query('availability') availability?: VolunteerAvailability,
  ) {
    return this.volunteersService.listVolunteers({
      ...query,
      verificationStatus,
      availability,
    });
  }

  @ApiBearerAuth()
  @Patch(':id/verify')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.VOLUNTEER_VERIFY)
  @ApiOperation({ summary: 'Approve, reject, or suspend a volunteer verification profile' })
  reviewVerification(
    @Param('id', new ParseUUIDPipe()) volunteerProfileId: string,
    @CurrentUser() reviewer: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(reviewVolunteerVerificationSchema))
    body: ReviewVolunteerVerificationInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.volunteersService.reviewVerification(
      volunteerProfileId,
      reviewer,
      body,
      this.extractContext(req),
    );
  }

  private extractContext(req: RequestWithMeta): RequestClientContext {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    };
  }
}
