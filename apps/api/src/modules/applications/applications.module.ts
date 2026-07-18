import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsService } from './applications.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationEntity } from './application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { FollowupsModule } from '../followups/followups.module';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApplicationEntity,
      RecruiterEntity,
      EmailTemplateEntity,
    ]),
    FollowupsModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
