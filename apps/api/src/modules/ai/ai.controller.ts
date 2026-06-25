import { Controller, Post, Body, Get } from '@nestjs/common';
import { AiService } from './ai.service';
import { GenerateEmailDto, SuggestResumeDto, SummarizeJobDto } from './ai.dto';

@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('health')
  async getHealth() {
    return this.aiService.getHealth();
  }

  @Post('outreach')
  async generateOutreach(@Body() body: GenerateEmailDto) {
    return {
      email: await this.aiService.generateOutreachEmail(
        body.company,
        body.role,
        body.tone,
      ),
    };
  }

  @Post('follow-up')
  async generateFollowUp(@Body() body: GenerateEmailDto) {
    return {
      email: await this.aiService.generateFollowUpEmail(
        body.company,
        body.role,
        body.tone,
      ),
    };
  }

  @Post('summarize-job')
  async summarizeJob(@Body() body: SummarizeJobDto) {
    return {
      summary: await this.aiService.summarizeJob(body.description),
    };
  }

  @Post('resume')
  async suggestResume(@Body() body: SuggestResumeDto) {
    return {
      suggestions: await this.aiService.suggestResume(body.resume, body.job),
    };
  }
}
