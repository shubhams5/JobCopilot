import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from '../applications/applications.module';
import { CandidateProfileModule } from '../candidate-profile/candidate-profile.module';
import { FitScoringModule } from '../fit-scoring/fit-scoring.module';
import { JobDiscoveryModule } from '../job-discovery/job-discovery.module';
import { ApplySessionEntity } from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { ApplySessionsController } from './apply-sessions.controller';
import { ApplySessionsService } from './apply-sessions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApplySessionEntity, ApplySessionItemEntity]),
    JobDiscoveryModule,
    FitScoringModule,
    ApplicationsModule,
    CandidateProfileModule,
  ],
  controllers: [ApplySessionsController],
  providers: [ApplySessionsService],
  exports: [ApplySessionsService],
})
export class ApplySessionsModule {}
