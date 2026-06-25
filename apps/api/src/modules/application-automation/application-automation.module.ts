import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { ApplicationAutomationController } from './application-automation.controller';
import { ApplicationAutomationService } from './application-automation.service';
import { AutomationRunEntity } from './automation-run.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AutomationRunEntity,
      JobLeadEntity,
      ApplicationEntity,
    ]),
  ],
  controllers: [ApplicationAutomationController],
  providers: [ApplicationAutomationService],
})
export class ApplicationAutomationModule {}
