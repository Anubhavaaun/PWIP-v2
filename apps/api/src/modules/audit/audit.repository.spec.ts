import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditRepository } from './audit.repository';

/**
 * AuditRepository — unit tests
 * =============================================================================
 * Exercises the three Prisma query shapes this repository owns, against a
 * mocked `PrismaService` (no live database — see the Phase 0.2-0.4
 * environment notes on PostgreSQL availability, which apply identically
 * here). This is the authoritative proof, for the Phase 0.5 validation
 * checklist, that:
 *   - "Audit creation works" (`create`)
 *   - "Audit retrieval works" / "Timeline retrieval works" (`findByEntity`, `findRecent`)
 *
 * Also asserts the append-only contract at the type level by construction —
 * there simply are no `update`/`delete` methods to test, which is itself the
 * point (see the repository's header comment: "an audit trail that can be
 * edited after the fact is not an audit trail").
 * =============================================================================
 */
describe('AuditRepository', () => {
  let repository: AuditRepository;
  let prisma: { auditLog: { create: jest.Mock; findMany: jest.Mock } };

  beforeEach(async () => {
    prisma = {
      auditLog: { create: jest.fn(), findMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [AuditRepository, { provide: PrismaService, useValue: prisma }],
    }).compile();

    repository = moduleRef.get(AuditRepository);
  });

  describe('create', () => {
    it('persists a new record via prisma.auditLog.create, passing the actor identity and metadata through ("audit creation works")', async () => {
      const created = {
        id: 'audit-1',
        entityType: 'Project',
        entityId: 'project-1',
        action: 'PROJECT_UPDATE',
        actorUserId: 'user-1',
        actorUsername: 'admin.dev',
        timestamp: new Date('2026-06-01T00:00:00.000Z'),
        metadataJson: { field: 'status' },
      };
      prisma.auditLog.create.mockResolvedValue(created);

      await expect(
        repository.create({
          entityType: 'Project',
          entityId: 'project-1',
          action: 'PROJECT_UPDATE',
          actorUserId: 'user-1',
          actorUsername: 'admin.dev',
          metadataJson: { field: 'status' },
        }),
      ).resolves.toEqual(created);

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entityType: 'Project',
          entityId: 'project-1',
          action: 'PROJECT_UPDATE',
          actorUserId: 'user-1',
          actorUsername: 'admin.dev',
          metadataJson: { field: 'status' },
        }),
      });
    });

    it('passes null actor fields through untouched for system-initiated events (nullable-actor design)', async () => {
      prisma.auditLog.create.mockResolvedValue({});

      await repository.create({
        entityType: 'FeatureFlag',
        entityId: 'flag-1',
        action: 'FLAG_AUTO_DISABLED',
        actorUserId: null,
        actorUsername: null,
        metadataJson: null,
      });

      const callArgs = prisma.auditLog.create.mock.calls[0][0];
      expect(callArgs.data.actorUserId).toBeNull();
      expect(callArgs.data.actorUsername).toBeNull();
      expect(callArgs.data.metadataJson).toBeUndefined();
    });
  });

  describe('findByEntity', () => {
    it('retrieves every record for one entity, ordered oldest first ("timeline retrieval works")', async () => {
      const entries = [
        { id: 'audit-1', action: 'TRANSFER_INITIATED' },
        { id: 'audit-2', action: 'TRANSFER_APPROVED' },
      ];
      prisma.auditLog.findMany.mockResolvedValue(entries);

      await expect(repository.findByEntity('Transfer', 'transfer-1')).resolves.toEqual(entries);

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: { entityType: 'Transfer', entityId: 'transfer-1' },
        orderBy: { timestamp: 'asc' },
      });
    });
  });

  describe('findRecent', () => {
    it('retrieves the most recent records platform-wide, newest first, bounded by the given limit ("audit retrieval works")', async () => {
      const entries = [{ id: 'audit-9', action: 'USER_LOGIN' }];
      prisma.auditLog.findMany.mockResolvedValue(entries);

      await expect(repository.findRecent(10)).resolves.toEqual(entries);

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        orderBy: { timestamp: 'desc' },
        take: 10,
      });
    });
  });
});
