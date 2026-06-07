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
import { SBG } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { CreateSbgDto, UpdateSbgDto } from './dto/sbg.dto';
import { SbgService } from './sbg.service';

/**
 * SbgController
 * =============================================================================
 *   GET    /organization/sbgs            — list (supports ?includeInactive=true)
 *   GET    /organization/sbgs/:id        — single record
 *   POST   /organization/sbgs            — create                      (sbg.create)
 *   PATCH  /organization/sbgs/:id        — update name/description/isActive (sbg.update)
 *   POST   /organization/sbgs/:id/deactivate — soft-delete             (sbg.delete)
 *   POST   /organization/sbgs/:id/reactivate — reverse a soft-delete   (sbg.update)
 *
 * Every route sits behind `@UseGuards(JwtAuthGuard, PermissionsGuard)` plus a
 * `@RequirePermissions(...)` declaration — the same authn-then-authz chain
 * every permission-gated route in this codebase uses (see `PermissionsGuard`'s
 * header comment). `sbg.read/create/update/delete` are new catalogue entries
 * (see the seed's `PERMISSION_CATALOGUE` — extended for Phase 1.2 alongside
 * `zic`/`employee_pool`/`grade_master`/`allocation`, mirroring the
 * `project`/`employee` resources the Phase 0.3 catalogue already anticipated).
 * =============================================================================
 */
@Controller('organization/sbgs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SbgController {
  constructor(private readonly sbgService: SbgService) {}

  @Get()
  @RequirePermissions('sbg.read')
  async findAll(@Query('includeInactive') includeInactive?: string): Promise<{ sbgs: SBG[] }> {
    const sbgs = await this.sbgService.findAll(includeInactive === 'true');
    return { sbgs };
  }

  @Get(':id')
  @RequirePermissions('sbg.read')
  async findOne(@Param('id') id: string): Promise<SBG> {
    return this.sbgService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('sbg.create')
  async create(@Body() dto: CreateSbgDto): Promise<SBG> {
    return this.sbgService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('sbg.update')
  async update(@Param('id') id: string, @Body() dto: UpdateSbgDto): Promise<SBG> {
    return this.sbgService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('sbg.delete')
  async deactivate(@Param('id') id: string): Promise<SBG> {
    return this.sbgService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('sbg.update')
  async reactivate(@Param('id') id: string): Promise<SBG> {
    return this.sbgService.reactivate(id);
  }
}
