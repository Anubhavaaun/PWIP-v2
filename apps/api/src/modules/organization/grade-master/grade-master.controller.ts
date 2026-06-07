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
import { GradeMaster } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { CreateGradeMasterDto, UpdateGradeMasterDto } from './dto/grade-master.dto';
import { GradeMasterService } from './grade-master.service';

/**
 * GradeMasterController
 * =============================================================================
 *   GET    /organization/grade-masters                — list, ordered by `sequence`
 *   GET    /organization/grade-masters/:id            — single record
 *   POST   /organization/grade-masters                — create               (grade_master.create)
 *   PATCH  /organization/grade-masters/:id            — update               (grade_master.update)
 *   POST   /organization/grade-masters/:id/deactivate — soft-delete          (grade_master.delete)
 *   POST   /organization/grade-masters/:id/reactivate — reverse a soft-delete (grade_master.update)
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 * =============================================================================
 */
@Controller('organization/grade-masters')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class GradeMasterController {
  constructor(private readonly gradeMasterService: GradeMasterService) {}

  @Get()
  @RequirePermissions('grade_master.read')
  async findAll(@Query('includeInactive') includeInactive?: string): Promise<{ gradeMasters: GradeMaster[] }> {
    const gradeMasters = await this.gradeMasterService.findAll(includeInactive === 'true');
    return { gradeMasters };
  }

  @Get(':id')
  @RequirePermissions('grade_master.read')
  async findOne(@Param('id') id: string): Promise<GradeMaster> {
    return this.gradeMasterService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('grade_master.create')
  async create(@Body() dto: CreateGradeMasterDto): Promise<GradeMaster> {
    return this.gradeMasterService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('grade_master.update')
  async update(@Param('id') id: string, @Body() dto: UpdateGradeMasterDto): Promise<GradeMaster> {
    return this.gradeMasterService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('grade_master.delete')
  async deactivate(@Param('id') id: string): Promise<GradeMaster> {
    return this.gradeMasterService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('grade_master.update')
  async reactivate(@Param('id') id: string): Promise<GradeMaster> {
    return this.gradeMasterService.reactivate(id);
  }
}
