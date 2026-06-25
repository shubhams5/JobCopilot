import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailDeliveryService } from '../email/email-delivery.service';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { CreateFollowupDto } from './followup.dto';
import { FollowupsAutomationService } from './followups-automation.service';
import { FollowupEntity } from './followup.entity';

@Injectable()
export class FollowupsService {
  constructor(
    @InjectRepository(FollowupEntity)
    private readonly followupsRepository: Repository<FollowupEntity>,
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    @InjectRepository(EmailTemplateEntity)
    private readonly emailTemplatesRepository: Repository<EmailTemplateEntity>,
    private readonly emailDeliveryService: EmailDeliveryService,
    private readonly followupsAutomationService: FollowupsAutomationService,
  ) {}

  async create(dto: CreateFollowupDto) {
    const application = await this.applicationsRepository.findOne({
      where: { id: dto.applicationId },
      relations: { recruiter: true },
    });

    if (!application) {
      throw new NotFoundException(`Application ${dto.applicationId} not found`);
    }

    const template = dto.templateId
      ? await this.emailTemplatesRepository.findOne({
          where: { id: dto.templateId },
        })
      : null;

    if (dto.templateId && !template) {
      throw new NotFoundException(`Email template ${dto.templateId} not found`);
    }

    const followup = this.followupsRepository.create({
      application,
      template,
      scheduledAt: new Date(dto.scheduledAt),
      recipientEmail: dto.recipientEmail ?? application.recruiter?.email,
      notes: dto.notes,
      status: 'Scheduled',
    });

    const savedFollowup = await this.followupsRepository.save(followup);
    await this.followupsAutomationService.scheduleFollowup(
      savedFollowup.id,
      savedFollowup.scheduledAt,
    );
    return this.findOne(savedFollowup.id);
  }

  async findAll() {
    const followups = await this.followupsRepository.find({
      relations: {
        application: { recruiter: true },
        template: true,
      },
      order: { scheduledAt: 'ASC' },
    });

    return followups.map((followup) => ({
      id: followup.id,
      applicationId: followup.application.id,
      company: followup.application.company,
      role: followup.application.role,
      date: followup.scheduledAt.toISOString(),
      scheduledAt: followup.scheduledAt.toISOString(),
      status: followup.status,
      recipientEmail: followup.recipientEmail,
      templateId: followup.template?.id ?? null,
      templateName: followup.template?.name ?? null,
      notes: followup.notes,
    }));
  }

  async updateStatus(id: string, status: 'Completed' | 'Cancelled' | 'Sent') {
    const followup = await this.requireFollowupEntity(id);
    followup.status = status;
    await this.followupsRepository.save(followup);

    await this.followupsAutomationService.removeFollowupJob(id);

    return this.findOne(id);
  }

  async sendNow(id: string) {
    const followup = await this.requireFollowupEntity(id);

    if (followup.status === 'Processing') {
      throw new BadRequestException('Follow-up is already being processed');
    }

    if (followup.status === 'Sent') {
      throw new BadRequestException('Follow-up has already been sent');
    }

    await this.followupsAutomationService.removeFollowupJob(id);

    let result;

    try {
      result = await this.sendFollowup(followup);
    } catch (error) {
      if (followup.status === 'Scheduled') {
        await this.followupsAutomationService.scheduleFollowup(
          followup.id,
          followup.scheduledAt,
        );
      }

      throw error;
    }

    return {
      ...(await this.findOne(id)),
      sent: true,
      messageId: result.messageId,
    };
  }

  private async sendFollowup(followup: FollowupEntity) {
    if (!followup.template) {
      throw new BadRequestException('Follow-up has no email template attached');
    }

    if (!followup.recipientEmail) {
      throw new BadRequestException('Follow-up has no recipient email');
    }

    const result = await this.emailDeliveryService.sendTemplatedEmail({
      template: followup.template,
      to: followup.recipientEmail,
      application: followup.application,
      followup,
    });

    followup.status = 'Sent';
    await this.followupsRepository.save(followup);

    return result;
  }

  private async findOne(id: string) {
    const followup = await this.requireFollowupEntity(id);

    return {
      id: followup.id,
      applicationId: followup.application.id,
      company: followup.application.company,
      role: followup.application.role,
      date: followup.scheduledAt.toISOString(),
      scheduledAt: followup.scheduledAt.toISOString(),
      status: followup.status,
      recipientEmail: followup.recipientEmail,
      templateId: followup.template?.id ?? null,
      templateName: followup.template?.name ?? null,
      notes: followup.notes,
    };
  }

  private async requireFollowupEntity(id: string) {
    const followup = await this.followupsRepository.findOne({
      where: { id },
      relations: {
        application: { recruiter: true },
        template: true,
      },
    });

    if (!followup) {
      throw new NotFoundException(`Follow-up ${id} not found`);
    }

    return followup;
  }
}
