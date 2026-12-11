import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AnalyticsService } from './analytics.service';

@ApiTags('Analytics & Reports')
@ApiBearerAuth()
@Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
@RequirePermissions(PERMISSIONS.ANALYTICS_READ)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Retrieve real aggregated emergency operations statistics and analytics',
  })
  getOverview() {
    return this.analyticsService.getOverview();
  }

  @Get('export')
  @ApiOperation({ summary: 'Export incident operations report as CSV or JSON' })
  async exportReport(
    @Query('format') format: string | undefined,
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Res() res: Response,
  ) {
    const normalizedFormat = format === 'json' ? 'json' : 'csv';
    const report = await this.analyticsService.exportIncidentsReport(
      normalizedFormat,
      actor,
    );
    res.setHeader('Content-Type', report.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${report.fileName}"`);
    res.send(report.body);
  }
}
