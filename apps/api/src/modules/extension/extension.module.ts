import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { CandidateMemoryModule } from '../candidate-memory/candidate-memory.module';
import { ApplicationsModule } from '../applications/applications.module';
import { ApplySessionsModule } from '../apply-sessions/apply-sessions.module';
import { ApplySessionEntity } from '../apply-sessions/apply-session.entity';
import { ApplySessionItemEntity } from '../apply-sessions/apply-session-item.entity';
import { JobDiscoveryModule } from '../job-discovery/job-discovery.module';
import { JdAnalysisModule } from '../jd-analysis/jd-analysis.module';
import { ExtensionController } from './extension.controller';
import { ExtensionService } from './extension.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApplySessionEntity, ApplySessionItemEntity]),
    AiModule,
    ApplicationsModule,
    CandidateMemoryModule,
    ApplySessionsModule,
    JobDiscoveryModule,
    JdAnalysisModule,
  ],
  controllers: [ExtensionController],
  providers: [ExtensionService],
})
export class ExtensionModule {}
