import { Module } from '@nestjs/common';
import { AuditModule } from '../modules/audit/audit.module';
import { AuthModule } from '../modules/auth/auth.module';
import { FeatureFlagsModule } from '../modules/feature-flags/feature-flags.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [PrismaModule, AuthModule, FeatureFlagsModule, AuditModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
