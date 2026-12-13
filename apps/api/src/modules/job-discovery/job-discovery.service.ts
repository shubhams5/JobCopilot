import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  FetchLike,
  GreenhouseBoardAdapter,
  LeverBoardAdapter,
} from './ats-board-adapters';
import {
  EmailAlertIngestSummary,
  ImapJobAlertService,
} from './imap-job-alert.service';
import { DiscoverJobLeadsDto, FetchJobLeadsDto } from './job-lead.dto';
import { JobLeadSource } from './job-lead.entity';
import {
  DiscoveredJobLead,
  JobDiscoveryCriteria,
  JobDiscoveryResult,
} from './job-source-adapter';
import { JobLeadsService } from './job-leads.service';

export type PersistedBoardResult = {
  source: 'greenhouse' | 'lever';
  board: string;
  discovered: number;
  saved: number;
  errors: string[];
};

export type FetchJobsSummary = {
  triggeredAt: string;
  query?: string;
  location?: string;
  limit: number;
  discovered: number;
  saved: number;
  emailAlerts: EmailAlertIngestSummary;
  atsBoards: PersistedBoardResult[];
  errors: string[];
};

export type DiscoverySourcesStatus = {
  imapConfigured: boolean;
  greenhouseBoards: string[];
  leverCompanies: string[];
  pollingEnabled: boolean;
  isPolling: boolean;
  lastRunAt: string | null;
};

@Injectable()
export class JobDiscoveryService {
  private readonly logger = new Logger(JobDiscoveryService.name);
  private greenhouseAdapter = new GreenhouseBoardAdapter();
  private leverAdapter = new LeverBoardAdapter();
  private isPolling = false;
  private lastRunAt: string | null = null;

  constructor(
    private readonly jobLeadsService: JobLeadsService,
    private readonly imapJobAlertService: ImapJobAlertService,
  ) {}

  setFetchImplementation(fetchFn: FetchLike) {
    this.greenhouseAdapter = new GreenhouseBoardAdapter(fetchFn);
    this.leverAdapter = new LeverBoardAdapter(fetchFn);
  }

  getSourcesStatus(): DiscoverySourcesStatus {
    return {
      imapConfigured: this.imapJobAlertService.isConfigured(),
      greenhouseBoards: this.parseCsvEnv('GREENHOUSE_BOARD_TOKENS'),
      leverCompanies: this.parseCsvEnv('LEVER_COMPANY_SLUGS'),
      pollingEnabled: this.isPollingEnabled(),
      isPolling: this.isPolling,
      lastRunAt: this.lastRunAt,
    };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleScheduledPoll() {
    if (!this.isPollingEnabled() || this.isPolling) {
      return;
    }

    this.logger.log('Running scheduled job discovery poll');
    try {
      await this.fetchNow({});
    } catch (error) {
      this.logger.warn(
        `Scheduled job discovery poll failed: ${this.readErrorMessage(error)}`,
      );
    }
  }

  async discover(dto: DiscoverJobLeadsDto): Promise<FetchJobsSummary> {
    return this.fetchNow(dto);
  }

  async fetchNow(dto: FetchJobLeadsDto = {}): Promise<FetchJobsSummary> {
    this.isPolling = true;
    const triggeredAt = new Date().toISOString();

    try {
      const criteria = this.toCriteria(dto);
      const requestedSources = dto.sources;

      const shouldRunEmailAlerts =
        dto.includeEmailAlerts !== false &&
        (!requestedSources?.length ||
          requestedSources.some(
            (source) =>
              source === 'linkedin' ||
              source === 'indeed' ||
              source === 'naukri',
          ));

      const shouldRunGreenhouse =
        !requestedSources?.length || requestedSources.includes('greenhouse');
      const shouldRunLever =
        !requestedSources?.length || requestedSources.includes('lever');

      const greenhouseBoards = shouldRunGreenhouse
        ? this.resolveBoards(dto.greenhouseBoards, 'GREENHOUSE_BOARD_TOKENS')
        : [];
      const leverCompanies = shouldRunLever
        ? this.resolveBoards(dto.leverCompanies, 'LEVER_COMPANY_SLUGS')
        : [];

      const emailAlerts: EmailAlertIngestSummary = shouldRunEmailAlerts
        ? await this.imapJobAlertService.ingestFromInbox()
        : {
            configured: this.imapJobAlertService.isConfigured(),
            scanned: 0,
            skippedAlreadyProcessed: 0,
            processed: 0,
            discovered: 0,
            saved: 0,
            errors: [],
          };

      const atsBoards: PersistedBoardResult[] = [];

      for (const board of greenhouseBoards) {
        const result = await this.greenhouseAdapter.fetchBoard(board, criteria);
        atsBoards.push(await this.persistBoardResult('greenhouse', board, result));
      }

      for (const company of leverCompanies) {
        const result = await this.leverAdapter.fetchBoard(company, criteria);
        atsBoards.push(await this.persistBoardResult('lever', company, result));
      }

      const discovered =
        emailAlerts.discovered +
        atsBoards.reduce((sum, item) => sum + item.discovered, 0);
      const saved =
        emailAlerts.saved +
        atsBoards.reduce((sum, item) => sum + item.saved, 0);
      const errors = [
        ...emailAlerts.errors,
        ...atsBoards.flatMap((item) => item.errors),
      ];

      this.lastRunAt = triggeredAt;

      return {
        triggeredAt,
        query: criteria.query,
        location: criteria.location,
        limit: criteria.limit,
        discovered,
        saved,
        emailAlerts,
        atsBoards,
        errors,
      };
    } finally {
      this.isPolling = false;
    }
  }

  private async persistBoardResult(
    source: 'greenhouse' | 'lever',
    board: string,
    result: JobDiscoveryResult,
  ): Promise<PersistedBoardResult> {
    const errors = [...result.errors];
    let saved = 0;

    for (const lead of result.leads) {
      try {
        await this.jobLeadsService.create(this.toCreateJobLeadDto(lead));
        saved += 1;
      } catch (error) {
        errors.push(
          `Could not save ${lead.title} at ${lead.company}: ${this.readErrorMessage(error)}`,
        );
      }
    }

    return {
      source,
      board,
      discovered: result.leads.length,
      saved,
      errors,
    };
  }

  private toCreateJobLeadDto(lead: DiscoveredJobLead) {
    return {
      source: lead.source as JobLeadSource,
      externalId: lead.externalId,
      title: lead.title,
      company: lead.company,
      location: lead.location,
      description: lead.description,
      url: lead.url,
      remote: lead.remote,
      salaryMin: lead.salaryMin,
      salaryMax: lead.salaryMax,
      metadata: lead.metadata,
    };
  }

  private toCriteria(dto: FetchJobLeadsDto): JobDiscoveryCriteria {
    return {
      query: dto.query?.trim() || undefined,
      location: dto.location?.trim() || undefined,
      limit: Math.min(dto.limit ?? 25, 100),
    };
  }

  private resolveBoards(explicit: string[] | undefined, envKey: string): string[] {
    if (explicit && explicit.length > 0) {
      return Array.from(
        new Set(explicit.map((item) => item.trim()).filter(Boolean)),
      );
    }
    return this.parseCsvEnv(envKey);
  }

  private parseCsvEnv(envKey: string): string[] {
    const raw = process.env[envKey];
    if (!raw?.trim()) {
      return [];
    }
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );
  }

  private isPollingEnabled(): boolean {
    return (
      process.env.NODE_ENV !== 'test' &&
      process.env.JOB_DISCOVERY_POLL_ENABLED === 'true'
    );
  }

  private readErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown discovery error';
  }
}
