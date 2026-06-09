import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { GlobalSearchService } from './global-search.service';
import { GroupedSearchResults } from './global-search.types';

/**
 * GlobalSearchController
 * =============================================================================
 *   GET /search?q=<term>   — Phase 6.1 cross-domain search
 *
 * Single endpoint, single permission: `organization-query.read`.
 * Rationale (mirrors `ExecutiveIntelligenceController`'s "composition gains
 * no new visibility" argument, documented there): every role that holds
 * `organization-query.read` in seed.ts is ALSO granted `transfer.read` and
 * `project.read` at the same time (lines 274-275, 287-288, 303-304, 318-319,
 * 327-328 of prisma/seed.ts) — no caller gains visibility into transfer or
 * project data they couldn't already reach through the dedicated endpoints.
 * One new permission would be warranted only if a search-only role existed;
 * it does not (and the spec says "Do not introduce new permissions unless
 * required").
 *
 * No audit — same rationale as `OrganizationQueryController`: this is
 * read-only; only writes are audited (see `EmployeeController`'s header).
 * =============================================================================
 */
@Controller('search')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class GlobalSearchController {
  constructor(private readonly globalSearchService: GlobalSearchService) {}

  @Get()
  @RequirePermissions('organization-query.read')
  async search(@Query('q') q = ''): Promise<GroupedSearchResults> {
    return this.globalSearchService.search(q);
  }
}
