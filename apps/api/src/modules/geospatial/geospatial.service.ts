import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  DisasterZoneDto,
  GeoJsonPolygon,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  MapClusterDto,
  MapHeatmapPointDto,
  MapIncidentMarkerDto,
  MapQueryResponseDto,
  MapVolunteerMarkerDto,
  RoleCode,
  RoutePreviewDto,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import {
  CreateDisasterZoneInput,
  HeatmapQueryInput,
  MapIncidentsQueryInput,
  RoutePreviewQueryInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';

interface RawIncidentMapRow {
  id: string;
  reference_code: string;
  category: string;
  hazard_type: string;
  priority: string;
  status: string;
  affected_people_count: number;
  verified_at: Date | null;
  priority_overridden_by: string | null;
  latitude: Prisma.Decimal | number;
  longitude: Prisma.Decimal | number;
  distance_meters: number | null;
  assigned_volunteer_name: string | null;
  created_at: Date;
  updated_at: Date;
}

interface RawHeatmapRow {
  latitude: number;
  longitude: number;
  incident_count: bigint | number;
}

interface RawZoneRow {
  id: string;
  name: string;
  hazard_type: string;
  severity: string;
  description: string | null;
  center_latitude: Prisma.Decimal | number | null;
  center_longitude: Prisma.Decimal | number | null;
  radius_meters: number | null;
  geojson: GeoJsonPolygon | null;
  is_active: boolean;
  created_at: Date;
}

interface RawVolunteerMapRow {
  volunteer_profile_id: string;
  full_name: string;
  availability: string;
  verification_status: string;
  latitude: Prisma.Decimal | number;
  longitude: Prisma.Decimal | number;
  recorded_at: Date;
}

const PRIORITY_RANK: Record<IncidentPriority, number> = {
  [IncidentPriority.CRITICAL]: 1,
  [IncidentPriority.HIGH]: 2,
  [IncidentPriority.MEDIUM]: 3,
  [IncidentPriority.LOW]: 4,
  [IncidentPriority.UNVERIFIED]: 5,
  [IncidentPriority.RESOLVED]: 6,
};

@Injectable()
export class GeospatialService {
  private readonly logger = new Logger(GeospatialService.name);
  private readonly defaultRadiusKm: number;
  private readonly maxRadiusKm: number;
  private readonly routingProviderUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {
    this.defaultRadiusKm = this.configService.get<number>('DEFAULT_SEARCH_RADIUS_KM', 25);
    this.maxRadiusKm = this.configService.get<number>('MAX_SEARCH_RADIUS_KM', 200);
    this.routingProviderUrl = this.configService.get<string>(
      'ROUTING_PROVIDER_URL',
      'https://router.project-osrm.org/route/v1',
    );
  }

  async findMapIncidents(
    query: MapIncidentsQueryInput,
    principal?: AuthenticatedPrincipal,
  ): Promise<MapQueryResponseDto> {
    const isOperationalUser = this.isOperationalPrincipal(principal);
    const hasCenter = query.lat !== undefined && query.lng !== undefined;
    const effectiveRadiusKm = hasCenter
      ? Math.min(query.radiusKm ?? this.defaultRadiusKm, this.maxRadiusKm)
      : undefined;
    const radiusMeters =
      effectiveRadiusKm !== undefined ? effectiveRadiusKm * 1000 : undefined;

    const conditions: Prisma.Sql[] = [
      Prisma.sql`i.deleted_at IS NULL`,
      Prisma.sql`i.status::text NOT IN ('CANCELLED', 'DUPLICATE', 'REJECTED')`,
    ];

    if (!query.includeResolved) {
      conditions.push(Prisma.sql`i.status::text <> 'RESOLVED'`);
    }
    if (query.category) {
      conditions.push(Prisma.sql`i.category::text = ${query.category}`);
    }
    if (query.priority) {
      conditions.push(Prisma.sql`i.priority::text = ${query.priority}`);
    }
    if (query.status) {
      conditions.push(Prisma.sql`i.status::text = ${query.status}`);
    }
    if (hasCenter && radiusMeters !== undefined) {
      conditions.push(
        Prisma.sql`ST_DWithin(il.geom, ST_SetSRID(ST_MakePoint(${query.lng!}, ${query.lat!}), 4326)::geography, ${radiusMeters})`,
      );
    }
    if (
      query.minLat !== undefined &&
      query.minLng !== undefined &&
      query.maxLat !== undefined &&
      query.maxLng !== undefined
    ) {
      conditions.push(
        Prisma.sql`il.geom::geometry && ST_MakeEnvelope(${query.minLng}, ${query.minLat}, ${query.maxLng}, ${query.maxLat}, 4326)`,
      );
    }

    const whereClause = Prisma.join(conditions, ' AND ');
    const distanceSelect = hasCenter
      ? Prisma.sql`ST_Distance(il.geom, ST_SetSRID(ST_MakePoint(${query.lng!}, ${query.lat!}), 4326)::geography) AS distance_meters`
      : Prisma.sql`NULL::double precision AS distance_meters`;

    const rows = await this.prisma.$queryRaw<RawIncidentMapRow[]>(Prisma.sql`
      SELECT
        i.id,
        i.reference_code,
        i.category::text AS category,
        i.hazard_type::text AS hazard_type,
        i.priority::text AS priority,
        i.status::text AS status,
        i.affected_people_count,
        i.verified_at,
        i.priority_overridden_by,
        il.latitude,
        il.longitude,
        ${distanceSelect},
        (
          SELECT u.full_name
          FROM assignments a
          JOIN volunteer_profiles vp ON vp.id = a.volunteer_profile_id
          JOIN users u ON u.id = vp.user_id
          WHERE a.incident_id = i.id
            AND a.status::text IN ('PENDING_ACCEPTANCE', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE')
          ORDER BY a.created_at DESC
          LIMIT 1
        ) AS assigned_volunteer_name,
        i.created_at,
        i.updated_at
      FROM incidents i
      JOIN incident_locations il ON il.incident_id = i.id
      WHERE ${whereClause}
      ORDER BY
        CASE i.priority::text
          WHEN 'CRITICAL' THEN 1
          WHEN 'HIGH' THEN 2
          WHEN 'MEDIUM' THEN 3
          WHEN 'LOW' THEN 4
          WHEN 'UNVERIFIED' THEN 5
          ELSE 6
        END ASC,
        i.calculated_priority_score DESC,
        distance_meters ASC NULLS LAST,
        i.created_at ASC
      LIMIT 500
    `);

    const markers: MapIncidentMarkerDto[] = rows.map((row) => {
      const rawLat = Number(row.latitude);
      const rawLng = Number(row.longitude);
      const priority = row.priority as IncidentPriority;
      const status = row.status as IncidentStatus;
      const verified = row.verified_at !== null;
      const effectiveDisplayPriority =
        status === IncidentStatus.RESOLVED
          ? IncidentPriority.RESOLVED
          : !verified &&
              row.priority_overridden_by === null &&
              priority !== IncidentPriority.CRITICAL &&
              priority !== IncidentPriority.HIGH
            ? IncidentPriority.UNVERIFIED
            : priority;

      return {
        id: row.id,
        referenceCode: row.reference_code,
        category: row.category as IncidentCategory,
        hazardType: row.hazard_type as HazardType,
        priority,
        effectiveDisplayPriority,
        status,
        affectedPeopleCount: row.affected_people_count,
        verified,
        latitude: isOperationalUser ? rawLat : this.fuzzCoordinate(rawLat),
        longitude: isOperationalUser ? rawLng : this.fuzzCoordinate(rawLng),
        isExactCoordinates: isOperationalUser,
        distanceMeters:
          row.distance_meters !== null ? Math.round(row.distance_meters) : null,
        assignedVolunteerName: isOperationalUser
          ? row.assigned_volunteer_name
          : null,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      };
    });

    const clusters = query.cluster ? this.computeClusters(markers) : [];
    const [zones, volunteers] = await Promise.all([
      this.listActiveZones(),
      isOperationalUser ? this.listAuthorizedVolunteers() : Promise.resolve([]),
    ]);

    return {
      incidents: markers,
      clusters,
      zones,
      volunteers,
      totalMatched: markers.length,
      privacyMode: isOperationalUser ? 'OPERATIONAL_EXACT' : 'PUBLIC_APPROXIMATE',
    };
  }

  async getHeatmapData(query: HeatmapQueryInput): Promise<MapHeatmapPointDto[]> {
    const cellSize = query.cellSizeDegrees ?? 0.02;
    const conditions: Prisma.Sql[] = [
      Prisma.sql`i.deleted_at IS NULL`,
      Prisma.sql`il.geom IS NOT NULL`,
      Prisma.sql`i.status::text NOT IN ('CANCELLED', 'DUPLICATE', 'REJECTED')`,
    ];

    if (query.category) {
      conditions.push(Prisma.sql`i.category::text = ${query.category}`);
    }
    if (query.status) {
      conditions.push(Prisma.sql`i.status::text = ${query.status}`);
    }
    if (
      query.minLat !== undefined &&
      query.minLng !== undefined &&
      query.maxLat !== undefined &&
      query.maxLng !== undefined
    ) {
      conditions.push(
        Prisma.sql`il.geom::geometry && ST_MakeEnvelope(${query.minLng}, ${query.minLat}, ${query.maxLng}, ${query.maxLat}, 4326)`,
      );
    }

    const whereClause = Prisma.join(conditions, ' AND ');

    const rows = await this.prisma.$queryRaw<RawHeatmapRow[]>(Prisma.sql`
      SELECT
        ST_Y(ST_SnapToGrid(il.geom::geometry, ${cellSize})) AS latitude,
        ST_X(ST_SnapToGrid(il.geom::geometry, ${cellSize})) AS longitude,
        COUNT(*)::bigint AS incident_count
      FROM incidents i
      JOIN incident_locations il ON il.incident_id = i.id
      WHERE ${whereClause}
      GROUP BY 1, 2
      ORDER BY incident_count DESC
      LIMIT 400
    `);

    const counts = rows.map((r) => Number(r.incident_count));
    const maxCount = counts.length > 0 ? Math.max(...counts) : 1;

    return rows.map((row) => {
      const count = Number(row.incident_count);
      return {
        latitude: Number(Number(row.latitude).toFixed(5)),
        longitude: Number(Number(row.longitude).toFixed(5)),
        count,
        intensity: Number(Math.max(0.15, count / maxCount).toFixed(2)),
      };
    });
  }

  async listActiveZones(): Promise<DisasterZoneDto[]> {
    const rows = await this.prisma.$queryRaw<RawZoneRow[]>(Prisma.sql`
      SELECT
        id,
        name,
        hazard_type::text AS hazard_type,
        severity::text AS severity,
        description,
        center_latitude,
        center_longitude,
        radius_meters,
        ST_AsGeoJSON(boundary)::json AS geojson,
        is_active,
        created_at
      FROM disaster_zones
      WHERE deleted_at IS NULL AND is_active = true
      ORDER BY created_at DESC
    `);

    return rows.map((z) => ({
      id: z.id,
      name: z.name,
      hazardType: z.hazard_type as HazardType,
      severity: z.severity as IncidentPriority,
      description: z.description,
      centerLatitude: z.center_latitude !== null ? Number(z.center_latitude) : null,
      centerLongitude: z.center_longitude !== null ? Number(z.center_longitude) : null,
      radiusMeters: z.radius_meters,
      geojson: z.geojson,
      isActive: z.is_active,
      createdAt: new Date(z.created_at).toISOString(),
    }));
  }

  async createZone(
    input: CreateDisasterZoneInput,
    principal: AuthenticatedPrincipal,
    ctx: RequestClientContext,
  ): Promise<DisasterZoneDto> {
    const geojsonString = input.polygonCoordinates
      ? JSON.stringify({
          type: 'Polygon',
          coordinates: [input.polygonCoordinates],
        })
      : null;

    const inserted = await this.prisma.$queryRaw<RawZoneRow[]>(Prisma.sql`
      INSERT INTO disaster_zones (
        name,
        hazard_type,
        severity,
        description,
        center_latitude,
        center_longitude,
        center_geom,
        radius_meters,
        boundary,
        is_active,
        created_by_user_id
      ) VALUES (
        ${input.name},
        ${input.hazardType}::"HazardType",
        ${input.severity}::"IncidentPriority",
        ${input.description ?? null},
        ${input.centerLatitude},
        ${input.centerLongitude},
        ST_SetSRID(ST_MakePoint(${input.centerLongitude}, ${input.centerLatitude}), 4326)::geography,
        ${input.radiusMeters ?? null},
        CASE
          WHEN ${geojsonString}::text IS NOT NULL THEN ST_GeomFromGeoJSON(${geojsonString})::geography
          WHEN ${input.radiusMeters ?? null}::double precision IS NOT NULL THEN
            ST_Buffer(
              ST_SetSRID(ST_MakePoint(${input.centerLongitude}, ${input.centerLatitude}), 4326)::geography,
              ${input.radiusMeters ?? 2000}
            )
          ELSE NULL
        END,
        true,
        ${principal.userId}::uuid
      )
      RETURNING
        id,
        name,
        hazard_type::text AS hazard_type,
        severity::text AS severity,
        description,
        center_latitude,
        center_longitude,
        radius_meters,
        ST_AsGeoJSON(boundary)::json AS geojson,
        is_active,
        created_at
    `);

    const zone = inserted[0]!;

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'zone.created',
      entityType: 'disaster_zone',
      entityId: zone.id,
      afterState: { name: zone.name, hazardType: zone.hazard_type, severity: zone.severity },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return {
      id: zone.id,
      name: zone.name,
      hazardType: zone.hazard_type as HazardType,
      severity: zone.severity as IncidentPriority,
      description: zone.description,
      centerLatitude: zone.center_latitude !== null ? Number(zone.center_latitude) : null,
      centerLongitude: zone.center_longitude !== null ? Number(zone.center_longitude) : null,
      radiusMeters: zone.radius_meters,
      geojson: zone.geojson,
      isActive: zone.is_active,
      createdAt: new Date(zone.created_at).toISOString(),
    };
  }

  async listAuthorizedVolunteers(): Promise<MapVolunteerMarkerDto[]> {
    const rows = await this.prisma.$queryRaw<RawVolunteerMapRow[]>(Prisma.sql`
      SELECT DISTINCT ON (vp.id)
        vp.id AS volunteer_profile_id,
        u.full_name,
        vp.availability::text AS availability,
        vp.verification_status::text AS verification_status,
        vl.latitude,
        vl.longitude,
        vl.recorded_at
      FROM volunteer_profiles vp
      JOIN users u ON u.id = vp.user_id
      JOIN volunteer_locations vl ON vl.volunteer_profile_id = vp.id
      WHERE vp.deleted_at IS NULL
        AND u.is_active = true
        AND vp.location_sharing_consent = true
        AND vp.verification_status::text = 'VERIFIED'
      ORDER BY vp.id, vl.recorded_at DESC
    `);

    return rows.map((row) => ({
      volunteerProfileId: row.volunteer_profile_id,
      fullName: row.full_name,
      availability: row.availability as VolunteerAvailability,
      verificationStatus: row.verification_status as VolunteerVerificationStatus,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      recordedAt: new Date(row.recorded_at).toISOString(),
    }));
  }

  async getRoutePreview(query: RoutePreviewQueryInput): Promise<RoutePreviewDto> {
    const url = `${this.routingProviderUrl.replace(/\/$/, '')}/driving/${query.fromLng},${query.fromLat};${query.toLng},${query.toLat}?overview=full&geometries=geojson`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (response.ok) {
        const json = (await response.json()) as {
          routes?: Array<{
            distance: number;
            duration: number;
            geometry?: { coordinates?: Array<[number, number]> };
          }>;
        };
        const route = json.routes?.[0];
        if (route?.geometry?.coordinates && route.geometry.coordinates.length >= 2) {
          return {
            distanceMeters: Math.round(route.distance),
            durationSeconds: Math.round(route.duration),
            geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
            provider: 'configured-routing-provider',
          };
        }
      }
    } catch (error) {
      this.logger.warn(
        `Routing provider unavailable (${(error as Error).message}); using geodesic fallback`,
      );
    }

    const distanceMeters = Math.round(
      this.haversineMeters(query.fromLat, query.fromLng, query.toLat, query.toLng),
    );
    return {
      distanceMeters,
      durationSeconds: Math.max(60, Math.round(distanceMeters / 8.33)),
      geometry: [
        [query.fromLat, query.fromLng],
        [query.toLat, query.toLng],
      ],
      provider: 'geodesic-fallback',
    };
  }

  computeClusters(markers: MapIncidentMarkerDto[], gridSizeDeg = 0.025): MapClusterDto[] {
    if (markers.length < 2) return [];

    const buckets = new Map<string, MapIncidentMarkerDto[]>();
    for (const marker of markers) {
      const cellLat = Math.floor(marker.latitude / gridSizeDeg) * gridSizeDeg;
      const cellLng = Math.floor(marker.longitude / gridSizeDeg) * gridSizeDeg;
      const key = `${cellLat.toFixed(4)}:${cellLng.toFixed(4)}`;
      const list = buckets.get(key) ?? [];
      list.push(marker);
      buckets.set(key, list);
    }

    const clusters: MapClusterDto[] = [];
    for (const [key, list] of buckets.entries()) {
      if (list.length < 2) continue;
      const avgLat =
        list.reduce((sum, item) => sum + item.latitude, 0) / list.length;
      const avgLng =
        list.reduce((sum, item) => sum + item.longitude, 0) / list.length;
      const highestPriority = [...list].sort(
        (a, b) =>
          (PRIORITY_RANK[a.effectiveDisplayPriority] ?? 99) -
          (PRIORITY_RANK[b.effectiveDisplayPriority] ?? 99),
      )[0]!.effectiveDisplayPriority;

      clusters.push({
        clusterId: `cluster-${key}`,
        latitude: Number(avgLat.toFixed(6)),
        longitude: Number(avgLng.toFixed(6)),
        count: list.length,
        maxPriority: highestPriority,
      });
    }

    return clusters;
  }

  private isOperationalPrincipal(principal?: AuthenticatedPrincipal): boolean {
    if (!principal) return false;
    return (
      principal.roles.includes(RoleCode.COORDINATOR) ||
      principal.roles.includes(RoleCode.ADMINISTRATOR)
    );
  }

  private fuzzCoordinate(value: number): number {
    // Round to 0.005 deg (~550m) for public privacy protection
    return Number((Math.round(value * 200) / 200).toFixed(3));
  }

  private haversineMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
