import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CandidateMemoryController } from './candidate-memory.controller';
import { CandidateMemoryEntity } from './candidate-memory.entity';
import { CandidateMemoryService } from './candidate-memory.service';

@Module({
  imports: [TypeOrmModule.forFeature([CandidateMemoryEntity])],
  controllers: [CandidateMemoryController],
  providers: [CandidateMemoryService],
  exports: [CandidateMemoryService],
})
export class CandidateMemoryModule {}
