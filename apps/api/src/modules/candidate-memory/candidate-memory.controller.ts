import { Body, Controller, Get, Patch, Post, Put } from '@nestjs/common';
import {
  ImportResumeDto,
  SaveScreeningAnswerDto,
  UpdateCandidateMemoryDto,
} from './candidate-memory.dto';
import { CandidateMemoryService } from './candidate-memory.service';

@Controller('candidate-memory')
export class CandidateMemoryController {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  @Get()
  async getCandidate() {
    return this.candidateMemoryService.getCandidate();
  }

  @Put()
  async updateCandidate(@Body() dto: UpdateCandidateMemoryDto) {
    return this.candidateMemoryService.updateCandidate(dto);
  }

  @Patch()
  async patchCandidate(@Body() dto: UpdateCandidateMemoryDto) {
    return this.candidateMemoryService.updateCandidate(dto);
  }

  @Post('import-resume')
  async importResume(@Body() dto: ImportResumeDto) {
    return this.candidateMemoryService.importResume(dto);
  }

  @Post('screening-answer')
  async saveScreeningAnswer(@Body() dto: SaveScreeningAnswerDto) {
    return this.candidateMemoryService.saveScreeningAnswer(dto);
  }
}
