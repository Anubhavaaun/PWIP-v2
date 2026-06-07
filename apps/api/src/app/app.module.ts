import { Module } from '@nestjs/common';
import { AuthModule } from '../modules/auth/auth.module';
import { FeatureFlagsModule } from '../modules/feature-flags/feature-flags.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [PrismaModule, AuthModule, FeatureFlagsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
