import { Module } from '@nestjs/common';
import { WorkflowService } from './workflow.service';

/**
 * WorkflowModule
 * =============================================================================
 * Wires up the Phase 2.3 **Lifecycle Workflow Engine**: a single, stateless,
 * dependency-free `WorkflowService` (see its header for the full design
 * rationale), exported so any feature module can drive entity lifecycles
 * through it — `OrganizationModule` is its first consumer (`ProjectService`/
 * `ProjectFinancialService`/`ProjectMilestoneService` each inject it for
 * their new `transition(...)` methods), but nothing here ties it to that
 * module specifically.
 *
 * This module's existence — alongside the `workflow.service.ts`/
 * `workflow.service.spec.ts` the brief named explicitly — mirrors
 * `AuditModule`/`AuthModule`: every TOP-LEVEL feature module in this codebase
 * (siblings under `apps/api/src/modules/`, as `workflow/` now is) owns its
 * own `<name>.module.ts`, providing the standard `imports`/`exports` seam
 * Nest's DI container needs to wire it into any consumer — unlike
 * `project-financial`/`project-milestone`, which are SUB-resources wired
 * directly into `OrganizationModule`'s arrays because they have no
 * consumers outside it. `WorkflowService` is explicitly the opposite shape:
 * generic, reusable, and meant to be reached from anywhere.
 *
 * No imports — `WorkflowService` has no dependencies of its own (see its
 * header: "no repository, no Prisma, no constructor injection of anything
 * at all"). No controller — the engine is consumed by other services, not
 * exposed directly over HTTP; every `POST .../:id/transition` route lives on
 * the entity's OWN controller (`ProjectController`/`ProjectFinancialController`/
 * `ProjectMilestoneController`), gated by that entity's own permissions,
 * exactly as the brief's §5–§8 direct.
 * =============================================================================
 */
@Module({
  providers: [WorkflowService],
  exports: [WorkflowService],
})
export class WorkflowModule {}
