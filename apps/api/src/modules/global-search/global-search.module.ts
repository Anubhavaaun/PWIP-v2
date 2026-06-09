import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GlobalSearchController } from './global-search.controller';
import { GlobalSearchRepository } from './global-search.repository';
import { GlobalSearchService } from './global-search.service';

@Module({
  imports: [AuthModule],
  controllers: [GlobalSearchController],
  providers: [GlobalSearchRepository, GlobalSearchService],
  exports: [GlobalSearchService],
})
export class GlobalSearchModule {}
