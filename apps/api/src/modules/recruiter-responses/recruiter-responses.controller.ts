import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { RecruiterResponsesService } from './recruiter-responses.service';
import {
  CreateRecruiterResponseDto,
  RecruiterResponseFilterDto,
} from './recruiter-response.dto';

@Controller('recruiter-responses')
export class RecruiterResponsesController {
  constructor(
    private readonly recruiterResponsesService: RecruiterResponsesService,
  ) {}

  @Post()
  async create(@Body() dto: CreateRecruiterResponseDto) {
    return this.recruiterResponsesService.create(dto);
  }

  @Get()
  async findAll(@Query() filters: RecruiterResponseFilterDto) {
    return this.recruiterResponsesService.findAll(filters);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.recruiterResponsesService.findOne(id);
  }
}
