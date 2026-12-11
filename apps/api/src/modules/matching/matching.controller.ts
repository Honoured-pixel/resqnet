import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  CreateAssignmentInput,
  createAssignmentSchema,
  RespondAssignmentInput,
  respondAssignmentSchema,
  UpdateAssignmentProgressInput,
  updateAssignmentProgressSchema,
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
import { AssignmentsService } from './assignments.service';
import { MatchingEngineService } from './matching-engine.service';

@ApiTags('Matching & Assignments')
@ApiBearerAuth()
@Controller()
export class MatchingController {
  constructor(
    private readonly matchingEngine: MatchingEngineService,
    private readonly assignmentsService: AssignmentsService,
  ) {}

  @Get('matching/incidents/:incidentId')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.INCIDENT_ASSIGN)
  @ApiOperation({ summary: 'Rank eligible volunteers for an emergency incident' })
  findCandidates(@Param('incidentId', new ParseUUIDPipe()) incidentId: string) {
    return this.matchingEngine.findRankedCandidates(incidentId);
  }

  @Post('assignments')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.INCIDENT_ASSIGN)
  @ApiOperation({ summary: 'Assign a verified available volunteer to an incident (transaction-safe)' })
  createAssignment(
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createAssignmentSchema)) body: CreateAssignmentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.assignmentsService.assignVolunteer(
      actor,
      body,
      this.extractContext(req),
    );
  }

  @Get('assignments/my')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @ApiOperation({ summary: 'List incoming and historical assignments for the authenticated volunteer' })
  listMyAssignments(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.assignmentsService.listMyAssignments(user.userId);
  }

  @Patch('assignments/:id/respond')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.ASSIGNMENT_RESPOND)
  @ApiOperation({ summary: 'Accept or decline an emergency assignment' })
  respond(
    @Param('id', new ParseUUIDPipe()) assignmentId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(respondAssignmentSchema)) body: RespondAssignmentInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.assignmentsService.respondToAssignment(
      assignmentId,
      user,
      body,
      this.extractContext(req),
    );
  }

  @Patch('assignments/:id/progress')
  @Roles(RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.ASSIGNMENT_UPDATE)
  @ApiOperation({ summary: 'Update assignment progress (en route, on scene, completed, or safety concern)' })
  updateProgress(
    @Param('id', new ParseUUIDPipe()) assignmentId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateAssignmentProgressSchema))
    body: UpdateAssignmentProgressInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.assignmentsService.updateAssignmentProgress(
      assignmentId,
      user,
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
