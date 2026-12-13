import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CreateJobLeadDto,
  DeleteJobLeadsDto,
  DiscoverJobLeadsDto,
  FetchJobLeadsDto,
  FitScoreCriteriaDto,
  JobLeadFilterDto,
  RankJobLeadsDto,
  UpdateJobLeadStatusDto,
} from './job-lead.dto';
import { JobDiscoveryService } from './job-discovery.service';
import { JobLeadsService } from './job-leads.service';

@Controller('job-leads')
export class JobLeadsController {
  constructor(
    private readonly jobLeadsService: JobLeadsService,
    private readonly jobDiscoveryService: JobDiscoveryService,
  ) {}

  @Post()
  async create(@Body() dto: CreateJobLeadDto) {
    return this.jobLeadsService.create(dto);
  }

  @Get('sources/status')
  getSourcesStatus() {
    return this.jobDiscoveryService.getSourcesStatus();
  }

  @Post('fetch-now')
  async fetchNow(@Body() dto: FetchJobLeadsDto = {}) {
    return this.jobDiscoveryService.fetchNow(dto);
  }

  @Post('discover')
  async discover(@Body() dto: DiscoverJobLeadsDto) {
    return this.jobDiscoveryService.discover(dto);
  }

  @Post('rank')
  async rankQueue(@Body() dto: RankJobLeadsDto) {
    return this.jobLeadsService.rankQueue(dto);
  }

  @Delete('bulk')
  async removeMany(@Body() dto: DeleteJobLeadsDto) {
    return this.jobLeadsService.removeMany(dto.ids);
  }

  @Get()
  async findAll(@Query() filters: JobLeadFilterDto) {
    return this.jobLeadsService.findAll(filters);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.jobLeadsService.findOne(id);
  }

  @Post(':id/score')
  async score(@Param('id') id: string, @Body() dto: FitScoreCriteriaDto) {
    return this.jobLeadsService.score(id, dto);
  }

  @Put(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateJobLeadStatusDto,
  ) {
    return this.jobLeadsService.updateStatus(id, dto);
  }
}
