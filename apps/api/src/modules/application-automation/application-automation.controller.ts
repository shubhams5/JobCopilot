import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApplicationAutomationService } from './application-automation.service';
import { FillApplicationFormDto } from './application-automation.dto';

@Controller('application-automation')
export class ApplicationAutomationController {
  constructor(
    private readonly applicationAutomationService: ApplicationAutomationService,
  ) {}

  @Get('runs')
  async findAll() {
    return this.applicationAutomationService.findAll();
  }

  @Get('runs/:id')
  async findOne(@Param('id') id: string) {
    return this.applicationAutomationService.findOne(id);
  }

  @Post('job-leads/:id/fill')
  async fillFromJobLead(
    @Param('id') id: string,
    @Body() dto: FillApplicationFormDto,
  ) {
    return this.applicationAutomationService.fillFromJobLead(id, dto);
  }
}
