import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { Repository } from 'typeorm';
import { parseJobAlertEmail, RawAlertEmail } from './email-alert-parsers';
import { JobLeadsService } from './job-leads.service';
import { ProcessedAlertEmailEntity } from './processed-alert-email.entity';

export type ImapConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  mailbox: string;
  lookbackDays: number;
  maxMessages: number;
};

export type EmailAlertIngestSummary = {
  configured: boolean;
  scanned: number;
  skippedAlreadyProcessed: number;
  processed: number;
  discovered: number;
  saved: number;
  errors: string[];
};

export type ImapFetchedMessage = {
  uid: number;
  envelope?: {
    messageId?: string;
    subject?: string;
    date?: Date;
    from?: Array<{ address?: string; name?: string }>;
  };
  source?: Buffer | Uint8Array;
};

export interface ImapClientLike {
  connect(): Promise<void>;
  getMailboxLock(mailbox: string): Promise<{ release(): void }>;
  search(query: Record<string, unknown>, options?: { uid?: boolean }): Promise<number[] | false>;
  fetch(
    range: number[],
    query: Record<string, unknown>,
    options?: { uid?: boolean },
  ): AsyncIterable<ImapFetchedMessage>;
  logout(): Promise<void>;
}

export type ImapClientFactory = (config: ImapConfig) => ImapClientLike;

@Injectable()
export class ImapJobAlertService {
  private clientFactory: ImapClientFactory = (config) =>
    new ImapFlow({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      logger: false,
    }) as unknown as ImapClientLike;

  constructor(
    @InjectRepository(ProcessedAlertEmailEntity)
    private readonly processedRepository: Repository<ProcessedAlertEmailEntity>,
    private readonly jobLeadsService: JobLeadsService,
  ) {}

  setClientFactory(factory: ImapClientFactory) {
    this.clientFactory = factory;
  }

  getConfig(): ImapConfig | null {
    const host = process.env.JOB_ALERT_IMAP_HOST?.trim();
    const user = process.env.JOB_ALERT_IMAP_USER?.trim();
    const pass = process.env.JOB_ALERT_IMAP_PASS?.trim();

    if (!host || !user || !pass) {
      return null;
    }

    const port = Number(process.env.JOB_ALERT_IMAP_PORT ?? 993);
    const secure = process.env.JOB_ALERT_IMAP_TLS !== 'false';
    const mailbox = process.env.JOB_ALERT_IMAP_MAILBOX?.trim() || 'INBOX';
    const lookbackDays = Math.max(
      1,
      Number(process.env.JOB_ALERT_IMAP_LOOKBACK_DAYS ?? 7),
    );
    const maxMessages = Math.max(
      1,
      Math.min(200, Number(process.env.JOB_ALERT_IMAP_MAX_MESSAGES ?? 50)),
    );

    return {
      host,
      port: Number.isFinite(port) ? port : 993,
      secure,
      user,
      pass,
      mailbox,
      lookbackDays: Number.isFinite(lookbackDays) ? lookbackDays : 7,
      maxMessages: Number.isFinite(maxMessages) ? maxMessages : 50,
    };
  }

  isConfigured(): boolean {
    return this.getConfig() !== null;
  }

  async ingestFromInbox(): Promise<EmailAlertIngestSummary> {
    const config = this.getConfig();
    if (!config) {
      return {
        configured: false,
        scanned: 0,
        skippedAlreadyProcessed: 0,
        processed: 0,
        discovered: 0,
        saved: 0,
        errors: [],
      };
    }

    const summary: EmailAlertIngestSummary = {
      configured: true,
      scanned: 0,
      skippedAlreadyProcessed: 0,
      processed: 0,
      discovered: 0,
      saved: 0,
      errors: [],
    };

    const client = this.clientFactory(config);
    let lock: { release(): void } | undefined;

    try {
      await client.connect();
      lock = await client.getMailboxLock(config.mailbox);

      const since = new Date(
        Date.now() - config.lookbackDays * 24 * 60 * 60 * 1000,
      );
      const uidsResult = await client.search({ since }, { uid: true });
      const uids = Array.isArray(uidsResult)
        ? uidsResult.slice(-config.maxMessages)
        : [];

      if (uids.length === 0) {
        return summary;
      }

      for await (const message of client.fetch(
        uids,
        { uid: true, envelope: true, source: true },
        { uid: true },
      )) {
        summary.scanned += 1;
        const messageId =
          message.envelope?.messageId?.trim() ||
          `uid:${config.mailbox}:${message.uid}`;

        const alreadyProcessed = await this.processedRepository.findOne({
          where: { messageId },
        });

        if (alreadyProcessed) {
          summary.skippedAlreadyProcessed += 1;
          continue;
        }

        const rawEmail = await this.decodeMessage(message, messageId);
        const leads = parseJobAlertEmail(rawEmail);
        summary.discovered += leads.length;

        let savedForMessage = 0;
        for (const lead of leads) {
          try {
            await this.jobLeadsService.create(lead);
            savedForMessage += 1;
            summary.saved += 1;
          } catch (error) {
            summary.errors.push(
              `Could not save alert lead "${lead.title}": ${readErrorMessage(error)}`,
            );
          }
        }

        const record = this.processedRepository.create({
          messageId,
          sender: rawEmail.from.slice(0, 255),
          subject: rawEmail.subject?.slice(0, 500),
          receivedAt: rawEmail.receivedAt,
          leadsExtracted: savedForMessage,
        });
        await this.processedRepository.save(record);
        summary.processed += 1;
      }

      return summary;
    } catch (error) {
      summary.errors.push(`IMAP ingestion failed: ${readErrorMessage(error)}`);
      return summary;
    } finally {
      lock?.release();
      try {
        await client.logout();
      } catch {
        // Ignore logout errors if connection already closed.
      }
    }
  }

  private async decodeMessage(
    message: ImapFetchedMessage,
    messageId: string,
  ): Promise<RawAlertEmail> {
    const envelopeFrom = message.envelope?.from?.[0]?.address ?? '';
    const envelopeSubject = message.envelope?.subject ?? '';
    const envelopeDate = message.envelope?.date;

    if (!message.source) {
      return {
        messageId,
        from: envelopeFrom,
        subject: envelopeSubject,
        receivedAt: envelopeDate,
      };
    }

    const parsed = await simpleParser(Buffer.from(message.source));
    return {
      messageId,
      from: parsed.from?.text || envelopeFrom,
      subject: parsed.subject || envelopeSubject,
      html: typeof parsed.html === 'string' ? parsed.html : undefined,
      text: parsed.text || undefined,
      receivedAt: parsed.date || envelopeDate,
    };
  }
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown IMAP error';
}
