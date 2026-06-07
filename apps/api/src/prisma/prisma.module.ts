import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * PrismaModule
 * =============================================================================
 * Marked `@Global()` so that every feature module (Auth today; every future
 * PWIP business module) can inject `PrismaService` without re-importing this
 * module — there is exactly one Prisma connection pool for the whole API
 * process, registered once in `AppModule`.
 * =============================================================================
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
