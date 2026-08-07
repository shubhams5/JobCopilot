import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { ApplicationsModule } from '../applications/applications.module';
import { CandidateMemoryModule } from '../candidate-memory/candidate-memory.module';
import { FitScoringModule } from '../fit-scoring/fit-scoring.module';
import { JobDiscoveryModule } from '../job-discovery/job-discovery.module';
import { AiFieldMapperService } from './ai-field-mapper.service';
import { ApplyProgressHub } from './apply-progress.hub';
import { ApplySessionEntity } from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { ApplySessionsController } from './apply-sessions.controller';
import { ApplySessionsService } from './apply-sessions.service';
import { CoverLetterService } from './cover-letter.service';
import { ApplyBrowserContextService } from './form-engine/browser-context';
import { FormDetectorService } from './form-engine/form-detector.service';
import { FormFillerService } from './form-engine/form-filler.service';
import { ResumeSelectorService } from './resume-selector.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApplySessionEntity, ApplySessionItemEntity]),
    JobDiscoveryModule,
    FitScoringModule,
    ApplicationsModule,
    CandidateMemoryModule,
    AiModule,
  ],
  controllers: [ApplySessionsController],
  providers: [
    ApplySessionsService,
    FormDetectorService,
    FormFillerService,
    AiFieldMapperService,
    ResumeSelectorService,
    CoverLetterService,
    ApplyProgressHub,
    ApplyBrowserContextService,
  ],
  exports: [
    ApplySessionsService,
    AiFieldMapperService,
    CoverLetterService,
    ApplyProgressHub,
  ],
})
export class ApplySessionsModule {}
