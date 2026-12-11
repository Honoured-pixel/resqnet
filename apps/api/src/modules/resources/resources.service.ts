import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IncidentCategory,
  Prisma,
  ResourceAvailability as PrismaResourceAvailability,
  ResourceType as PrismaResourceType,
} from '@prisma/client';
import {
  PaginationMeta,
  ResourceAvailability,
  ResourceCatalogDto,
  ResourceInventoryDto,
  ResourceType,
} from '@resqnet/shared-types';
import {
  CreateResourceInventoryInput,
  ListResourcesQueryInput,
  NearbyResourcesQueryInput,
  UpdateResourceInventoryInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';

const INVENTORY_INCLUDE = {
  resource: true,
  disasterZone: { select: { id: true, name: true } },
} satisfies Prisma.ResourceInventoryInclude;

type InventoryWithRelations = Prisma.ResourceInventoryGetPayload<{
  include: typeof INVENTORY_INCLUDE;
}>;

interface RawNearbyResourceRow {
  id: string;
  resource_id: string;
  resource_code: string;
  resource_name: string;
  resource_type: string;
  unit: string;
  disaster_zone_id: string | null;
  disaster_zone_name: string | null;
  owner_user_id: string | null;
  organization_name: string | null;
  quantity: number;
  availability: string;
  location_name: string;
  latitude: Prisma.Decimal | number | null;
  longitude: Prisma.Decimal | number | null;
  distance_meters: number | null;
  last_restocked_at: Date;
  updated_at: Date;
}

const CATEGORY_RESOURCE_MAP: Record<IncidentCategory, ResourceType[]> = {
  [IncidentCategory.MEDICAL]: [
    ResourceType.MEDICAL_SUPPLIES,
    ResourceType.VEHICLES,
    ResourceType.DRINKING_WATER,
  ],
  [IncidentCategory.FOOD_AND_WATER]: [
    ResourceType.FOOD,
    ResourceType.DRINKING_WATER,
    ResourceType.VEHICLES,
  ],
  [IncidentCategory.RESCUE]: [
    ResourceType.VEHICLES,
    ResourceType.MEDICAL_SUPPLIES,
    ResourceType.OTHER_RELIEF,
  ],
  [IncidentCategory.SHELTER]: [
    ResourceType.TEMPORARY_SHELTER,
    ResourceType.BLANKETS,
    ResourceType.FOOD,
    ResourceType.DRINKING_WATER,
  ],
};

@Injectable()
export class ResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listCatalog(): Promise<ResourceCatalogDto[]> {
    const items = await this.prisma.resource.findMany({
      where: { deletedAt: null },
      orderBy: [{ resourceType: 'asc' }, { name: 'asc' }],
    });

    return items.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      resourceType: r.resourceType as ResourceType,
      unit: r.unit,
      description: r.description,
    }));
  }

  async listInventory(query: ListResourcesQueryInput) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.ResourceInventoryWhereInput = {
      deletedAt: null,
      ...(query.availability
        ? { availability: query.availability as PrismaResourceAvailability }
        : {}),
      ...(query.resourceType
        ? { resource: { resourceType: query.resourceType as PrismaResourceType } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { locationName: { contains: query.search, mode: 'insensitive' } },
              { organizationName: { contains: query.search, mode: 'insensitive' } },
              { resource: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.resourceInventory.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ availability: 'asc' }, { updatedAt: 'desc' }],
        include: INVENTORY_INCLUDE,
      }),
      this.prisma.resourceInventory.count({ where }),
    ]);

    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };

    return {
      items: items.map((i) => this.toDto(i)),
      pagination,
    };
  }

  async createInventory(
    actor: AuthenticatedPrincipal,
    input: CreateResourceInventoryInput,
    ctx: RequestClientContext,
  ): Promise<ResourceInventoryDto> {
    const resource = await this.prisma.resource.findFirst({
      where: { id: input.resourceId, deletedAt: null },
    });

    if (!resource) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Resource catalog item not found',
      });
    }

    const effectiveAvailability =
      input.quantity === 0
        ? PrismaResourceAvailability.DEPLETED
        : (input.availability as PrismaResourceAvailability);

    const created = await this.prisma.resourceInventory.create({
      data: {
        resourceId: input.resourceId,
        disasterZoneId: input.disasterZoneId ?? null,
        ownerUserId: actor.userId,
        organizationName: input.organizationName,
        quantity: input.quantity,
        availability: effectiveAvailability,
        locationName: input.locationName,
        latitude:
          input.latitude !== undefined
            ? new Prisma.Decimal(input.latitude.toFixed(6))
            : null,
        longitude:
          input.longitude !== undefined
            ? new Prisma.Decimal(input.longitude.toFixed(6))
            : null,
        lastRestockedAt: new Date(),
      },
      include: INVENTORY_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.roles.join(','),
      action: 'resource.inventory_created',
      entityType: 'resource_inventory',
      entityId: created.id,
      afterState: {
        resourceCode: created.resource.code,
        quantity: created.quantity,
        locationName: created.locationName,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.toDto(created);
  }

  async updateInventory(
    id: string,
    actor: AuthenticatedPrincipal,
    input: UpdateResourceInventoryInput,
    ctx: RequestClientContext,
  ): Promise<ResourceInventoryDto> {
    const existing = await this.prisma.resourceInventory.findFirst({
      where: { id, deletedAt: null },
      include: INVENTORY_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'RESOURCE_INVENTORY_NOT_FOUND',
        message: 'Resource inventory record not found',
      });
    }

    const nextQuantity = input.quantity ?? existing.quantity;
    const nextAvailability =
      input.availability ??
      (nextQuantity === 0
        ? PrismaResourceAvailability.DEPLETED
        : existing.availability);

    const updated = await this.prisma.resourceInventory.update({
      where: { id },
      data: {
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        availability: nextAvailability as PrismaResourceAvailability,
        ...(input.organizationName !== undefined
          ? { organizationName: input.organizationName }
          : {}),
        ...(input.locationName !== undefined
          ? { locationName: input.locationName }
          : {}),
        ...(input.disasterZoneId !== undefined
          ? { disasterZoneId: input.disasterZoneId }
          : {}),
        ...(input.latitude !== undefined
          ? { latitude: new Prisma.Decimal(input.latitude.toFixed(6)) }
          : {}),
        ...(input.longitude !== undefined
          ? { longitude: new Prisma.Decimal(input.longitude.toFixed(6)) }
          : {}),
        ...(input.quantity !== undefined && input.quantity > existing.quantity
          ? { lastRestockedAt: new Date() }
          : {}),
      },
      include: INVENTORY_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.roles.join(','),
      action: 'resource.inventory_updated',
      entityType: 'resource_inventory',
      entityId: updated.id,
      beforeState: {
        quantity: existing.quantity,
        availability: existing.availability,
      },
      afterState: {
        quantity: updated.quantity,
        availability: updated.availability,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.toDto(updated);
  }

  async findNearbyResources(
    query: NearbyResourcesQueryInput,
  ): Promise<ResourceInventoryDto[]> {
    let targetLat = query.lat;
    let targetLng = query.lng;
    let preferredTypes: ResourceType[] = query.resourceType ? [query.resourceType] : [];

    if (query.incidentId) {
      const incident = await this.prisma.incident.findFirst({
        where: { id: query.incidentId, deletedAt: null },
        include: { location: true },
      });
      if (!incident) {
        throw new NotFoundException({
          code: 'INCIDENT_NOT_FOUND',
          message: 'Incident not found',
        });
      }
      if (incident.location) {
        targetLat = targetLat ?? Number(incident.location.latitude);
        targetLng = targetLng ?? Number(incident.location.longitude);
      }
      if (preferredTypes.length === 0) {
        preferredTypes = CATEGORY_RESOURCE_MAP[incident.category] ?? [];
      }
    }

    if (targetLat === undefined || targetLng === undefined) {
      throw new BadRequestException({
        code: 'COORDINATES_REQUIRED',
        message: 'Provide either incidentId with location or lat/lng coordinates',
      });
    }

    const radiusMeters = (query.radiusKm ?? 25) * 1000;
    const conditions: Prisma.Sql[] = [
      Prisma.sql`ri.deleted_at IS NULL`,
      Prisma.sql`ri.quantity > 0`,
      Prisma.sql`ri.availability::text IN ('AVAILABLE', 'LOW_STOCK')`,
      Prisma.sql`ri.geom IS NOT NULL`,
      Prisma.sql`ST_DWithin(ri.geom, ST_SetSRID(ST_MakePoint(${targetLng}, ${targetLat}), 4326)::geography, ${radiusMeters})`,
    ];

    if (preferredTypes.length > 0) {
      conditions.push(
        Prisma.sql`r.resource_type::text IN (${Prisma.join(preferredTypes)})`,
      );
    }

    const whereSql = Prisma.join(conditions, ' AND ');
    const rows = await this.prisma.$queryRaw<RawNearbyResourceRow[]>(Prisma.sql`
      SELECT
        ri.id,
        ri.resource_id,
        r.code AS resource_code,
        r.name AS resource_name,
        r.resource_type::text AS resource_type,
        r.unit,
        ri.disaster_zone_id,
        dz.name AS disaster_zone_name,
        ri.owner_user_id,
        ri.organization_name,
        ri.quantity,
        ri.availability::text AS availability,
        ri.location_name,
        ri.latitude,
        ri.longitude,
        ST_Distance(ri.geom, ST_SetSRID(ST_MakePoint(${targetLng}, ${targetLat}), 4326)::geography) AS distance_meters,
        ri.last_restocked_at,
        ri.updated_at
      FROM resource_inventory ri
      JOIN resources r ON r.id = ri.resource_id
      LEFT JOIN disaster_zones dz ON dz.id = ri.disaster_zone_id
      WHERE ${whereSql}
      ORDER BY distance_meters ASC, ri.quantity DESC
      LIMIT 50
    `);

    return rows.map((row) => ({
      id: row.id,
      resourceId: row.resource_id,
      resourceCode: row.resource_code,
      resourceName: row.resource_name,
      resourceType: row.resource_type as ResourceType,
      unit: row.unit,
      disasterZoneId: row.disaster_zone_id,
      disasterZoneName: row.disaster_zone_name,
      ownerUserId: row.owner_user_id,
      organizationName: row.organization_name,
      quantity: row.quantity,
      availability: row.availability as ResourceAvailability,
      locationName: row.location_name,
      latitude: row.latitude !== null ? Number(row.latitude) : null,
      longitude: row.longitude !== null ? Number(row.longitude) : null,
      distanceKm:
        row.distance_meters !== null
          ? Number((row.distance_meters / 1000).toFixed(2))
          : null,
      lastRestockedAt: new Date(row.last_restocked_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  }

  private toDto(item: InventoryWithRelations): ResourceInventoryDto {
    return {
      id: item.id,
      resourceId: item.resourceId,
      resourceCode: item.resource.code,
      resourceName: item.resource.name,
      resourceType: item.resource.resourceType as ResourceType,
      unit: item.resource.unit,
      disasterZoneId: item.disasterZoneId,
      disasterZoneName: item.disasterZone?.name ?? null,
      ownerUserId: item.ownerUserId,
      organizationName: item.organizationName,
      quantity: item.quantity,
      availability: item.availability as ResourceAvailability,
      locationName: item.locationName,
      latitude: item.latitude !== null ? Number(item.latitude) : null,
      longitude: item.longitude !== null ? Number(item.longitude) : null,
      distanceKm: null,
      lastRestockedAt: item.lastRestockedAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }
}
