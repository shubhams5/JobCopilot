import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { FollowupsService } from './followups.service';
import { CreateFollowupDto } from './followup.dto';

@Controller('followups')
export class FollowupsController {
  constructor(private readonly followupsService: FollowupsService) {}

  @Post()
  async create(@Body() dto: CreateFollowupDto) {
    return this.followupsService.create(dto);
  }

  @Get()
  async findAll() {
    return this.followupsService.findAll();
  }

  @Post(':id/complete')
  async complete(@Param('id') id: string) {
    return this.followupsService.updateStatus(id, 'Completed');
  }

  @Post(':id/cancel')
  async cancel(@Param('id') id: string) {
    return this.followupsService.updateStatus(id, 'Cancelled');
  }

  @Post(':id/send-now')
  async sendNow(@Param('id') id: string) {
    return this.followupsService.sendNow(id);
  }
}
