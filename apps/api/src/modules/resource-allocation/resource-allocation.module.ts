import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ResourceAllocationController } from './resource-allocation.controller';
import { ResourceAllocationRepository } from './resource-allocation.repository';
import { ResourceAllocationService } from './resource-allocation.service';

@Module({
  imports: [AuthModule],
  controllers: [ResourceAllocationController],
  providers: [ResourceAllocationRepository, ResourceAllocationService],
  exports: [ResourceAllocationService],
})
export class ResourceAllocationModule {}
