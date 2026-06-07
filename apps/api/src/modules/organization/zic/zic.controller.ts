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
import { ZIC } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { CreateZicDto, UpdateZicDto } from './dto/zic.dto';
import { ZicService } from './zic.service';

/**
 * ZicController
 * =============================================================================
 *   GET    /organization/zics                — list (?includeInactive=true&sbgId=...)
 *   GET    /organization/zics/:id            — single record
 *   POST   /organization/zics                — create                       (zic.create)
 *   PATCH  /organization/zics/:id            — update                       (zic.update)
 *   POST   /organization/zics/:id/deactivate — soft-delete                  (zic.delete)
 *   POST   /organization/zics/:id/reactivate — reverse a soft-delete        (zic.update)
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 * =============================================================================
 */
@Controller('organization/zics')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ZicController {
  constructor(private readonly zicService: ZicService) {}

  @Get()
  @RequirePermissions('zic.read')
  async findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('sbgId') sbgId?: string,
  ): Promise<{ zics: ZIC[] }> {
    const zics = await this.zicService.findAll({ includeInactive: includeInactive === 'true', sbgId });
    return { zics };
  }

  @Get(':id')
  @RequirePermissions('zic.read')
  async findOne(@Param('id') id: string): Promise<ZIC> {
    return this.zicService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('zic.create')
  async create(@Body() dto: CreateZicDto): Promise<ZIC> {
    return this.zicService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('zic.update')
  async update(@Param('id') id: string, @Body() dto: UpdateZicDto): Promise<ZIC> {
    return this.zicService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('zic.delete')
  async deactivate(@Param('id') id: string): Promise<ZIC> {
    return this.zicService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('zic.update')
  async reactivate(@Param('id') id: string): Promise<ZIC> {
    return this.zicService.reactivate(id);
  }
}
