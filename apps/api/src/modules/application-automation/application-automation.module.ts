import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplySessionsModule } from '../apply-sessions/apply-sessions.module';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { ApplicationAutomationController } from './application-automation.controller';
import { ApplicationAutomationService } from './application-automation.service';
import { AutomationRunEntity } from './automation-run.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([AutomationRunEntity, JobLeadEntity]),
    ApplySessionsModule,
  ],
  controllers: [ApplicationAutomationController],
  providers: [ApplicationAutomationService],
})
export class ApplicationAutomationModule {}
