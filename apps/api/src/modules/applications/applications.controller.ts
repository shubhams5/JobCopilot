import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  Put,
  Delete,
} from '@nestjs/common';
import { ApplicationsService } from './applications.service';
import {
  ApplicationFilterDto,
  CreateApplicationDto,
  UpdateApplicationDto,
} from './application.dto';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly service: ApplicationsService) {}

  @Post()
  async create(@Body() dto: CreateApplicationDto) {
    return this.service.create(dto);
  }

  @Get()
  async findAll(@Query() filters: ApplicationFilterDto) {
    return this.service.findAll(filters);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateApplicationDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
