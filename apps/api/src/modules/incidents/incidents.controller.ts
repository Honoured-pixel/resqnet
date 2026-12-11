import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  CancelIncidentInput,
  cancelIncidentSchema,
  CreateSosIncidentInput,
  createSosIncidentSchema,
  ListIncidentsQueryInput,
  listIncidentsQuerySchema,
  OverrideIncidentPriorityInput,
  overrideIncidentPrioritySchema,
  TransitionIncidentStatusInput,
  transitionIncidentStatusSchema,
  UpdateSosIncidentInput,
  updateSosIncidentSchema,
  VerifyIncidentInput,
  verifyIncidentSchema,
} from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequestClientContext } from '../auth/auth.service';
import { IncidentsService } from './incidents.service';

@ApiTags('Incidents')
@ApiBearerAuth()
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post()
  @RequirePermissions(PERMISSIONS.INCIDENT_CREATE)
  @ApiOperation({ summary: 'Submit a new SOS emergency report (idempotent)' })
  createIncident(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createSosIncidentSchema)) body: CreateSosIncidentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.createIncident(
      user.userId,
      body,
      this.extractContext(req),
    );
  }

  @Get('my')
  @RequirePermissions(PERMISSIONS.INCIDENT_READ_OWN)
  @ApiOperation({ summary: 'List SOS reports submitted by the authenticated user' })
  listMyIncidents(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listIncidentsQuerySchema))
    query: ListIncidentsQueryInput,
  ) {
    return this.incidentsService.listMyIncidents(user.userId, query);
  }

  @Get()
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.INCIDENT_READ_ALL)
  @ApiOperation({ summary: 'List operational incidents prioritized by urgency (Coordinator/Admin)' })
  listAllIncidents(
    @Query(new ZodValidationPipe(listIncidentsQuerySchema))
    query: ListIncidentsQueryInput,
  ) {
    return this.incidentsService.listAllIncidents(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve authorized incident details, priority breakdown, and timeline' })
  getIncident(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.incidentsService.getIncidentById(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update details of an open/unassigned SOS incident' })
  updateIncident(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateSosIncidentSchema)) body: UpdateSosIncidentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.updateCitizenIncident(
      id,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an SOS request with audit reason' })
  cancelIncident(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(cancelIncidentSchema)) body: CancelIncidentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.cancelIncident(
      id,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Post(':id/verify')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.INCIDENT_VERIFY)
  @ApiOperation({ summary: 'Verify an incoming citizen SOS report' })
  verifyIncident(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(verifyIncidentSchema)) body: VerifyIncidentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.verifyIncident(
      id,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Patch(':id/priority')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.INCIDENT_OVERRIDE_PRIORITY)
  @ApiOperation({ summary: 'Override incident priority with mandatory audit reason' })
  overridePriority(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(overrideIncidentPrioritySchema))
    body: OverrideIncidentPriorityInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.overridePriority(
      id,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Post(':id/status')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'Transition incident state through strict lifecycle machine' })
  transitionStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(transitionIncidentStatusSchema))
    body: TransitionIncidentStatusInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.incidentsService.transitionStatus(
      id,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Post(':id/attachments')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiOperation({ summary: 'Upload a supporting photograph for an SOS incident' })
  uploadAttachment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedPrincipal,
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
        message: 'A photograph file under field name "file" is required',
      });
    }
    return this.incidentsService.uploadAttachment(
      id,
      user,
      file,
      this.extractContext(req),
    );
  }

  @Get(':id/attachments/:fileName')
  @ApiOperation({ summary: 'Retrieve a private incident photograph if authorized' })
  async downloadAttachment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('fileName') fileName: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.incidentsService.downloadAttachment(id, fileName, user);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${file.originalName.replace(/"/g, '')}"`);
    return new StreamableFile(file.buffer);
  }

  private extractContext(req: RequestWithMeta): RequestClientContext {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    };
  }
}
