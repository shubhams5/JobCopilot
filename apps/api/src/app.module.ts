import { Module } from '@nestjs/common';
import { ApplicationsModule } from './modules/applications/applications.module';
import { RecruiterModule } from './modules/recruiter/recruiter.module';
import { EmailTemplatesModule } from './modules/email-templates/email-templates.module';
import { AiModule } from './modules/ai/ai.module';
import { FollowupsModule } from './modules/followups/followups.module';
import { DatabaseModule } from './database.module';
import { SentEmailsModule } from './modules/email/sent-emails.module';

@Module({
  imports: [
    DatabaseModule,
    ApplicationsModule,
    RecruiterModule,
    EmailTemplatesModule,
    AiModule,
    FollowupsModule,
    SentEmailsModule,
  ],
})
export class AppModule {}
