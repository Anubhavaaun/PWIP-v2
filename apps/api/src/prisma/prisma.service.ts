import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

/**
 * PrismaService
 * =============================================================================
 * Thin NestJS wrapper around the generated Prisma Client.
 *
 * Connecting/disconnecting is tied to the Nest module lifecycle so that:
 *  - the database connection is established once, when the module starts, and
 *  - it is cleanly torn down on application shutdown (important for tests and
 *    graceful container restarts).
 *
 * Every module that needs database access (Auth, and every future PWIP
 * business module) injects this service rather than instantiating its own
 * PrismaClient — this keeps a single connection pool for the whole API.
 *
 * Prisma 7's "client" engine type ships without a query engine binary and
 * requires a driver adapter at construction time, so we build a `PrismaPg`
 * adapter from `DATABASE_URL` and pass it to `super()`.
 * =============================================================================
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Prisma Client connected to the database');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma Client disconnected from the database');
  }
}
