import { BadRequestException, Injectable } from '@nestjs/common';
import { Browser, BrowserContext, chromium } from 'playwright';
import {
  IndeedJobSourceAdapter,
  LinkedInJobSourceAdapter,
  NaukriJobSourceAdapter,
} from './browser-job-source-adapters';
import { DiscoverJobLeadsDto } from './job-lead.dto';
import { JobLeadSource } from './job-lead.entity';
import {
  DiscoveredJobLead,
  JobDiscoveryCriteria,
  JobDiscoveryResult,
  JobSourceAdapter,
} from './job-source-adapter';
import { JobLeadsService } from './job-leads.service';

type PersistedDiscoveryResult = {
  source: JobLeadSource;
  discovered: number;
  saved: number;
  errors: string[];
};

@Injectable()
export class JobDiscoveryService {
  private readonly adapters = new Map<JobLeadSource, JobSourceAdapter>(
    [
      new LinkedInJobSourceAdapter(),
      new IndeedJobSourceAdapter(),
      new NaukriJobSourceAdapter(),
    ].map((adapter) => [adapter.source, adapter]),
  );

  constructor(private readonly jobLeadsService: JobLeadsService) {}

  async discover(dto: DiscoverJobLeadsDto) {
    if (!this.isAutomationEnabled()) {
      throw new BadRequestException(
        'Job discovery automation is disabled. Set JOB_DISCOVERY_AUTOMATION_ENABLED=true to run browser-based discovery.',
      );
    }

    const criteria = this.toCriteria(dto);
    const sources = this.getSources(dto.sources);
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;

    try {
      browser = await chromium.launch({
        headless: this.isHeadless(),
        slowMo: this.getSlowMoMs(),
      });
      context = await this.createContext(browser);

      const results: PersistedDiscoveryResult[] = [];

      for (const source of sources) {
        const adapter = this.adapters.get(source);

        if (!adapter) {
          results.push({
            source,
            discovered: 0,
            saved: 0,
            errors: [`No adapter registered for ${source}`],
          });
          continue;
        }

        results.push(await this.runAdapter(context, adapter, criteria));
      }

      return {
        query: criteria.query,
        location: criteria.location,
        limit: criteria.limit,
        sources,
        discovered: results.reduce((total, result) => total + result.discovered, 0),
        saved: results.reduce((total, result) => total + result.saved, 0),
        results,
      };
    } finally {
      await context?.close();
      await browser?.close();
    }
  }

  private async runAdapter(
    context: BrowserContext,
    adapter: JobSourceAdapter,
    criteria: JobDiscoveryCriteria,
  ): Promise<PersistedDiscoveryResult> {
    const page = await context.newPage();

    try {
      const discoveryResult = await adapter.search(page, criteria);
      const saved = await this.persistLeads(discoveryResult);

      return {
        source: adapter.source,
        discovered: discoveryResult.leads.length,
        saved,
        errors: discoveryResult.errors,
      };
    } catch (error) {
      return {
        source: adapter.source,
        discovered: 0,
        saved: 0,
        errors: [this.readErrorMessage(error)],
      };
    } finally {
      await page.close();
      await this.delayBetweenSources();
    }
  }

  private async persistLeads(result: JobDiscoveryResult) {
    let saved = 0;

    for (const lead of result.leads) {
      try {
        await this.jobLeadsService.create(this.toCreateJobLeadDto(lead));
        saved += 1;
      } catch (error) {
        result.errors.push(
          `Could not save ${lead.title} at ${lead.company}: ${this.readErrorMessage(
            error,
          )}`,
        );
      }
    }

    return saved;
  }

  private toCreateJobLeadDto(lead: DiscoveredJobLead) {
    return {
      source: lead.source,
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

  private toCriteria(dto: DiscoverJobLeadsDto): JobDiscoveryCriteria {
    return {
      query: dto.query.trim(),
      location: dto.location?.trim() || undefined,
      limit: Math.min(dto.limit ?? 10, 25),
    };
  }

  private getSources(sources?: Array<Exclude<JobLeadSource, 'manual'>>) {
    return sources?.length ? sources : (['linkedin', 'indeed', 'naukri'] as const);
  }

  private async createContext(browser: Browser) {
    const storageState = process.env.JOB_DISCOVERY_STORAGE_STATE_PATH;

    return browser.newContext({
      storageState: storageState || undefined,
      userAgent:
        process.env.JOB_DISCOVERY_USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      viewport: {
        width: Number(process.env.JOB_DISCOVERY_VIEWPORT_WIDTH ?? 1366),
        height: Number(process.env.JOB_DISCOVERY_VIEWPORT_HEIGHT ?? 768),
      },
    });
  }

  private isAutomationEnabled() {
    return process.env.JOB_DISCOVERY_AUTOMATION_ENABLED === 'true';
  }

  private isHeadless() {
    return process.env.JOB_DISCOVERY_HEADLESS !== 'false';
  }

  private getSlowMoMs() {
    return Number(process.env.JOB_DISCOVERY_SLOW_MO_MS ?? 0);
  }

  private async delayBetweenSources() {
    const delayMs = Number(process.env.JOB_DISCOVERY_SOURCE_DELAY_MS ?? 2000);

    if (delayMs <= 0) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  private readErrorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Unknown discovery error';
  }
}
