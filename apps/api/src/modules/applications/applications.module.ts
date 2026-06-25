import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsService } from './applications.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationEntity } from './application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ApplicationEntity, RecruiterEntity])],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
})
export class ApplicationsModule {}
