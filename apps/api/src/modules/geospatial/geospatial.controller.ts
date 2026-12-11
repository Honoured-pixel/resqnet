import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  CreateDisasterZoneInput,
  createDisasterZoneSchema,
  HeatmapQueryInput,
  heatmapQuerySchema,
  MapIncidentsQueryInput,
  mapIncidentsQuerySchema,
  RoutePreviewQueryInput,
  routePreviewQuerySchema,
} from '@resqnet/validation';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { OptionalAuth, Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { GeospatialService } from './geospatial.service';

@ApiTags('Geospatial Map')
@Controller('map')
export class GeospatialController {
  constructor(private readonly geospatialService: GeospatialService) {}

  @OptionalAuth()
  @Get('incidents')
  @ApiOperation({
    summary:
      'Query active SOS incidents, spatial clusters, zones, and (for authorized coordinators) exact locations and nearby volunteers',
  })
  findMapIncidents(
    @Query(new ZodValidationPipe(mapIncidentsQuerySchema))
    query: MapIncidentsQueryInput,
    @CurrentUser() principal?: AuthenticatedPrincipal,
  ) {
    return this.geospatialService.findMapIncidents(query, principal);
  }

  @Public()
  @Get('heatmap')
  @ApiOperation({
    summary: 'Retrieve privacy-safe incident density heatmap cells aggregated via PostGIS',
  })
  getHeatmap(
    @Query(new ZodValidationPipe(heatmapQuerySchema)) query: HeatmapQueryInput,
  ) {
    return this.geospatialService.getHeatmapData(query);
  }

  @Public()
  @Get('zones')
  @ApiOperation({ summary: 'List active affected disaster zones with GeoJSON boundaries' })
  listZones() {
    return this.geospatialService.listActiveZones();
  }

  @ApiBearerAuth()
  @Post('zones')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.ZONE_MANAGE)
  @ApiOperation({ summary: 'Create an affected disaster zone polygon or radius buffer' })
  createZone(
    @Body(new ZodValidationPipe(createDisasterZoneSchema))
    body: CreateDisasterZoneInput,
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: RequestWithMeta,
  ) {
    return this.geospatialService.createZone(body, principal, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    });
  }

  @ApiBearerAuth()
  @Get('volunteers')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.VOLUNTEER_READ_ALL)
  @ApiOperation({ summary: 'List consent-enabled verified volunteer locations (authorized only)' })
  listVolunteers() {
    return this.geospatialService.listAuthorizedVolunteers();
  }

  @ApiBearerAuth()
  @Get('route')
  @ApiOperation({
    summary: 'Compute route geometry using independently configured routing provider',
  })
  getRoute(
    @Query(new ZodValidationPipe(routePreviewQuerySchema))
    query: RoutePreviewQueryInput,
  ) {
    return this.geospatialService.getRoutePreview(query);
  }
}
