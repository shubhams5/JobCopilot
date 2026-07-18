import { Body, Controller, Get, Put } from '@nestjs/common';
import { UpsertCandidateProfileDto } from './candidate-profile.dto';
import { CandidateProfileService } from './candidate-profile.service';

@Controller('candidate-profile')
export class CandidateProfileController {
  constructor(
    private readonly candidateProfileService: CandidateProfileService,
  ) {}

  @Get()
  async get() {
    return this.candidateProfileService.get();
  }

  @Put()
  async upsert(@Body() dto: UpsertCandidateProfileDto) {
    return this.candidateProfileService.upsert(dto);
  }
}
