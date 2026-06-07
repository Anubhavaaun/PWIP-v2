import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { WorkflowModule } from '../workflow/workflow.module';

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

import { ProjectFinancialController } from './project-financial/project-financial.controller';
import { ProjectFinancialRepository } from './project-financial/project-financial.repository';
import { ProjectFinancialService } from './project-financial/project-financial.service';

import { ProjectMilestoneController } from './project-milestone/project-milestone.controller';
import { ProjectMilestoneRepository } from './project-milestone/project-milestone.repository';
import { ProjectMilestoneService } from './project-milestone/project-milestone.service';

/**
 * OrganizationModule
 * =============================================================================
 * Wires together every Phase 1.2 "Organization Backbone Services" entity —
 * SBG, ZIC, EmployeePool, GradeMaster, Employee, Project, Allocation — PLUS
 * the Phase 2.2 "Project & Financial Core: Backend Services & API" entities —
 * ProjectFinancial, ProjectMilestone — each as its own Repository → Service →
 * Controller triad (see every entity's own files for the conventions this
 * module simply assembles).
 *
 * Cross-entity wiring: several services depend on a SIBLING entity's
 * repository to perform FK-existence pre-checks (the same "friendly error
 * before DB constraint" pattern established by `ZicService`'s `sbgId` check):
 *   - ZicService            → SbgRepository           (sbgId)
 *   - EmployeePoolService   → ZicRepository           (zicId, nullable)
 *   - EmployeeService       → EmployeePoolRepository, GradeMasterRepository (poolId, gradeId)
 *   - ProjectService        → ZicRepository           (zicId)
 *   - AllocationService     → EmployeeRepository, ProjectRepository (employeeId, projectId)
 *   - ProjectFinancialService → ProjectRepository      (projectId, 1:1)
 *   - ProjectMilestoneService → ProjectRepository      (projectId)
 * Declaring every repository as a provider of this single module — rather
 * than splitting into nine sub-modules with cross-imports/exports — is what
 * makes that wiring trivial: Nest's DI container resolves every dependency
 * from one shared provider set, with no export ceremony between siblings
 * that, organizationally, are one cohesive domain anyway (`SBG ──< ZIC ──<
 * Project` / `EmployeePool ──< Employee ──< Allocation` / `Project ──<
 * {ProjectFinancial, ProjectMilestone}`).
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
 *                     Phase 2.3 additionally injects its exported `AuditService` DIRECTLY
 *                     into `ProjectService`/`ProjectFinancialService`/`ProjectMilestoneService`
 *                     for `transition(...)`'s `{ fromStatus, toStatus }`-metadata audit
 *                     entries — see `ProjectService.transition`'s header for why that,
 *                     not `@AuditAction(...)`, is the right tool for that one case.
 *   - `WorkflowModule` — the Phase 2.3 "Lifecycle Workflow Engine": exports the
 *                     single, generic, stateless `WorkflowService` that
 *                     `ProjectService`/`ProjectFinancialService`/`ProjectMilestoneService`
 *                     each inject for their new `transition(...)` methods — the
 *                     ONE validated path "all status changes... flow through"
 *                     (see `WorkflowService`'s header for the full design).
 *
 * `PrismaService` is available via the global `PrismaModule` (registered once
 * in `AppModule`) — no need to re-import it, exactly as `AuditModule` notes.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, AuditModule, WorkflowModule],
  controllers: [
    SbgController,
    ZicController,
    EmployeePoolController,
    GradeMasterController,
    EmployeeController,
    ProjectController,
    AllocationController,
    ProjectFinancialController,
    ProjectMilestoneController,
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
    ProjectFinancialRepository,
    ProjectFinancialService,
    ProjectMilestoneRepository,
    ProjectMilestoneService,
  ],
  /**
   * Phase 2.4 addition — `ProjectRepository`/`ProjectMilestoneRepository`
   * exported (and ONLY these two — every other provider here remains
   * module-internal) so the new sibling `CalculatedMetricsModule` can inject
   * them directly, exactly the way it injects `AuditService` from
   * `AuditModule` or `WorkflowService` from `WorkflowModule`. This is the
   * cross-MODULE incarnation of the same "inject a sibling's repository for
   * an FK/data pre-check" pattern this file's header already documents
   * WITHIN `OrganizationModule` (`AllocationService → EmployeeRepository,
   * ProjectRepository`, etc.) — `CalculatedMetricsService` needs
   * `ProjectRepository.findById` for its existence check and
   * `ProjectMilestoneRepository.findMany` for the data it aggregates, and
   * re-providing fresh instances of either in the new module would create
   * two separate DI-managed wrappers around the same `PrismaService` table
   * for no benefit — exporting the existing ones is the one-class-of-truth
   * choice.
   */
  exports: [ProjectRepository, ProjectMilestoneRepository],
})
export class OrganizationModule {}
