import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import nodemailer from 'nodemailer';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { FollowupEntity } from '../followups/followup.entity';
import { SentEmailEntity } from './sent-email.entity';

export type EmailAttachmentInput = {
  filename: string;
  content: string;
  contentType?: string;
};

export type EmailPlaceholderValues = {
  company?: string;
  role?: string;
  name?: string;
};

type SendTemplatedEmailOptions = {
  template: EmailTemplateEntity;
  to: string;
  subjectOverride?: string;
  bodyOverride?: string;
  placeholders?: EmailPlaceholderValues;
  application?: ApplicationEntity | null;
  followup?: FollowupEntity | null;
  attachments?: EmailAttachmentInput[];
};

@Injectable()
export class EmailDeliveryService {
  constructor(
    @InjectRepository(SentEmailEntity)
    private readonly sentEmailsRepository: Repository<SentEmailEntity>,
  ) {}

  async sendTemplatedEmail(options: SendTemplatedEmailOptions) {
    const placeholders = this.resolvePlaceholders(
      options.application,
      options.placeholders,
    );
    const subjectTemplate = options.subjectOverride ?? options.template.subject;
    const bodyTemplate = options.bodyOverride ?? options.template.body;
    const subject = this.renderTemplate(subjectTemplate, placeholders);
    const body = this.renderTemplate(bodyTemplate, placeholders);
    const attachments = (options.attachments ?? []).map((attachment) => {
      const content = this.normalizeBase64Content(attachment.content);
      const buffer = Buffer.from(content, 'base64');

      return {
        filename: attachment.filename,
        content: buffer,
        contentType: attachment.contentType,
        size: buffer.length,
      };
    });

    const transporter = this.createTransporter();
    const gmailUser = process.env.GMAIL_USER;
    const result = await transporter.sendMail({
      from: gmailUser,
      to: options.to,
      subject,
      text: body,
      attachments: attachments.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.content,
        contentType: attachment.contentType,
      })),
    });

    const sentEmail = this.sentEmailsRepository.create({
      template: options.template,
      application: options.application ?? null,
      followup: options.followup ?? null,
      recipientEmail: options.to,
      subject,
      body,
      messageId: result.messageId,
      status: 'Sent',
      attachments: attachments.map((attachment) => ({
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
      })),
    });

    const savedEmail = await this.sentEmailsRepository.save(sentEmail);

    return {
      sent: true as const,
      sentEmailId: savedEmail.id,
      to: options.to,
      subject,
      body,
      messageId: result.messageId,
    };
  }

  private resolvePlaceholders(
    application?: ApplicationEntity | null,
    overrides?: EmailPlaceholderValues,
  ) {
    return {
      company: overrides?.company ?? application?.company ?? '',
      role: overrides?.role ?? application?.role ?? '',
      name: overrides?.name ?? application?.recruiter?.name ?? '',
    };
  }

  private renderTemplate(
    template: string,
    placeholders: EmailPlaceholderValues,
  ) {
    return template.replace(/\{(company|role|name)\}/gi, (_match, key) => {
      const normalizedKey = String(
        key,
      ).toLowerCase() as keyof EmailPlaceholderValues;
      return placeholders[normalizedKey] ?? '';
    });
  }

  private normalizeBase64Content(content: string) {
    const separatorIndex = content.indexOf(',');

    if (separatorIndex === -1) {
      return content;
    }

    return content.slice(separatorIndex + 1);
  }

  private createTransporter() {
    const gmailUser = process.env.GMAIL_USER;
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUser || !gmailAppPassword) {
      throw new ServiceUnavailableException(
        'SMTP credentials are not configured',
      );
    }

    return nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: gmailUser,
        pass: gmailAppPassword,
      },
    });
  }
}
