import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import {
  CreateResourceInventoryInput,
  createResourceInventorySchema,
  ListResourcesQueryInput,
  listResourcesQuerySchema,
  NearbyResourcesQueryInput,
  nearbyResourcesQuerySchema,
  UpdateResourceInventoryInput,
  updateResourceInventorySchema,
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
import { ResourcesService } from './resources.service';

@ApiTags('Resources')
@Controller('resources')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Public()
  @Get('catalog')
  @ApiOperation({ summary: 'List standard emergency relief resource types' })
  listCatalog() {
    return this.resourcesService.listCatalog();
  }

  @ApiBearerAuth()
  @Get('inventory')
  @RequirePermissions(PERMISSIONS.RESOURCE_READ)
  @ApiOperation({ summary: 'List relief inventory stock levels and locations' })
  listInventory(
    @Query(new ZodValidationPipe(listResourcesQuerySchema))
    query: ListResourcesQueryInput,
  ) {
    return this.resourcesService.listInventory(query);
  }

  @ApiBearerAuth()
  @Get('nearby')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR, RoleCode.VOLUNTEER)
  @RequirePermissions(PERMISSIONS.RESOURCE_READ)
  @ApiOperation({ summary: 'Discover nearby available relief supplies via PostGIS' })
  findNearby(
    @Query(new ZodValidationPipe(nearbyResourcesQuerySchema))
    query: NearbyResourcesQueryInput,
  ) {
    return this.resourcesService.findNearbyResources(query);
  }

  @ApiBearerAuth()
  @Post('inventory')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.RESOURCE_MANAGE)
  @ApiOperation({ summary: 'Add relief resource stock record' })
  createInventory(
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createResourceInventorySchema))
    body: CreateResourceInventoryInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.resourcesService.createInventory(
      actor,
      body,
      this.extractContext(req),
    );
  }

  @ApiBearerAuth()
  @Patch('inventory/:id')
  @Roles(RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR)
  @RequirePermissions(PERMISSIONS.RESOURCE_MANAGE)
  @ApiOperation({ summary: 'Update resource quantity, availability, or location' })
  updateInventory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateResourceInventorySchema))
    body: UpdateResourceInventoryInput,
    @Req() req: RequestWithMeta,
  ) {
    return this.resourcesService.updateInventory(
      id,
      actor,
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
