import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ExtensionAuthGuard } from './extension-auth.guard';
import {
  ExtensionAssistFieldsDto,
  ExtensionAssistSessionDto,
  ExtensionConfirmFillDto,
  ExtensionJobDto,
  ExtensionMapFieldsDto,
  ExtensionSaveJobDto,
  ExtensionSummarizeDto,
  ExtensionTrackDto,
} from './extension.dto';
import { ExtensionService } from './extension.service';

@Controller('extension')
@UseGuards(ExtensionAuthGuard)
export class ExtensionController {
  constructor(private readonly extensionService: ExtensionService) {}

  @Get('health')
  health() {
    return this.extensionService.health();
  }

  @Post('analyze')
  analyze(@Body() dto: ExtensionJobDto) {
    return this.extensionService.analyze(dto);
  }

  @Post('fit-score')
  fitScore(@Body() dto: ExtensionJobDto) {
    return this.extensionService.fitScore(dto);
  }

  @Post('summarize')
  summarize(@Body() dto: ExtensionSummarizeDto) {
    return this.extensionService.summarize(dto);
  }

  @Post('map-fields')
  mapFields(@Body() dto: ExtensionMapFieldsDto) {
    return this.extensionService.mapFields(dto);
  }

  @Post('assist-sessions')
  createAssistSession(@Body() dto: ExtensionAssistSessionDto) {
    return this.extensionService.createAssistSession(dto);
  }

  @Get('assist-sessions/:id')
  getAssistSession(@Param('id') id: string) {
    return this.extensionService.getAssistSession(id);
  }

  @Post('assist-sessions/:id/fields')
  ingestFields(@Param('id') id: string, @Body() dto: ExtensionAssistFieldsDto) {
    return this.extensionService.ingestFields(id, dto);
  }

  @Post('assist-sessions/:id/confirm-fill')
  confirmFill(@Param('id') id: string, @Body() dto: ExtensionConfirmFillDto) {
    return this.extensionService.confirmFill(id, dto);
  }

  @Post('save-job')
  saveJob(@Body() dto: ExtensionSaveJobDto) {
    return this.extensionService.saveJob(dto);
  }

  @Post('track')
  track(@Body() dto: ExtensionTrackDto) {
    return this.extensionService.track(dto);
  }
}
