import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { FollowupEntity } from '../followups/followup.entity';
import { RecruiterResponseEntity } from '../recruiter-responses/recruiter-response.entity';
import { NextActionsController } from './next-actions.controller';
import { NextActionsService } from './next-actions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApplicationEntity,
      FollowupEntity,
      RecruiterResponseEntity,
    ]),
  ],
  controllers: [NextActionsController],
  providers: [NextActionsService],
  exports: [NextActionsService],
})
export class NextActionsModule {}
