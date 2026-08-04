import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { CandidateMemoryModule } from '../candidate-memory/candidate-memory.module';

@Module({
  imports: [CandidateMemoryModule],
  controllers: [AiController],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
