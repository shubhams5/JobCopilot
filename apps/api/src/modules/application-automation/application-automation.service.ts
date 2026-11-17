import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir } from 'node:fs/promises';
import { Browser, BrowserContext, chromium } from 'playwright';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { JobLeadEntity, JobLeadSource } from '../job-discovery/job-lead.entity';
import {
  ApplicationFormAdapter,
  createAutomationLog,
} from './application-form-adapter';
import { FillApplicationFormDto } from './application-automation.dto';
import { AutomationRunEntity } from './automation-run.entity';
import {
  IndeedApplicationFormAdapter,
  LinkedInApplicationFormAdapter,
  ManualApplicationFormAdapter,
  NaukriApplicationFormAdapter,
} from './browser-application-form-adapters';
import { EXTENSION_ONLY_APPLICATION_MESSAGE } from './extension-only-hosts';

@Injectable()
export class ApplicationAutomationService {
  private readonly adapters = new Map<JobLeadSource, ApplicationFormAdapter>(
    [
      new LinkedInApplicationFormAdapter(),
      new IndeedApplicationFormAdapter(),
      new NaukriApplicationFormAdapter(),
      new ManualApplicationFormAdapter(),
    ].map((adapter) => [adapter.source, adapter]),
  );

  constructor(
    @InjectRepository(AutomationRunEntity)
    private readonly automationRunsRepository: Repository<AutomationRunEntity>,
    @InjectRepository(JobLeadEntity)
    private readonly jobLeadsRepository: Repository<JobLeadEntity>,
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
  ) {}

  async fillFromJobLead(jobLeadId: string, dto: FillApplicationFormDto) {
    if (!this.isAutomationEnabled()) {
      throw new BadRequestException(
        'Application form automation is disabled. Set APPLICATION_AUTOMATION_ENABLED=true to run browser-based form filling.',
      );
    }

    const jobLead = await this.requireJobLead(jobLeadId);
    if (jobLead.source === 'linkedin' || jobLead.source === 'naukri') {
      throw new BadRequestException(EXTENSION_ONLY_APPLICATION_MESSAGE);
    }
    const adapter = this.adapters.get(jobLead.source);

    if (!adapter) {
      throw new BadRequestException(
        `No form automation adapter registered for ${jobLead.source}`,
      );
    }

    const run = await this.createRun(jobLead);
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;

    try {
      await this.markRunning(run);
      browser = await chromium.launch({
        headless: this.isHeadless(),
        slowMo: this.getSlowMoMs(),
      });
      context = await this.createContext(browser);
      const page = await context.newPage();

      await page.goto(jobLead.url, {
        waitUntil: 'domcontentloaded',
        timeout: this.getNavigationTimeoutMs(),
      });

      const result = await adapter.fill({
        page,
        jobLead,
        profile: dto.profile,
      });

      const screenshotPath = await this.captureScreenshot(page, run.id);
      run.status = 'Awaiting confirmation';
      run.logs = [
        ...run.logs,
        ...result.logs,
        createAutomationLog(
          'info',
          'Form filling completed in assistive mode. Review and submit manually.',
        ),
      ];
      run.fields = result.fields;
      run.screenshotPath = screenshotPath;
      run.finishedAt = new Date();

      await this.automationRunsRepository.save(run);
      return this.findOne(run.id);
    } catch (error) {
      run.status = 'Failed';
      run.errorMessage = this.readErrorMessage(error);
      run.logs = [
        ...run.logs,
        createAutomationLog('error', run.errorMessage),
      ];
      run.finishedAt = new Date();
      await this.automationRunsRepository.save(run);
      return this.findOne(run.id);
    } finally {
      await context?.close();
      await browser?.close();
    }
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

  private async requireJobLead(id: string) {
    const jobLead = await this.jobLeadsRepository.findOne({
      where: { id },
      relations: {
        application: true,
      },
    });

    if (!jobLead) {
      throw new NotFoundException(`Job lead ${id} not found`);
    }

    return jobLead;
  }

  private async createRun(jobLead: JobLeadEntity) {
    const application = jobLead.application?.id
      ? await this.applicationsRepository.findOne({
          where: { id: jobLead.application.id },
        })
      : null;
    const run = this.automationRunsRepository.create({
      jobLead,
      application,
      source: jobLead.source,
      status: 'Pending',
      logs: [
        createAutomationLog(
          'info',
          `Created automation run for ${jobLead.company} - ${jobLead.title}.`,
        ),
      ],
      fields: [],
    });

    return this.automationRunsRepository.save(run);
  }

  private async markRunning(run: AutomationRunEntity) {
    run.status = 'Running';
    run.startedAt = new Date();
    run.logs = [
      ...run.logs,
      createAutomationLog('info', 'Launching browser automation.'),
    ];
    await this.automationRunsRepository.save(run);
  }

  private async createContext(browser: Browser) {
    return browser.newContext({
      userAgent:
        process.env.APPLICATION_AUTOMATION_USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      viewport: {
        width: Number(process.env.APPLICATION_AUTOMATION_VIEWPORT_WIDTH ?? 1366),
        height: Number(process.env.APPLICATION_AUTOMATION_VIEWPORT_HEIGHT ?? 768),
      },
    });
  }

  private async captureScreenshot(
    page: {
      screenshot: (options: { path: string; fullPage: boolean }) => Promise<Buffer>;
    },
    runId: string,
  ) {
    const screenshotDir =
      process.env.APPLICATION_AUTOMATION_SCREENSHOT_DIR ||
      'apps/api/automation-artifacts';
    const screenshotPath = `${screenshotDir}/${runId}.png`;

    await mkdir(screenshotDir, { recursive: true });
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
    });

    return screenshotPath;
  }

  private isAutomationEnabled() {
    return process.env.APPLICATION_AUTOMATION_ENABLED === 'true';
  }

  private isHeadless() {
    return process.env.APPLICATION_AUTOMATION_HEADLESS !== 'false';
  }

  private getSlowMoMs() {
    return Number(process.env.APPLICATION_AUTOMATION_SLOW_MO_MS ?? 0);
  }

  private getNavigationTimeoutMs() {
    return Number(process.env.APPLICATION_AUTOMATION_NAVIGATION_TIMEOUT_MS ?? 30000);
  }

  private readErrorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Unknown automation error';
  }
}
