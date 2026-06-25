import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FitScoreEntity } from './fit-score.entity';
import { FitScoringService } from './fit-scoring.service';

@Module({
  imports: [TypeOrmModule.forFeature([FitScoreEntity])],
  providers: [FitScoringService],
  exports: [FitScoringService],
})
export class FitScoringModule {}
