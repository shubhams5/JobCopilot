import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { CandidateMemoryModule } from '../candidate-memory/candidate-memory.module';
import { JdAnalysisController } from './jd-analysis.controller';
import { JdAnalysisEntity } from './jd-analysis.entity';
import { JdAnalysisService } from './jd-analysis.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([JdAnalysisEntity]),
    AiModule,
    CandidateMemoryModule,
  ],
  controllers: [JdAnalysisController],
  providers: [JdAnalysisService],
  exports: [JdAnalysisService],
})
export class JdAnalysisModule {}
