import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationEntity } from './application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { FollowupsService } from '../followups/followups.service';
import {
  ApplicationFilterDto,
  CreateApplicationFollowupDto,
  CreateApplicationDto,
  UpdateApplicationDto,
} from './application.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    @InjectRepository(RecruiterEntity)
    private readonly recruitersRepository: Repository<RecruiterEntity>,
    @InjectRepository(EmailTemplateEntity)
    private readonly emailTemplatesRepository: Repository<EmailTemplateEntity>,
    private readonly followupsService: FollowupsService,
  ) {}

  async hasExistingApplication(args: {
    company: string;
    role: string;
    jobLink?: string;
  }) {
    return (await this.findExistingApplication(args)) !== null;
  }

  async findExistingApplication(args: {
    company: string;
    role: string;
    jobLink?: string;
  }) {
    if (args.jobLink?.trim() && !args.jobLink.includes('recommendedjobs#')) {
      const byLink = await this.applicationsRepository.findOne({
        where: { jobLink: args.jobLink.trim() },
      });
      if (byLink) return byLink;
    }

    const company = args.company.trim().toLowerCase();
    const role = args.role.trim().toLowerCase();
    if (!company || !role) {
      return null;
    }

    return this.applicationsRepository
      .createQueryBuilder('application')
      .where('LOWER(application.company) = :company', { company })
      .andWhere('LOWER(application.role) = :role', { role })
      .getOne();
  }

  async create(dto: CreateApplicationDto) {
    const recruiter = dto.recruiterId
      ? await this.findRecruiter(dto.recruiterId)
      : null;
    await this.validateAutoFollowup(dto.autoFollowup, recruiter);

    const application = this.applicationsRepository.create({
      company: dto.company,
      role: dto.role,
      status: dto.status,
      jobLink: dto.jobLink,
      salaryMin: dto.salaryMin,
      salaryMax: dto.salaryMax,
      dueDate: dto.dueDate ?? null,
      notes: dto.notes,
      recruiter: recruiter ?? undefined,
    });

    const savedApplication =
      await this.applicationsRepository.save(application);
    await this.createAutoFollowup(savedApplication.id, dto.autoFollowup);
    return this.findOne(savedApplication.id);
  }

  async findAll(filters: ApplicationFilterDto = {}) {
    const where: Record<string, unknown> = {};
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.dueToday === 'true') {
      where.dueDate = new Date().toISOString().slice(0, 10);
    }

    return this.applicationsRepository.find({
      where,
      relations: { recruiter: true },
      order: { company: 'ASC', role: 'ASC' },
    });
  }

  async findOne(id: string) {
    const application = await this.applicationsRepository.findOne({
      where: { id },
      relations: { recruiter: true },
    });

    if (!application) {
      throw new NotFoundException(`Application ${id} not found`);
    }

    return application;
  }

  async update(id: string, dto: UpdateApplicationDto) {
    const application = await this.findOne(id);
    const recruiter = dto.recruiterId
      ? await this.findRecruiter(dto.recruiterId)
      : dto.recruiterId === undefined
        ? application.recruiter
        : null;

    Object.assign(application, {
      company: dto.company ?? application.company,
      role: dto.role ?? application.role,
      status: dto.status ?? application.status,
      jobLink: dto.jobLink ?? application.jobLink,
      salaryMin: dto.salaryMin ?? application.salaryMin,
      salaryMax: dto.salaryMax ?? application.salaryMax,
      dueDate: dto.dueDate !== undefined ? dto.dueDate : application.dueDate,
      notes: dto.notes ?? application.notes,
      recruiter: recruiter ?? undefined,
    });

    await this.applicationsRepository.save(application);
    return this.findOne(id);
  }

  async remove(id: string) {
    const application = await this.findOne(id);
    await this.applicationsRepository.remove(application);
    return { deleted: true, id };
  }

  private async findRecruiter(id: string) {
    const recruiter = await this.recruitersRepository.findOne({
      where: { id },
    });

    if (!recruiter) {
      throw new NotFoundException(`Recruiter ${id} not found`);
    }

    return recruiter;
  }

  private async validateAutoFollowup(
    autoFollowup: CreateApplicationFollowupDto | undefined,
    recruiter: RecruiterEntity | null,
  ) {
    if (!autoFollowup) {
      return;
    }

    if (!autoFollowup.templateId) {
      throw new BadRequestException(
        'autoFollowup.templateId is required for automatic follow-up scheduling',
      );
    }

    const template = await this.emailTemplatesRepository.findOne({
      where: { id: autoFollowup.templateId },
    });

    if (!template) {
      throw new NotFoundException(
        `Email template ${autoFollowup.templateId} not found`,
      );
    }

    if (!autoFollowup.recipientEmail && !recruiter?.email) {
      throw new BadRequestException(
        'autoFollowup.recipientEmail or a linked recruiter email is required',
      );
    }
  }

  private async createAutoFollowup(
    applicationId: string,
    autoFollowup: CreateApplicationFollowupDto | undefined,
  ) {
    if (!autoFollowup) {
      return;
    }

    await this.followupsService.create({
      applicationId,
      templateId: autoFollowup.templateId,
      scheduledAt: this.resolveFollowupDate(autoFollowup).toISOString(),
      recipientEmail: autoFollowup.recipientEmail,
      notes: autoFollowup.notes,
    });
  }

  private resolveFollowupDate(autoFollowup: CreateApplicationFollowupDto) {
    if (autoFollowup.scheduledAt) {
      return new Date(autoFollowup.scheduledAt);
    }

    const delayDays = autoFollowup.delayDays ?? 7;
    const scheduledAt = new Date();
    scheduledAt.setDate(scheduledAt.getDate() + delayDays);
    return scheduledAt;
  }
}
