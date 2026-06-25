import { Controller, Get } from '@nestjs/common';
import { SentEmailsService } from './sent-emails.service';

@Controller('sent-emails')
export class SentEmailsController {
  constructor(private readonly sentEmailsService: SentEmailsService) {}

  @Get()
  async findAll() {
    return this.sentEmailsService.findAll();
  }
}
