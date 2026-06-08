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

import { TransferRequestController } from './transfer-request/transfer-request.controller';
import { TransferRequestRepository } from './transfer-request/transfer-request.repository';
import { TransferRequestService } from './transfer-request/transfer-request.service';

/**
 * OrganizationModule
 * =============================================================================
 * Wires together every Phase 1.2 "Organization Backbone Services" entity —
 * SBG, ZIC, EmployeePool, GradeMaster, Employee, Project, Allocation — PLUS
 * the Phase 2.2 "Project & Financial Core: Backend Services & API" entities —
 * ProjectFinancial, ProjectMilestone — PLUS the Phase 3.1 "Transfer Hub
 * Foundation" entity, TransferRequest — each as its own Repository → Service
 * → Controller triad (see every entity's own files for the conventions this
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
 *   - TransferRequestService  → EmployeeRepository, EmployeePoolRepository
 *                               (employeeId, sourcePoolId, destinationPoolId —
 *                               the SAME "inject a sibling's repository for an
 *                               existence/eligibility pre-check" shape
 *                               `AllocationService` established, applied to a
 *                               THIRD entity (`EmployeePool`) for the first time)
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
    TransferRequestController,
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
    TransferRequestRepository,
    TransferRequestService,
  ],
  /**
   * Phase 2.4 addition — `ProjectRepository`/`ProjectMilestoneRepository`
   * exported (originally, and ONLY these two) so the sibling
   * `CalculatedMetricsModule` can inject them directly, exactly the way it
   * injects `AuditService` from `AuditModule` or `WorkflowService` from
   * `WorkflowModule`. This is the cross-MODULE incarnation of the same
   * "inject a sibling's repository for an FK/data pre-check" pattern this
   * file's header already documents WITHIN `OrganizationModule`
   * (`AllocationService → EmployeeRepository, ProjectRepository`, etc.) —
   * `CalculatedMetricsService` needs `ProjectRepository.findById` for its
   * existence check and `ProjectMilestoneRepository.findMany` for the data it
   * aggregates, and re-providing fresh instances of either in the new module
   * would create two separate DI-managed wrappers around the same
   * `PrismaService` table for no benefit — exporting the existing ones is the
   * one-class-of-truth choice.
   *
   * Phase 2.5 addition — `ProjectService`/`ProjectFinancialService`/
   * `ProjectMilestoneService` exported alongside them, for the new sibling
   * `ProjectIntelligenceQueryModule`. Where Phase 2.4 needed REPOSITORIES
   * (raw data + an existence check it composes itself), Phase 2.5 needs
   * SERVICES — its entire design is "compose already-computed outputs, never
   * re-derive" (see `ProjectIntelligenceQueryService`'s header for the full
   * "reuse FinancialService/MilestoneService/StatusTransitionService/
   * CalculatedMetricsService outputs; do not duplicate variance/
   * schedule-stress/lifecycle/workflow logic" constraint this directly
   * enables): `ProjectFinancialService.findByProjectId` for the SAME
   * variance-enriched figure `ProjectFinancialController` returns,
   * `ProjectMilestoneService.findAll` for the SAME milestone list
   * `ProjectMilestoneController` returns, `ProjectService.getStatusTransitions`
   * for the lifecycle trail. Exporting the existing, fully-tested instances —
   * rather than re-providing fresh ones (impossible here regardless, since
   * each carries its own constructor dependencies) or reaching past them to
   * their repositories (which would force `ProjectIntelligenceQueryService`
   * to re-implement `withVariance`/`computeScheduleStress` itself, the EXACT
   * duplication the user's constraint forbids) — is the one-class-of-truth
   * choice, generalized from "repositories" to "services" as the unit of
   * reuse this phase's composition actually needs.
   *
   * Phase 3.2 addition — `TransferRequestRepository` exported alongside them,
   * for the new sibling `TransferIntelligenceQueryModule`. Its
   * `TransferIntelligenceQueryService.getEmployeeHistory` reuses
   * `findMany({ employeeId })` verbatim — per the Phase 3.2 spec's explicit
   * "Reuse Existing Logic: ...TransferRequestRepository" instruction (see
   * that service's header for exactly where "reuse the existing repository"
   * and "this layer needs its own bulk-shaped fetch" diverge). This is
   * REPOSITORY-level reuse — like Phase 2.4's `ProjectRepository`/
   * `ProjectMilestoneRepository` exports (raw data + an existence check the
   * importer composes itself), not Phase 2.5's SERVICE-level reuse — because
   * `TransferIntelligenceQueryService` needs none of `TransferRequestService`'s
   * MUTATION surface (`create`/`transition`), only the one read
   * `TransferRequestRepository` already performs exactly right. Same
   * one-class-of-truth choice, same shape, a fourth entity later.
   */
  exports: [
    ProjectRepository,
    ProjectMilestoneRepository,
    ProjectService,
    ProjectFinancialService,
    ProjectMilestoneService,
    TransferRequestRepository,
  ],
})
export class OrganizationModule {}
