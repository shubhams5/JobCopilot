import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, Queue, Worker } from 'bullmq';
import { Repository } from 'typeorm';
import { EmailDeliveryService } from '../email/email-delivery.service';
import { FollowupEntity } from './followup.entity';

type FollowupJobPayload = {
  followupId: string;
};

@Injectable()
export class FollowupsAutomationService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(FollowupsAutomationService.name);
  private readonly queueName = 'follow-up';
  private queue?: Queue<FollowupJobPayload>;
  private worker?: Worker<FollowupJobPayload>;

  constructor(
    @InjectRepository(FollowupEntity)
    private readonly followupsRepository: Repository<FollowupEntity>,
    private readonly emailDeliveryService: EmailDeliveryService,
  ) {}

  async onModuleInit() {
    if (!this.isEnabled()) {
      this.logger.log('Follow-up automation is disabled');
      return;
    }

    const connection = this.getConnection();

    this.queue = new Queue<FollowupJobPayload>(this.queueName, { connection });
    this.worker = new Worker<FollowupJobPayload>(
      this.queueName,
      async (job) => this.processJob(job),
      { connection },
    );

    this.worker.on('failed', (job, error) => {
      void this.handleFailedJob(job, error);
    });

    await this.syncScheduledFollowups();
  }

  onModuleDestroy() {
    void this.worker?.close();
    void this.queue?.close();
  }

  async scheduleFollowup(followupId: string, scheduledAt: Date) {
    if (!this.queue) {
      return;
    }

    await this.queue.add(
      this.queueName,
      { followupId },
      {
        jobId: followupId,
        delay: Math.max(scheduledAt.getTime() - Date.now(), 0),
        attempts: this.getAttempts(),
        backoff: {
          type: 'exponential',
          delay: this.getBackoffMs(),
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  async removeFollowupJob(followupId: string) {
    if (!this.queue) {
      return;
    }

    const job = await this.queue.getJob(followupId);
    if (job) {
      await job.remove();
    }
  }

  private async syncScheduledFollowups() {
    const scheduledFollowups = await this.followupsRepository.find({
      where: { status: 'Scheduled' },
      select: {
        id: true,
        scheduledAt: true,
      },
    });

    await Promise.all(
      scheduledFollowups.map((followup) =>
        this.scheduleFollowup(followup.id, followup.scheduledAt),
      ),
    );
  }

  private async processJob(job: Job<FollowupJobPayload>) {
    const followup = await this.followupsRepository.findOne({
      where: { id: job.data.followupId },
      relations: {
        application: { recruiter: true },
        template: true,
      },
    });

    if (!followup || followup.status !== 'Scheduled') {
      return;
    }

    const claimResult = await this.followupsRepository.update(
      { id: followup.id, status: 'Scheduled' },
      { status: 'Processing' },
    );

    if (!claimResult.affected) {
      return;
    }

    try {
      if (!followup.template) {
        throw new Error('Follow-up has no email template attached');
      }

      if (!followup.recipientEmail) {
        throw new Error('Follow-up has no recipient email');
      }

      await this.emailDeliveryService.sendTemplatedEmail({
        template: followup.template,
        to: followup.recipientEmail,
        application: followup.application,
        followup,
      });

      await this.followupsRepository.update(
        { id: followup.id },
        { status: 'Sent' },
      );
    } catch (error) {
      await this.followupsRepository.update(
        { id: followup.id, status: 'Processing' },
        { status: 'Scheduled' },
      );
      throw error;
    }
  }

  private async handleFailedJob(
    job: Job<FollowupJobPayload> | undefined,
    error: Error,
  ) {
    if (!job) {
      return;
    }

    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) {
      return;
    }

    await this.followupsRepository.update(
      { id: job.data.followupId },
      { status: 'Failed' },
    );

    this.logger.error(
      `Follow-up job ${job.id ?? job.data.followupId} failed permanently: ${error.message}`,
    );
  }

  private isEnabled() {
    return process.env.FOLLOWUPS_AUTOMATION_ENABLED !== 'false';
  }

  private getConnection() {
    return {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
    };
  }

  private getAttempts() {
    const rawValue = Number(process.env.FOLLOWUP_QUEUE_ATTEMPTS ?? 3);

    if (!Number.isFinite(rawValue) || rawValue <= 0) {
      return 3;
    }

    return rawValue;
  }

  private getBackoffMs() {
    const rawValue = Number(process.env.FOLLOWUP_QUEUE_BACKOFF_MS ?? 60000);

    if (!Number.isFinite(rawValue) || rawValue <= 0) {
      return 60000;
    }

    return rawValue;
  }
}
