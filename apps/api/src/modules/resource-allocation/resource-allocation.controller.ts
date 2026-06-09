import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ResourceAllocationService } from './resource-allocation.service';
import { ResourceAllocationOverview } from './resource-allocation.types';

@Controller('resource-allocation')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ResourceAllocationController {
  constructor(private readonly service: ResourceAllocationService) {}

  /**
   * GET /resource-allocation/overview
   * Returns the full employee+project+summary graph that backs all five
   * Resource Allocation Explorer views. One request, sliced client-side.
   */
  @Get('overview')
  @RequirePermissions('organization-query.read')
  async getOverview(): Promise<ResourceAllocationOverview> {
    return this.service.getOverview();
  }
}
