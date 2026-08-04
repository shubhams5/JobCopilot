import { Module } from '@nestjs/common';
import { CandidateMemoryModule } from '../candidate-memory/candidate-memory.module';
import { CandidateProfileController } from './candidate-profile.controller';
import { CandidateProfileService } from './candidate-profile.service';

@Module({
  imports: [CandidateMemoryModule],
  controllers: [CandidateProfileController],
  providers: [CandidateProfileService],
  exports: [CandidateProfileService],
})
export class CandidateProfileModule {}
