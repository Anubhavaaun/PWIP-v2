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
import { EmployeePool } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { CreateEmployeePoolDto, UpdateEmployeePoolDto } from './dto/employee-pool.dto';
import { EmployeePoolService } from './employee-pool.service';

/**
 * EmployeePoolController
 * =============================================================================
 *   GET    /organization/employee-pools                — list
 *            (?includeInactive=true&zicId=<id>|null  — `zicId=null` lists shared pools)
 *   GET    /organization/employee-pools/:id            — single record
 *   POST   /organization/employee-pools                — create               (employee_pool.create)
 *   PATCH  /organization/employee-pools/:id            — update               (employee_pool.update)
 *   POST   /organization/employee-pools/:id/deactivate — soft-delete          (employee_pool.delete)
 *   POST   /organization/employee-pools/:id/reactivate — reverse a soft-delete (employee_pool.update)
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 * =============================================================================
 */
@Controller('organization/employee-pools')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EmployeePoolController {
  constructor(private readonly employeePoolService: EmployeePoolService) {}

  @Get()
  @RequirePermissions('employee_pool.read')
  async findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('zicId') zicId?: string,
  ): Promise<{ employeePools: EmployeePool[] }> {
    const employeePools = await this.employeePoolService.findAll({
      includeInactive: includeInactive === 'true',
      zicId: zicId === 'null' ? null : zicId,
    });
    return { employeePools };
  }

  @Get(':id')
  @RequirePermissions('employee_pool.read')
  async findOne(@Param('id') id: string): Promise<EmployeePool> {
    return this.employeePoolService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('employee_pool.create')
  async create(@Body() dto: CreateEmployeePoolDto): Promise<EmployeePool> {
    return this.employeePoolService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('employee_pool.update')
  async update(@Param('id') id: string, @Body() dto: UpdateEmployeePoolDto): Promise<EmployeePool> {
    return this.employeePoolService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('employee_pool.delete')
  async deactivate(@Param('id') id: string): Promise<EmployeePool> {
    return this.employeePoolService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('employee_pool.update')
  async reactivate(@Param('id') id: string): Promise<EmployeePool> {
    return this.employeePoolService.reactivate(id);
  }
}
