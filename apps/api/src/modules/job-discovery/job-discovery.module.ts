import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FitScoringModule } from '../fit-scoring/fit-scoring.module';
import { ImapJobAlertService } from './imap-job-alert.service';
import { JobDiscoveryService } from './job-discovery.service';
import { JobLeadEntity } from './job-lead.entity';
import { JobLeadsController } from './job-leads.controller';
import { JobLeadsService } from './job-leads.service';
import { ProcessedAlertEmailEntity } from './processed-alert-email.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([JobLeadEntity, ProcessedAlertEmailEntity]),
    FitScoringModule,
  ],
  controllers: [JobLeadsController],
  providers: [JobLeadsService, ImapJobAlertService, JobDiscoveryService],
  exports: [JobLeadsService, JobDiscoveryService],
})
export class JobDiscoveryModule {}
