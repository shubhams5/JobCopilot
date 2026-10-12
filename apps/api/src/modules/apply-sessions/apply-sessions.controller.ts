import {
  Body,
  Controller,
  Delete,
  Get,
  MessageEvent,
  Param,
  Patch,
  Post,
  Sse,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import {
  ConfirmApplySessionItemDto,
  CreateApplySessionDto,
  DeleteApplySessionItemsDto,
  ResumeApplySessionDto,
  ReviewApplySessionDto,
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

  @Get(':id/events')
  @Sse()
  events(@Param('id') id: string): Observable<MessageEvent> {
    return this.applySessionsService.events(id).pipe(
      map((event) => ({
        data: event,
      })),
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.applySessionsService.findOne(id);
  }

  @Patch(':id/review')
  async review(@Param('id') id: string, @Body() dto: ReviewApplySessionDto) {
    return this.applySessionsService.review(id, dto);
  }

  @Post(':id/submit')
  async submit(@Param('id') id: string) {
    return this.applySessionsService.submit(id);
  }

  @Post(':id/items/:itemId/confirm')
  async confirmItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: ConfirmApplySessionItemDto,
  ) {
    return this.applySessionsService.confirmBulkItem(id, itemId, dto);
  }

  @Delete(':id/items/all')
  async removeAllItems(@Param('id') id: string) {
    return this.applySessionsService.removeAllItems(id);
  }

  @Delete(':id/items')
  async removeItems(
    @Param('id') id: string,
    @Body() dto: DeleteApplySessionItemsDto,
  ) {
    return this.applySessionsService.removeItems(id, dto.itemIds);
  }

  @Post(':id/resume')
  async resume(@Param('id') id: string, @Body() dto: ResumeApplySessionDto) {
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
