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
import { Employee } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { EmployeeService } from './employee.service';

/**
 * EmployeeController
 * =============================================================================
 *   GET    /organization/employees                — list (?includeInactive&poolId&gradeId)
 *   GET    /organization/employees/:id            — single record
 *   POST   /organization/employees                — create               (employee.create)
 *   PATCH  /organization/employees/:id            — update               (employee.update)
 *   POST   /organization/employees/:id/deactivate — soft-delete          (employee.delete)
 *   POST   /organization/employees/:id/reactivate — reverse a soft-delete (employee.update)
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 *
 * AUDIT: `create`/`update` carry `@AuditAction('EMPLOYEE_CREATE'|'EMPLOYEE_UPDATE',
 * { entityType: 'Employee' })` — declarative, recorded automatically by the
 * globally-registered `AuditInterceptor` on success (see `audit-action.decorator.ts`'s
 * header for the full mechanism). This is precisely the spec's "Employee Created"/
 * "Employee Updated" requirement; naming follows the codebase's existing
 * `PROJECT_UPDATE`-style vocabulary (verb, not past participle — see
 * `audit.repository.spec.ts`/`audit-action.decorator.ts` for the established
 * `<ENTITY>_<VERB>` convention) rather than introducing a competing one.
 * =============================================================================
 */
@Controller('organization/employees')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EmployeeController {
  constructor(private readonly employeeService: EmployeeService) {}

  @Get()
  @RequirePermissions('employee.read')
  async findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('poolId') poolId?: string,
    @Query('gradeId') gradeId?: string,
  ): Promise<{ employees: Employee[] }> {
    const employees = await this.employeeService.findAll({
      includeInactive: includeInactive === 'true',
      poolId,
      gradeId,
    });
    return { employees };
  }

  @Get(':id')
  @RequirePermissions('employee.read')
  async findOne(@Param('id') id: string): Promise<Employee> {
    return this.employeeService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('employee.create')
  @AuditAction('EMPLOYEE_CREATE', { entityType: 'Employee' })
  async create(@Body() dto: CreateEmployeeDto): Promise<Employee> {
    return this.employeeService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('employee.update')
  @AuditAction('EMPLOYEE_UPDATE', { entityType: 'Employee' })
  async update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto): Promise<Employee> {
    return this.employeeService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('employee.delete')
  async deactivate(@Param('id') id: string): Promise<Employee> {
    return this.employeeService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('employee.update')
  async reactivate(@Param('id') id: string): Promise<Employee> {
    return this.employeeService.reactivate(id);
  }
}
