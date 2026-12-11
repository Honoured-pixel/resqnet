import { describe, expect, it, vi } from 'vitest';
import { IncidentCategory, IncidentPriority, RoleCode } from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  function createService() {
    const prisma = {
      incident: {
        count: vi
          .fn()
          .mockResolvedValueOnce(12) // total
          .mockResolvedValueOnce(3) // critical
          .mockResolvedValueOnce(4) // high
          .mockResolvedValueOnce(2) // unverified
          .mockResolvedValueOnce(5) // resolved
          .mockResolvedValueOnce(1), // otherClosed
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([
            { category: IncidentCategory.RESCUE, _count: { _all: 7 } },
          ])
          .mockResolvedValueOnce([
            { priority: IncidentPriority.CRITICAL, _count: { _all: 3 } },
          ]),
        findMany: vi.fn().mockResolvedValue([
          {
            referenceCode: 'RQ-2026-EXP001',
            category: IncidentCategory.RESCUE,
            hazardType: 'FLOOD',
            priority: IncidentPriority.CRITICAL,
            status: 'OPEN',
            affectedPeopleCount: 4,
            disasterZone: { name: 'River Ward' },
            location: { addressText: '=CMD("danger")' },
            createdAt: new Date('2026-12-11T10:00:00Z'),
            verifiedAt: null,
            assignedAt: null,
            resolvedAt: null,
          },
        ]),
      },
      volunteerProfile: {
        count: vi
          .fn()
          .mockResolvedValueOnce(6) // available
          .mockResolvedValueOnce(4) // busy
          .mockResolvedValueOnce(10), // verified total
      },
      assignment: {
        count: vi.fn().mockResolvedValueOnce(4),
      },
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ avg_ack_minutes: 4.5, avg_assign_minutes: 9.25 }])
        .mockResolvedValueOnce([{ region_name: 'River Ward', incident_count: 8n }])
        .mockResolvedValueOnce([
          {
            resource_type: 'DRINKING_WATER',
            total_quantity: 500n,
            locations_count: 2n,
            low_or_depleted_count: 0n,
          },
        ])
        .mockResolvedValueOnce([
          { latitude: 19.08, longitude: 72.88, unresolved_count: 5n },
        ]),
    } as unknown as PrismaService;

    const audit = { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    return new AnalyticsService(prisma, audit);
  }

  it('computes aggregated KPIs, volunteer utilization, and includes non-rescue-proof disclaimer', async () => {
    const service = createService();
    const overview = await service.getOverview();

    expect(overview.headerStats).toEqual({
      totalIncidents: 12,
      criticalIncidents: 3,
      highPriorityIncidents: 4,
      unverifiedReports: 2,
      availableVolunteers: 6,
      activeAssignments: 4,
      resolvedIncidents: 5,
    });
    expect(overview.openVsResolved).toEqual({
      openCount: 6,
      resolvedCount: 5,
      otherClosedCount: 1,
    });
    expect(overview.volunteerUtilization.utilizationRatePercent).toBe(40);
    expect(overview.timingMetrics.avgAcknowledgementMinutes).toBe(4.5);
    expect(overview.timingMetrics.disclaimer).toContain(
      'must not be interpreted as proof of successful physical rescue',
    );
  });

  it('escapes formula-injection characters when exporting CSV reports', async () => {
    const service = createService();
    const report = await service.exportIncidentsReport('csv', {
      userId: 'coord-1',
      email: 'coord@resqnet.local',
      roles: [RoleCode.COORDINATOR],
      permissions: [],
    });

    expect(report.contentType).toContain('text/csv');
    expect(report.body).toContain(`"'=CMD(""danger"")"`);
  });
});
