import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import {
  CreateApplySessionDto,
  ResumeApplySessionDto,
} from './apply-session.dto';
import { ApplySessionsService } from './apply-sessions.service';

@Controller('apply-sessions')
export class ApplySessionsController {
  constructor(private readonly applySessionsService: ApplySessionsService) {}

  @Post()
  async create(@Body() dto: CreateApplySessionDto) {
    return this.applySessionsService.create(dto);
  }

  @Get()
  async findAll() {
    return this.applySessionsService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.applySessionsService.findOne(id);
  }

  @Post(':id/resume')
  async resume(
    @Param('id') id: string,
    @Body() dto: ResumeApplySessionDto,
  ) {
    return this.applySessionsService.resume(id, dto);
  }

  @Post(':id/cancel')
  async cancel(@Param('id') id: string) {
    return this.applySessionsService.cancel(id);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.applySessionsService.remove(id);
  }
}
