import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { ApplicationEntity } from './modules/applications/application.entity';
import { RecruiterEntity } from './modules/recruiter/recruiter.entity';
import { EmailTemplateEntity } from './modules/email-templates/email-template.entity';
import { FollowupEntity } from './modules/followups/followup.entity';
import { SentEmailEntity } from './modules/email/sent-email.entity';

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
      ],
      synchronize: true,
    }),
    TypeOrmModule.forFeature([
      ApplicationEntity,
      RecruiterEntity,
      EmailTemplateEntity,
      FollowupEntity,
      SentEmailEntity,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
