import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RecruiterService } from './recruiter.service';
import { RecruiterController } from './recruiter.controller';
import { RecruiterEntity } from './recruiter.entity';

@Module({
  imports: [TypeOrmModule.forFeature([RecruiterEntity])],
  controllers: [RecruiterController],
  providers: [RecruiterService],
})
export class RecruiterModule {}
