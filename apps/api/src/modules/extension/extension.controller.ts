import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ExtensionAuthGuard } from './extension-auth.guard';
import {
  ExtensionAssistFieldsDto,
  ExtensionAssistSessionDto,
  ExtensionConfirmFillDto,
  ExtensionJobDto,
  ExtensionMapFieldsDto,
  ExtensionResolveAnswersDto,
  ExtensionSaveJobDto,
  ExtensionSummarizeDto,
  ExtensionTrackDto,
} from './extension.dto';
import { ExtensionService } from './extension.service';

@Controller('extension')
export class ExtensionController {
  constructor(private readonly extensionService: ExtensionService) {}

  /** Public connectivity probe — does not require the Bearer token. */
  @Get('health')
  health() {
    const tokenConfigured = Boolean(
      process.env.JOBCOPILOT_EXTENSION_TOKEN?.trim(),
    );
    return {
      ...this.extensionService.health(),
      tokenConfigured,
      hint: tokenConfigured
        ? 'API route is live. Send Authorization: Bearer <JOBCOPILOT_EXTENSION_TOKEN> on other /extension/* calls.'
        : 'Set JOBCOPILOT_EXTENSION_TOKEN on the API, then put the same value in the extension popup.',
    };
  }

  @Post('analyze')
  @UseGuards(ExtensionAuthGuard)
  analyze(@Body() dto: ExtensionJobDto) {
    return this.extensionService.analyze(dto);
  }

  @Post('fit-score')
  @UseGuards(ExtensionAuthGuard)
  fitScore(@Body() dto: ExtensionJobDto) {
    return this.extensionService.fitScore(dto);
  }

  @Post('summarize')
  @UseGuards(ExtensionAuthGuard)
  summarize(@Body() dto: ExtensionSummarizeDto) {
    return this.extensionService.summarize(dto);
  }

  @Post('map-fields')
  @UseGuards(ExtensionAuthGuard)
  mapFields(@Body() dto: ExtensionMapFieldsDto) {
    return this.extensionService.mapFields(dto);
  }

  @Post('resolve-answers')
  @UseGuards(ExtensionAuthGuard)
  resolveAnswers(@Body() dto: ExtensionResolveAnswersDto) {
    return this.extensionService.resolveAnswers(dto);
  }

  @Post('assist-sessions')
  @UseGuards(ExtensionAuthGuard)
  createAssistSession(@Body() dto: ExtensionAssistSessionDto) {
    return this.extensionService.createAssistSession(dto);
  }

  @Get('assist-sessions/:id')
  @UseGuards(ExtensionAuthGuard)
  getAssistSession(@Param('id') id: string) {
    return this.extensionService.getAssistSession(id);
  }

  @Post('assist-sessions/:id/fields')
  @UseGuards(ExtensionAuthGuard)
  ingestFields(@Param('id') id: string, @Body() dto: ExtensionAssistFieldsDto) {
    return this.extensionService.ingestFields(id, dto);
  }

  @Post('assist-sessions/:id/confirm-fill')
  @UseGuards(ExtensionAuthGuard)
  confirmFill(@Param('id') id: string, @Body() dto: ExtensionConfirmFillDto) {
    return this.extensionService.confirmFill(id, dto);
  }

  @Post('save-job')
  @UseGuards(ExtensionAuthGuard)
  saveJob(@Body() dto: ExtensionSaveJobDto) {
    return this.extensionService.saveJob(dto);
  }

  @Post('track')
  @UseGuards(ExtensionAuthGuard)
  track(@Body() dto: ExtensionTrackDto) {
    return this.extensionService.track(dto);
  }
}
