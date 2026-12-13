import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { FitScoreEntity } from './fit-score.entity';
import { FitScoringService } from './fit-scoring.service';

@Module({
  imports: [TypeOrmModule.forFeature([FitScoreEntity]), AiModule],
  providers: [FitScoringService],
  exports: [FitScoringService],
})
export class FitScoringModule {}
