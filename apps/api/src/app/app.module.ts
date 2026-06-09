import { Module } from '@nestjs/common';
import { AuditModule } from '../modules/audit/audit.module';
import { AuthModule } from '../modules/auth/auth.module';
import { CalculatedMetricsModule } from '../modules/calculated-metrics/calculated-metrics.module';
import { ExecutiveIntelligenceModule } from '../modules/executive-intelligence/executive-intelligence.module';
import { ExecutiveReportingModule } from '../modules/executive-reporting/executive-reporting.module';
import { FeatureFlagsModule } from '../modules/feature-flags/feature-flags.module';
import { GlobalSearchModule } from '../modules/global-search/global-search.module';
import { OrganizationModule } from '../modules/organization/organization.module';
import { OrganizationQueryModule } from '../modules/organization-query/organization-query.module';
import { ProjectIntelligenceQueryModule } from '../modules/project-intelligence-query/project-intelligence-query.module';
import { ResourceAllocationModule } from '../modules/resource-allocation/resource-allocation.module';
import { ResourceGapModule } from '../modules/resource-gap/resource-gap.module';
import { ResourcePlanningModule } from '../modules/resource-planning/resource-planning.module';
import { TransferIntelligenceQueryModule } from '../modules/transfer-intelligence-query/transfer-intelligence-query.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    FeatureFlagsModule,
    AuditModule,
    OrganizationModule,
    OrganizationQueryModule,
    CalculatedMetricsModule,
    ProjectIntelligenceQueryModule,
    TransferIntelligenceQueryModule,
    ResourceAllocationModule,
    ResourceGapModule,
    ResourcePlanningModule,
    ExecutiveIntelligenceModule,
    ExecutiveReportingModule,
    GlobalSearchModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
