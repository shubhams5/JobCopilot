import { Controller, Get, Param } from '@nestjs/common';
import { NextActionsService } from './next-actions.service';

@Controller('next-actions')
export class NextActionsController {
  constructor(private readonly nextActionsService: NextActionsService) {}

  @Get()
  async findAll() {
    return this.nextActionsService.findAll();
  }

  @Get('applications/:applicationId')
  async findForApplication(@Param('applicationId') applicationId: string) {
    return this.nextActionsService.findForApplication(applicationId);
  }
}
