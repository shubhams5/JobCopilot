import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailDeliveryService } from '../email/email-delivery.service';
import { EmailTemplateEntity } from './email-template.entity';
import {
  CreateEmailTemplateDto,
  SendEmailTemplateDto,
  UpdateEmailTemplateDto,
} from './email-template.dto';

@Injectable()
export class EmailTemplatesService {
  constructor(
    @InjectRepository(EmailTemplateEntity)
    private readonly emailTemplatesRepository: Repository<EmailTemplateEntity>,
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    private readonly emailDeliveryService: EmailDeliveryService,
  ) {}

  async create(dto: CreateEmailTemplateDto) {
    const template = this.emailTemplatesRepository.create(dto);
    return this.emailTemplatesRepository.save(template);
  }

  async findAll() {
    return this.emailTemplatesRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string) {
    const template = await this.emailTemplatesRepository.findOne({
      where: { id },
    });

    if (!template) {
      throw new NotFoundException(`Email template ${id} not found`);
    }

    return template;
  }

  async update(id: string, dto: UpdateEmailTemplateDto) {
    const template = await this.findOne(id);
    Object.assign(template, dto);
    return this.emailTemplatesRepository.save(template);
  }

  async remove(id: string) {
    const template = await this.findOne(id);
    await this.emailTemplatesRepository.remove(template);
    return { deleted: true, id };
  }

  async send(id: string, dto: SendEmailTemplateDto) {
    const template = await this.findOne(id);
    const application = dto.applicationId
      ? await this.applicationsRepository.findOne({
          where: { id: dto.applicationId },
          relations: { recruiter: true },
        })
      : null;

    if (dto.applicationId && !application) {
      throw new NotFoundException(`Application ${dto.applicationId} not found`);
    }

    return this.emailDeliveryService.sendTemplatedEmail({
      template,
      to: dto.to,
      subjectOverride: dto.subject,
      bodyOverride: dto.body,
      placeholders: dto.placeholders,
      application,
      attachments: dto.attachments,
    });
  }
}
