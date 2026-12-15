import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  DeleteScreeningAnswerDto,
  ImportResumeDto,
  ImportScreeningAnswersDto,
  SaveScreeningAnswerDto,
  UpdateCandidateMemoryDto,
  VerifyCandidateFactsDto,
} from './candidate-memory.dto';
import {
  CandidateMemoryService,
  type UploadedResumeFile,
} from './candidate-memory.service';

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
  @UseInterceptors(FileInterceptor('file'))
  async importResume(
    @Body() dto: ImportResumeDto,
    @UploadedFile() file?: UploadedResumeFile,
  ) {
    return this.candidateMemoryService.importResume(dto, file);
  }

  @Post('screening-answer')
  async saveScreeningAnswer(@Body() dto: SaveScreeningAnswerDto) {
    return this.candidateMemoryService.saveScreeningAnswer(dto);
  }

  @Post('screening-answers/import')
  async importScreeningAnswers(@Body() dto: ImportScreeningAnswersDto) {
    return this.candidateMemoryService.importScreeningAnswers(dto);
  }

  @Delete('screening-answer')
  async deleteScreeningAnswer(@Body() dto: DeleteScreeningAnswerDto) {
    return this.candidateMemoryService.deleteScreeningAnswer(dto.question);
  }

  @Post('verify')
  async verifyFacts(@Body() dto: VerifyCandidateFactsDto) {
    return this.candidateMemoryService.verifyFacts(dto);
  }
}
