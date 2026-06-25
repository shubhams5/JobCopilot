import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Put,
  Delete,
} from '@nestjs/common';
import { EmailTemplatesService } from './email-templates.service';
import {
  CreateEmailTemplateDto,
  SendEmailTemplateDto,
  UpdateEmailTemplateDto,
} from './email-template.dto';

@Controller('email-templates')
export class EmailTemplatesController {
  constructor(private readonly service: EmailTemplatesService) {}

  @Post()
  async create(@Body() dto: CreateEmailTemplateDto) {
    return this.service.create(dto);
  }

  @Post(':id/send')
  async send(@Param('id') id: string, @Body() dto: SendEmailTemplateDto) {
    return this.service.send(id, dto);
  }

  @Get()
  async findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateEmailTemplateDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
