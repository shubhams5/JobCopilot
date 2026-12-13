import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplySessionsService } from '../apply-sessions/apply-sessions.service';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { FillApplicationFormDto } from './application-automation.dto';
import { AutomationRunEntity } from './automation-run.entity';
import { EXTENSION_ONLY_APPLICATION_MESSAGE } from './extension-only-hosts';

/**
 * @deprecated Thin adapter over ApplySessionsService.
 * Kept for backward compatibility and read access to historical automation_runs.
 */
@Injectable()
export class ApplicationAutomationService {
  constructor(
    @InjectRepository(AutomationRunEntity)
    private readonly automationRunsRepository: Repository<AutomationRunEntity>,
    @InjectRepository(JobLeadEntity)
    private readonly jobLeadsRepository: Repository<JobLeadEntity>,
    private readonly applySessionsService: ApplySessionsService,
  ) {}

  async fillFromJobLead(jobLeadId: string, dto: FillApplicationFormDto) {
    if (process.env.APPLICATION_AUTOMATION_ENABLED !== 'true') {
      throw new BadRequestException(
        'Application form automation is disabled. Set APPLICATION_AUTOMATION_ENABLED=true to run browser-based form filling.',
      );
    }

    const jobLead = await this.jobLeadsRepository.findOne({
      where: { id: jobLeadId },
      relations: { application: true },
    });
    if (!jobLead) {
      throw new NotFoundException(`Job lead ${jobLeadId} not found`);
    }

    if (jobLead.source === 'linkedin' || jobLead.source === 'naukri') {
      throw new BadRequestException(EXTENSION_ONLY_APPLICATION_MESSAGE);
    }

    return this.applySessionsService.create({
      source: 'custom',
      mode: 'direct',
      jobUrl: jobLead.url,
      jobTitle: jobLead.title,
      companyName: jobLead.company,
      jobDescription: jobLead.description,
      profile: dto.profile,
      resumeFileId: dto.profile.resumeFileId,
      coverLetter: dto.profile.coverLetter,
    });
  }

  async findAll() {
    return this.automationRunsRepository.find({
      relations: {
        jobLead: true,
        application: true,
      },
      order: {
        createdAt: 'DESC',
      },
      take: 50,
    });
  }

  async findOne(id: string) {
    const run = await this.automationRunsRepository.findOne({
      where: { id },
      relations: {
        jobLead: true,
        application: true,
      },
    });

    if (!run) {
      throw new NotFoundException(`Automation run ${id} not found`);
    }

    return run;
  }
}
