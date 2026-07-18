import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CandidateProfileController } from './candidate-profile.controller';
import { CandidateProfileEntity } from './candidate-profile.entity';
import { CandidateProfileService } from './candidate-profile.service';

@Module({
  imports: [TypeOrmModule.forFeature([CandidateProfileEntity])],
  controllers: [CandidateProfileController],
  providers: [CandidateProfileService],
  exports: [CandidateProfileService],
})
export class CandidateProfileModule {}
