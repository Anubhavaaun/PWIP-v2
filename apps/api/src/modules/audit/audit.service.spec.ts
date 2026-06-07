import { AuditLog } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';

/**
 * AuditService — unit tests
 * =============================================================================
 * Exercises the three named capabilities against a mocked `AuditRepository`
 * (no live database — see the Phase 0.2-0.4 environment notes on PostgreSQL
 * availability, which apply identically here). This is the authoritative
 * proof, for the Phase 0.5 validation checklist, that:
 *   - "Audit creation works"   (`record`)
 *   - "Audit retrieval works"  (`getRecentActivity`)
 *   - "Timeline retrieval works" (`getEntityTimeline`)
 * =============================================================================
 */
describe('AuditService', () => {
  let service: AuditService;
  let repository: { create: jest.Mock; findByEntity: jest.Mock; findRecent: jest.Mock };

  const RECORDED: AuditLog = {
    id: 'audit-1',
    entityType: 'Project',
    entityId: 'project-1',
    action: 'PROJECT_UPDATE',
    actorUserId: 'user-1',
    actorUsername: 'admin.dev',
    timestamp: new Date('2026-06-01T00:00:00.000Z'),
    metadataJson: null,
  };

  beforeEach(async () => {
    repository = {
      create: jest.fn().mockResolvedValue(RECORDED),
      findByEntity: jest.fn(),
      findRecent: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [AuditService, { provide: AuditRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(AuditService);
  });

  describe('record', () => {
    it('creates an audit record, denormalizing the actor identity onto it ("audit creation works")', async () => {
      await expect(
        service.record({
          entityType: 'Project',
          entityId: 'project-1',
          action: 'PROJECT_UPDATE',
          actor: { id: 'user-1', username: 'admin.dev' },
          metadata: { field: 'status' },
        }),
      ).resolves.toEqual(RECORDED);

      expect(repository.create).toHaveBeenCalledWith({
        entityType: 'Project',
        entityId: 'project-1',
        action: 'PROJECT_UPDATE',
        actorUserId: 'user-1',
        actorUsername: 'admin.dev',
        metadataJson: { field: 'status' },
      });
    });

    it('records system-initiated events (no actor) with null actor identity, never throwing for the missing actor', async () => {
      await service.record({
        entityType: 'FeatureFlag',
        entityId: 'flag-1',
        action: 'FLAG_AUTO_DISABLED',
      });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: null, actorUsername: null }),
      );
    });
  });

  describe('getEntityTimeline', () => {
    it('delegates to the repository\'s findByEntity, returning the full oldest-first history ("timeline retrieval works")', async () => {
      const entries = [
        { id: 'audit-1', action: 'TRANSFER_INITIATED' },
        { id: 'audit-2', action: 'TRANSFER_APPROVED' },
      ];
      repository.findByEntity.mockResolvedValue(entries);

      await expect(service.getEntityTimeline('Transfer', 'transfer-1')).resolves.toEqual(entries);
      expect(repository.findByEntity).toHaveBeenCalledWith('Transfer', 'transfer-1');
    });
  });

  describe('getRecentActivity', () => {
    it('delegates to the repository\'s findRecent with the default limit when none is given ("audit retrieval works")', async () => {
      repository.findRecent.mockResolvedValue([]);

      await service.getRecentActivity();

      expect(repository.findRecent).toHaveBeenCalledWith(50);
    });

    it('passes an in-range limit straight through', async () => {
      repository.findRecent.mockResolvedValue([]);

      await service.getRecentActivity(10);

      expect(repository.findRecent).toHaveBeenCalledWith(10);
    });

    it('clamps an over-large limit to the 200-record cap (denial-of-service guard)', async () => {
      repository.findRecent.mockResolvedValue([]);

      await service.getRecentActivity(10_000);

      expect(repository.findRecent).toHaveBeenCalledWith(200);
    });

    it('clamps a non-positive limit up to 1 (never queries for zero or negative records)', async () => {
      repository.findRecent.mockResolvedValue([]);

      await service.getRecentActivity(-5);

      expect(repository.findRecent).toHaveBeenCalledWith(1);
    });
  });
});
