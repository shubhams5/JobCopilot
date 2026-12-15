import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FollowupsController } from './followups.controller';
import { FollowupsService } from './followups.service';
import { FollowupsAutomationService } from './followups-automation.service';
import { FollowupEntity } from './followup.entity';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { EmailDeliveryModule } from '../email/email-delivery.module';

/**
 * @deprecated Legacy follow-up scheduler kept because ApplicationsModule supports
 * optional `autoFollowup` creation on POST /applications. Use the `dueDate` field
 * and `dueToday` filter on Applications for lightweight reminders instead.
 */
@Module({
  imports: [
    EmailDeliveryModule,
    TypeOrmModule.forFeature([
      FollowupEntity,
      ApplicationEntity,
      EmailTemplateEntity,
    ]),
  ],
  controllers: [FollowupsController],
  providers: [FollowupsService, FollowupsAutomationService],
  exports: [FollowupsService],
})
export class FollowupsModule {}
