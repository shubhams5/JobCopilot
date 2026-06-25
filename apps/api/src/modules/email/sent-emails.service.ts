import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SentEmailEntity } from './sent-email.entity';

@Injectable()
export class SentEmailsService {
  constructor(
    @InjectRepository(SentEmailEntity)
    private readonly sentEmailsRepository: Repository<SentEmailEntity>,
  ) {}

  async findAll() {
    const sentEmails = await this.sentEmailsRepository.find({
      relations: {
        template: true,
        application: { recruiter: true },
        followup: true,
      },
      order: { sentAt: 'DESC' },
      take: 25,
    });

    return sentEmails.map((sentEmail) => ({
      id: sentEmail.id,
      recipientEmail: sentEmail.recipientEmail,
      subject: sentEmail.subject,
      body: sentEmail.body,
      messageId: sentEmail.messageId,
      status: sentEmail.status,
      sentAt: sentEmail.sentAt.toISOString(),
      templateId: sentEmail.template?.id ?? null,
      templateName: sentEmail.template?.name ?? null,
      applicationId: sentEmail.application?.id ?? null,
      company: sentEmail.application?.company ?? null,
      role: sentEmail.application?.role ?? null,
      recruiterName: sentEmail.application?.recruiter?.name ?? null,
      followupId: sentEmail.followup?.id ?? null,
      attachments: sentEmail.attachments ?? [],
    }));
  }
}
