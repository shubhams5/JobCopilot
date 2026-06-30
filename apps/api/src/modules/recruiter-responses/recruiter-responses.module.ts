import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { SentEmailEntity } from '../email/sent-email.entity';
import { RecruiterResponseEntity } from './recruiter-response.entity';
import { RecruiterResponsesController } from './recruiter-responses.controller';
import { RecruiterResponsesService } from './recruiter-responses.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RecruiterResponseEntity,
      ApplicationEntity,
      RecruiterEntity,
      SentEmailEntity,
    ]),
  ],
  controllers: [RecruiterResponsesController],
  providers: [RecruiterResponsesService],
  exports: [RecruiterResponsesService],
})
export class RecruiterResponsesModule {}
