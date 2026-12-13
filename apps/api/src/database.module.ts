import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { ApplicationEntity } from './modules/applications/application.entity';
import { RecruiterEntity } from './modules/recruiter/recruiter.entity';
import { EmailTemplateEntity } from './modules/email-templates/email-template.entity';
import { FollowupEntity } from './modules/followups/followup.entity';
import { SentEmailEntity } from './modules/email/sent-email.entity';
import { FitScoreEntity } from './modules/fit-scoring/fit-score.entity';
import { JobLeadEntity } from './modules/job-discovery/job-lead.entity';
import { ProcessedAlertEmailEntity } from './modules/job-discovery/processed-alert-email.entity';
import { AutomationRunEntity } from './modules/application-automation/automation-run.entity';
import { RecruiterResponseEntity } from './modules/recruiter-responses/recruiter-response.entity';
import { ApplySessionEntity } from './modules/apply-sessions/apply-session.entity';
import { ApplySessionItemEntity } from './modules/apply-sessions/apply-session-item.entity';
import { CandidateProfileEntity } from './modules/candidate-profile/candidate-profile.entity';
import { CandidateMemoryEntity } from './modules/candidate-memory/candidate-memory.entity';
import { JdAnalysisEntity } from './modules/jd-analysis/jd-analysis.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_DATABASE,
      entities: [
        ApplicationEntity,
        RecruiterEntity,
        EmailTemplateEntity,
        FollowupEntity,
        SentEmailEntity,
        JobLeadEntity,
        ProcessedAlertEmailEntity,
        FitScoreEntity,
        AutomationRunEntity,
        RecruiterResponseEntity,
        ApplySessionEntity,
        ApplySessionItemEntity,
        CandidateProfileEntity,
        CandidateMemoryEntity,
        JdAnalysisEntity,
      ],
      synchronize:
        process.env.TYPEORM_SYNCHRONIZE === 'true' &&
        process.env.NODE_ENV !== 'production',
    }),
    TypeOrmModule.forFeature([
      ApplicationEntity,
      RecruiterEntity,
      EmailTemplateEntity,
      FollowupEntity,
      SentEmailEntity,
      JobLeadEntity,
      ProcessedAlertEmailEntity,
      FitScoreEntity,
      AutomationRunEntity,
      RecruiterResponseEntity,
      ApplySessionEntity,
      ApplySessionItemEntity,
      CandidateProfileEntity,
      CandidateMemoryEntity,
      JdAnalysisEntity,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
