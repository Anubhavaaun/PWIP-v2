import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';

import { SbgController } from './sbg/sbg.controller';
import { SbgRepository } from './sbg/sbg.repository';
import { SbgService } from './sbg/sbg.service';

import { ZicController } from './zic/zic.controller';
import { ZicRepository } from './zic/zic.repository';
import { ZicService } from './zic/zic.service';

import { EmployeePoolController } from './employee-pool/employee-pool.controller';
import { EmployeePoolRepository } from './employee-pool/employee-pool.repository';
import { EmployeePoolService } from './employee-pool/employee-pool.service';

import { GradeMasterController } from './grade-master/grade-master.controller';
import { GradeMasterRepository } from './grade-master/grade-master.repository';
import { GradeMasterService } from './grade-master/grade-master.service';

import { EmployeeController } from './employee/employee.controller';
import { EmployeeRepository } from './employee/employee.repository';
import { EmployeeService } from './employee/employee.service';

import { ProjectController } from './project/project.controller';
import { ProjectRepository } from './project/project.repository';
import { ProjectService } from './project/project.service';

import { AllocationController } from './allocation/allocation.controller';
import { AllocationRepository } from './allocation/allocation.repository';
import { AllocationService } from './allocation/allocation.service';

/**
 * OrganizationModule
 * =============================================================================
 * Wires together every Phase 1.2 "Organization Backbone Services" entity —
 * SBG, ZIC, EmployeePool, GradeMaster, Employee, Project, Allocation — each
 * as its own Repository → Service → Controller triad (see every entity's
 * own files for the conventions this module simply assembles).
 *
 * Cross-entity wiring: several services depend on a SIBLING entity's
 * repository to perform FK-existence pre-checks (the same "friendly error
 * before DB constraint" pattern established by `ZicService`'s `sbgId` check):
 *   - ZicService          → SbgRepository           (sbgId)
 *   - EmployeePoolService → ZicRepository           (zicId, nullable)
 *   - EmployeeService     → EmployeePoolRepository, GradeMasterRepository (poolId, gradeId)
 *   - ProjectService      → ZicRepository           (zicId)
 *   - AllocationService   → EmployeeRepository, ProjectRepository (employeeId, projectId)
 * Declaring every repository as a provider of this single module — rather
 * than splitting into seven sub-modules with cross-imports/exports — is what
 * makes that wiring trivial: Nest's DI container resolves every dependency
 * from one shared provider set, with no export ceremony between siblings
 * that, organizationally, are one cohesive domain anyway (`SBG ──< ZIC ──<
 * Project` / `EmployeePool ──< Employee ──< Allocation`).
 *
 * Imports:
 *   - `AuthModule`  — for `JwtAuthGuard`/`PermissionsGuard`/`@RequirePermissions`,
 *                     gating every controller's routes (see `SbgController`'s header).
 *   - `AuditModule` — for `@AuditAction(...)` + the globally-registered
 *                     `AuditInterceptor` that records "Employee/Project/Allocation
 *                     Created/Updated" automatically (see `EmployeeController`'s header).
 *                     `AuditModule` already exports what `@AuditAction(...)`-decorated
 *                     controllers need; importing it here keeps that dependency explicit
 *                     rather than relying on the interceptor's global registration alone.
 *
 * `PrismaService` is available via the global `PrismaModule` (registered once
 * in `AppModule`) — no need to re-import it, exactly as `AuditModule` notes.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [
    SbgController,
    ZicController,
    EmployeePoolController,
    GradeMasterController,
    EmployeeController,
    ProjectController,
    AllocationController,
  ],
  providers: [
    SbgRepository,
    SbgService,
    ZicRepository,
    ZicService,
    EmployeePoolRepository,
    EmployeePoolService,
    GradeMasterRepository,
    GradeMasterService,
    EmployeeRepository,
    EmployeeService,
    ProjectRepository,
    ProjectService,
    AllocationRepository,
    AllocationService,
  ],
})
export class OrganizationModule {}
