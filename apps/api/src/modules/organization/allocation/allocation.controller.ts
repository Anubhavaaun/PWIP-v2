import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Allocation } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { CreateAllocationDto, UpdateAllocationDto } from './dto/allocation.dto';
import { AllocationService } from './allocation.service';

/**
 * AllocationController
 * =============================================================================
 *   GET    /organization/allocations      — list (?employeeId&projectId&status)
 *   GET    /organization/allocations/:id  — single record
 *   POST   /organization/allocations      — create (allocation.create)
 *   PATCH  /organization/allocations/:id  — update (allocation.update)
 *
 * No deactivate/reactivate routes here — unlike the catalogue entities
 * (`SBG`/`ZIC`/.../`Employee`/`Project`), `Allocation` has no `isActive`
 * column. Per the model's header comment, ending an engagement is a STATUS
 * TRANSITION plus an `effectiveTo` (e.g. `PATCH .../:id` with
 * `{ status: 'COMPLETED', effectiveTo: '...' }`) — never an in-place deletion
 * or a parallel soft-delete flag. The lifecycle vocabulary this entity needs
 * already exists in its own columns; adding `isActive` would be a second,
 * competing notion of "is this allocation still in effect".
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 *
 * AUDIT: `create`/`update` carry `@AuditAction('ALLOCATION_CREATE'|'ALLOCATION_UPDATE',
 * { entityType: 'Allocation' })` — the spec's "Allocation Created"/"Allocation
 * Updated" requirement, declaratively recorded by the global `AuditInterceptor`,
 * following the same `<ENTITY>_<VERB>` vocabulary as `PROJECT_UPDATE`/
 * `EMPLOYEE_UPDATE` (see `ProjectController`'s header for the naming rationale).
 * =============================================================================
 */
@Controller('organization/allocations')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AllocationController {
  constructor(private readonly allocationService: AllocationService) {}

  @Get()
  @RequirePermissions('allocation.read')
  async findAll(
    @Query('employeeId') employeeId?: string,
    @Query('projectId') projectId?: string,
    @Query('status') status?: string,
  ): Promise<{ allocations: Allocation[] }> {
    const allocations = await this.allocationService.findAll({ employeeId, projectId, status });
    return { allocations };
  }

  @Get(':id')
  @RequirePermissions('allocation.read')
  async findOne(@Param('id') id: string): Promise<Allocation> {
    return this.allocationService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('allocation.create')
  @AuditAction('ALLOCATION_CREATE', { entityType: 'Allocation' })
  async create(@Body() dto: CreateAllocationDto): Promise<Allocation> {
    return this.allocationService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('allocation.update')
  @AuditAction('ALLOCATION_UPDATE', { entityType: 'Allocation' })
  async update(@Param('id') id: string, @Body() dto: UpdateAllocationDto): Promise<Allocation> {
    return this.allocationService.update(id, dto);
  }
}
