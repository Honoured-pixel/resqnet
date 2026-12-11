import { Injectable } from '@nestjs/common';
import {
  AssignmentStatus as PrismaAssignmentStatus,
  IncidentPriority as PrismaIncidentPriority,
  IncidentStatus as PrismaIncidentStatus,
  Prisma,
  VolunteerAvailability as PrismaVolunteerAvailability,
  VolunteerVerificationStatus as PrismaVolunteerVerificationStatus,
} from '@prisma/client';
import {
  AnalyticsOverviewDto,
  IncidentCategory,
  IncidentPriority,
  ResourceType,
} from '@resqnet/shared-types';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

interface RawTimingRow {
  avg_ack_minutes: number | null;
  avg_assign_minutes: number | null;
}

interface RawRegionRow {
  region_name: string;
  incident_count: bigint | number;
}

interface RawResourceAggRow {
  resource_type: string;
  total_quantity: bigint | number;
  locations_count: bigint | number;
  low_or_depleted_count: bigint | number;
}

interface RawConcentrationRow {
  latitude: number;
  longitude: number;
  unresolved_count: bigint | number;
}

const RESPONSE_TIME_DISCLAIMER =
  'Response-time metrics reflect internal platform acknowledgement and assignment timestamps only and must not be interpreted as proof of successful physical rescue.';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getOverview(): Promise<AnalyticsOverviewDto> {
    const activeStatuses: PrismaIncidentStatus[] = [
      PrismaIncidentStatus.OPEN,
      PrismaIncidentStatus.VERIFIED,
      PrismaIncidentStatus.ASSIGNED,
      PrismaIncidentStatus.EN_ROUTE,
      PrismaIncidentStatus.ASSISTANCE_PROVIDED,
      PrismaIncidentStatus.NEEDS_REVIEW,
    ];

    const [
      totalIncidents,
      criticalIncidents,
      highPriorityIncidents,
      unverifiedReports,
      resolvedIncidents,
      otherClosedCount,
      availableVolunteers,
      busyVolunteers,
      verifiedVolunteers,
      activeAssignments,
      categoryGroups,
      priorityGroups,
      timingRows,
      regionRows,
      resourceRows,
      concentrationRows,
    ] = await Promise.all([
      this.prisma.incident.count({ where: { deletedAt: null } }),
      this.prisma.incident.count({
        where: {
          deletedAt: null,
          priority: PrismaIncidentPriority.CRITICAL,
          status: { in: activeStatuses },
        },
      }),
      this.prisma.incident.count({
        where: {
          deletedAt: null,
          priority: PrismaIncidentPriority.HIGH,
          status: { in: activeStatuses },
        },
      }),
      this.prisma.incident.count({
        where: {
          deletedAt: null,
          status: PrismaIncidentStatus.OPEN,
          verifiedAt: null,
        },
      }),
      this.prisma.incident.count({
        where: { deletedAt: null, status: PrismaIncidentStatus.RESOLVED },
      }),
      this.prisma.incident.count({
        where: {
          deletedAt: null,
          status: {
            in: [
              PrismaIncidentStatus.CANCELLED,
              PrismaIncidentStatus.DUPLICATE,
              PrismaIncidentStatus.REJECTED,
            ],
          },
        },
      }),
      this.prisma.volunteerProfile.count({
        where: {
          deletedAt: null,
          verificationStatus: PrismaVolunteerVerificationStatus.VERIFIED,
          availability: PrismaVolunteerAvailability.AVAILABLE,
        },
      }),
      this.prisma.volunteerProfile.count({
        where: {
          deletedAt: null,
          verificationStatus: PrismaVolunteerVerificationStatus.VERIFIED,
          availability: PrismaVolunteerAvailability.BUSY,
        },
      }),
      this.prisma.volunteerProfile.count({
        where: {
          deletedAt: null,
          verificationStatus: PrismaVolunteerVerificationStatus.VERIFIED,
        },
      }),
      this.prisma.assignment.count({
        where: {
          status: {
            in: [
              PrismaAssignmentStatus.PENDING_ACCEPTANCE,
              PrismaAssignmentStatus.ACCEPTED,
              PrismaAssignmentStatus.EN_ROUTE,
              PrismaAssignmentStatus.ON_SCENE,
            ],
          },
        },
      }),
      this.prisma.incident.groupBy({
        by: ['category'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.incident.groupBy({
        by: ['priority'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<RawTimingRow[]>(Prisma.sql`
        SELECT
          AVG(EXTRACT(EPOCH FROM (verified_at - created_at)) / 60.0)
            FILTER (WHERE verified_at IS NOT NULL) AS avg_ack_minutes,
          AVG(EXTRACT(EPOCH FROM (assigned_at - created_at)) / 60.0)
            FILTER (WHERE assigned_at IS NOT NULL) AS avg_assign_minutes
        FROM incidents
        WHERE deleted_at IS NULL
      `),
      this.prisma.$queryRaw<RawRegionRow[]>(Prisma.sql`
        SELECT
          COALESCE(dz.name, 'Unassigned Region') AS region_name,
          COUNT(*)::bigint AS incident_count
        FROM incidents i
        LEFT JOIN disaster_zones dz ON dz.id = i.disaster_zone_id
        WHERE i.deleted_at IS NULL
        GROUP BY 1
        ORDER BY incident_count DESC
        LIMIT 20
      `),
      this.prisma.$queryRaw<RawResourceAggRow[]>(Prisma.sql`
        SELECT
          r.resource_type::text AS resource_type,
          COALESCE(SUM(ri.quantity), 0)::bigint AS total_quantity,
          COUNT(ri.id)::bigint AS locations_count,
          COUNT(ri.id) FILTER (
            WHERE ri.availability::text IN ('LOW_STOCK', 'DEPLETED', 'UNAVAILABLE')
          )::bigint AS low_or_depleted_count
        FROM resources r
        LEFT JOIN resource_inventory ri
          ON ri.resource_id = r.id AND ri.deleted_at IS NULL
        WHERE r.deleted_at IS NULL
        GROUP BY r.resource_type
        ORDER BY total_quantity DESC
      `),
      this.prisma.$queryRaw<RawConcentrationRow[]>(Prisma.sql`
        SELECT
          ST_Y(ST_SnapToGrid(il.geom::geometry, 0.02)) AS latitude,
          ST_X(ST_SnapToGrid(il.geom::geometry, 0.02)) AS longitude,
          COUNT(*)::bigint AS unresolved_count
        FROM incidents i
        JOIN incident_locations il ON il.incident_id = i.id
        WHERE i.deleted_at IS NULL
          AND il.geom IS NOT NULL
          AND i.status::text IN ('OPEN', 'VERIFIED', 'ASSIGNED', 'EN_ROUTE', 'NEEDS_REVIEW')
        GROUP BY 1, 2
        ORDER BY unresolved_count DESC
        LIMIT 15
      `),
    ]);

    const openCount = Math.max(0, totalIncidents - resolvedIncidents - otherClosedCount);
    const timing = timingRows[0];

    return {
      headerStats: {
        totalIncidents,
        criticalIncidents,
        highPriorityIncidents,
        unverifiedReports,
        availableVolunteers,
        activeAssignments,
        resolvedIncidents,
      },
      byCategory: categoryGroups.map((g) => ({
        category: g.category as IncidentCategory,
        count: g._count._all,
      })),
      byPriority: priorityGroups.map((g) => ({
        priority: g.priority as IncidentPriority,
        count: g._count._all,
      })),
      byRegion: regionRows.map((r) => ({
        regionName: r.region_name,
        count: Number(r.incident_count),
      })),
      openVsResolved: {
        openCount,
        resolvedCount: resolvedIncidents,
        otherClosedCount,
      },
      timingMetrics: {
        avgAcknowledgementMinutes:
          timing?.avg_ack_minutes !== null && timing?.avg_ack_minutes !== undefined
            ? Number(Number(timing.avg_ack_minutes).toFixed(1))
            : null,
        avgAssignmentMinutes:
          timing?.avg_assign_minutes !== null && timing?.avg_assign_minutes !== undefined
            ? Number(Number(timing.avg_assign_minutes).toFixed(1))
            : null,
        disclaimer: RESPONSE_TIME_DISCLAIMER,
      },
      volunteerUtilization: {
        verifiedVolunteers,
        availableCount: availableVolunteers,
        busyCount: busyVolunteers,
        activeAssignmentsCount: activeAssignments,
        utilizationRatePercent:
          verifiedVolunteers > 0
            ? Math.round((busyVolunteers / verifiedVolunteers) * 100)
            : 0,
      },
      resourceDistribution: resourceRows.map((r) => ({
        resourceType: r.resource_type as ResourceType,
        totalQuantity: Number(r.total_quantity),
        locationsCount: Number(r.locations_count),
        lowOrDepletedCount: Number(r.low_or_depleted_count),
      })),
      unresolvedConcentrations: concentrationRows.map((c) => ({
        latitude: Number(Number(c.latitude).toFixed(5)),
        longitude: Number(Number(c.longitude).toFixed(5)),
        unresolvedCount: Number(c.unresolved_count),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async exportIncidentsReport(
    format: 'csv' | 'json',
    actor: AuthenticatedPrincipal,
  ): Promise<{ contentType: string; fileName: string; body: string }> {
    const incidents = await this.prisma.incident.findMany({
      where: { deletedAt: null },
      orderBy: [{ createdAt: 'desc' }],
      take: 1000,
      include: {
        location: true,
        disasterZone: { select: { name: true } },
      },
    });

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.roles.join(','),
      action: 'analytics.report_exported',
      entityType: 'report',
      afterState: { format, rowCount: incidents.length },
    });

    const timestamp = new Date().toISOString().slice(0, 10);

    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        disclaimer: RESPONSE_TIME_DISCLAIMER,
        count: incidents.length,
        incidents: incidents.map((i) => ({
          referenceCode: i.referenceCode,
          category: i.category,
          hazardType: i.hazardType,
          priority: i.priority,
          status: i.status,
          affectedPeopleCount: i.affectedPeopleCount,
          zone: i.disasterZone?.name ?? null,
          addressText: i.location?.addressText ?? null,
          createdAt: i.createdAt.toISOString(),
          verifiedAt: i.verifiedAt?.toISOString() ?? null,
          assignedAt: i.assignedAt?.toISOString() ?? null,
          resolvedAt: i.resolvedAt?.toISOString() ?? null,
        })),
      };
      return {
        contentType: 'application/json; charset=utf-8',
        fileName: `resqnet-incidents-report-${timestamp}.json`,
        body: JSON.stringify(payload, null, 2),
      };
    }

    const headers = [
      'reference_code',
      'category',
      'hazard_type',
      'priority',
      'status',
      'affected_people',
      'disaster_zone',
      'address',
      'created_at',
      'verified_at',
      'assigned_at',
      'resolved_at',
    ];

    const lines = [
      headers.join(','),
      ...incidents.map((i) =>
        [
          i.referenceCode,
          i.category,
          i.hazardType,
          i.priority,
          i.status,
          String(i.affectedPeopleCount),
          i.disasterZone?.name ?? '',
          i.location?.addressText ?? '',
          i.createdAt.toISOString(),
          i.verifiedAt?.toISOString() ?? '',
          i.assignedAt?.toISOString() ?? '',
          i.resolvedAt?.toISOString() ?? '',
        ]
          .map((cell) => this.escapeCsvCell(cell))
          .join(','),
      ),
    ];

    return {
      contentType: 'text/csv; charset=utf-8',
      fileName: `resqnet-incidents-report-${timestamp}.csv`,
      body: lines.join('\n'),
    };
  }

  private escapeCsvCell(value: string): string {
    const safePrefix = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    const escaped = safePrefix.replace(/"/g, '""');
    return `"${escaped}"`;
  }
}
