import { Injectable } from '@nestjs/common';
import { Prisma, Project, ProjectStatusTransition } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Parameters for `recordStatusTransition` — the exact denormalized shape
 * `ProjectStatusTransition` carries (see its doc-comment): `fromStatus`/
 * `toStatus`/`projectId` describe the move; `actorUserId`/`actorUsername`
 * are captured TOGETHER, frozen at write-time, deliberately independent of
 * `User.id`'s mutability — "a permanent governance record" that must not
 * silently rewrite itself if the actor is later renamed/deactivated.
 */
export interface RecordStatusTransitionParams {
  projectId: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string;
  actorUsername: string;
  reason?: string | null;
}

/**
 * ProjectRepository
 * =============================================================================
 * Thin Prisma data-access layer for `Project`. Shape mirrors `ZicRepository`
 * (a `code`-unique entity with one required parent FK) — see that file's
 * header for the established rationale.
 *
 * `recordStatusTransition` is the Phase 2.3 addition: a thin `create` against
 * `project_status_transitions` — the table Phase 2.1 migrated, indexed, and
 * FK'd to `Project` specifically so "`ProjectLifecycleService` (Phase 2.3)
 * will own" populating it (see `ProjectStatusTransition`'s doc-comment,
 * verbatim). `ProjectService.transition(...)` calls this immediately after
 * `WorkflowService.executeTransition(...)` succeeds — turning a table that
 * Phase 2.1 designed, migrated, and left intentionally empty into the
 * permanent, append-only governance trail it was always meant to become,
 * the moment this phase finally has a controlled transition path to feed it
 * from. Exactly mirrors how `findByProjectIdAndSequence` exists because its
 * service needs exactly the one query none of its siblings do.
 * =============================================================================
 */
@Injectable()
export class ProjectRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ProjectCreateInput): Promise<Project> {
    return this.prisma.project.create({ data });
  }

  async findById(id: string): Promise<Project | null> {
    return this.prisma.project.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<Project | null> {
    return this.prisma.project.findUnique({ where: { code } });
  }

  async findMany(
    options: { includeInactive?: boolean; zicId?: string; status?: string } = {},
  ): Promise<Project[]> {
    return this.prisma.project.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.zicId ? { zicId: options.zicId } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: { code: 'asc' },
    });
  }

  async update(id: string, data: Prisma.ProjectUpdateInput): Promise<Project> {
    return this.prisma.project.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<Project> {
    return this.prisma.project.update({ where: { id }, data: { isActive } });
  }

  async recordStatusTransition(params: RecordStatusTransitionParams): Promise<ProjectStatusTransition> {
    return this.prisma.projectStatusTransition.create({
      data: {
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
        actorUserId: params.actorUserId,
        actorUsername: params.actorUsername,
        reason: params.reason ?? null,
        project: { connect: { id: params.projectId } },
      },
    });
  }
}
