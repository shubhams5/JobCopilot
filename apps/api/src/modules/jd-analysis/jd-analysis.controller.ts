import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CreateJdAnalysisDto } from './jd-analysis.dto';
import { JdAnalysisService } from './jd-analysis.service';

@Controller('jd-analysis')
export class JdAnalysisController {
  constructor(private readonly jdAnalysisService: JdAnalysisService) {}

  @Post('extract')
  async extract(@Body() dto: CreateJdAnalysisDto) {
    return this.jdAnalysisService.extract(dto);
  }

  @Post('analyze')
  async analyze(@Body() dto: CreateJdAnalysisDto) {
    return this.jdAnalysisService.analyze(dto);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.jdAnalysisService.findOne(id);
  }
}
