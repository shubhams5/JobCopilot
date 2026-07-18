import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FitScoringModule } from '../fit-scoring/fit-scoring.module';
import { JobDiscoveryService } from './job-discovery.service';
import { JobLeadEntity } from './job-lead.entity';
import { JobLeadsController } from './job-leads.controller';
import { JobLeadsService } from './job-leads.service';

@Module({
  imports: [TypeOrmModule.forFeature([JobLeadEntity]), FitScoringModule],
  controllers: [JobLeadsController],
  providers: [JobLeadsService, JobDiscoveryService],
  exports: [JobLeadsService],
})
export class JobDiscoveryModule {}
