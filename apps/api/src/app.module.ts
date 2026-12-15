import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ApiSecretGuard } from './common/api-secret.guard';
import { ApplicationsModule } from './modules/applications/applications.module';
import { AiModule } from './modules/ai/ai.module';
import { FollowupsModule } from './modules/followups/followups.module';
import { DatabaseModule } from './database.module';
import { JobDiscoveryModule } from './modules/job-discovery/job-discovery.module';
import { ApplySessionsModule } from './modules/apply-sessions/apply-sessions.module';
import { CandidateProfileModule } from './modules/candidate-profile/candidate-profile.module';
import { CandidateMemoryModule } from './modules/candidate-memory/candidate-memory.module';
import { JdAnalysisModule } from './modules/jd-analysis/jd-analysis.module';
import { ExtensionModule } from './modules/extension/extension.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    ApplicationsModule,
    AiModule,
    /** @deprecated Kept because ApplicationsModule still supports optional autoFollowup scheduling. */
    FollowupsModule,
    JobDiscoveryModule,
    ApplySessionsModule,
    CandidateProfileModule,
    CandidateMemoryModule,
    JdAnalysisModule,
    ExtensionModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ApiSecretGuard,
    },
  ],
})
export class AppModule {}
