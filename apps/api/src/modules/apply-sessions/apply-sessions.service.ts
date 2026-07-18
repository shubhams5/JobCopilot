import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { CandidateProfileService } from '../candidate-profile/candidate-profile.service';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { JobLeadsService } from '../job-discovery/job-leads.service';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import {
  CreateApplySessionDto,
  ResumeApplySessionDto,
} from './apply-session.dto';
import {
  ApplySessionEntity,
  ApplySessionStats,
} from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { getJobApplyAdapter } from './browser-job-apply-adapters';
import {
  ApplyListingCandidate,
  createApplyLog,
} from './job-apply-adapter';

@Injectable()
export class ApplySessionsService {
  private readonly activeSessionIds = new Set<string>();

  constructor(
    @InjectRepository(ApplySessionEntity)
    private readonly sessionsRepository: Repository<ApplySessionEntity>,
    @InjectRepository(ApplySessionItemEntity)
    private readonly itemsRepository: Repository<ApplySessionItemEntity>,
    private readonly jobLeadsService: JobLeadsService,
    private readonly fitScoringService: FitScoringService,
    private readonly applicationsService: ApplicationsService,
    private readonly candidateProfileService: CandidateProfileService,
  ) {}

  async create(dto: CreateApplySessionDto) {
    this.assertEnabled();
    this.validateCreateDto(dto);

    const { profile, answerBank } = await this.resolveProfileAndAnswers(dto);

    const session = this.sessionsRepository.create({
      source: dto.source,
      status: 'Pending',
      criteria: {
        query: dto.query,
        location: dto.location,
        limit: dto.limit ?? 10,
        relevanceMode: dto.relevanceMode,
        minFitScore: dto.minFitScore ?? 70,
        naukriMode: dto.naukriMode ?? 'search',
        fitCriteria: dto.fitCriteria,
      },
      profile,
      answerBank,
      autoFollowup: dto.autoFollowup ?? null,
      stats: emptyStats(),
      logs: [createApplyLog('info', 'Apply session created')],
    });

    const saved = await this.sessionsRepository.save(session);
    void this.runSession(saved.id).catch(async (error) => {
      await this.failSession(saved.id, readErrorMessage(error));
    });

    return this.findOne(saved.id);
  }

  async findAll() {
    const sessions = await this.sessionsRepository.find({
      order: { createdAt: 'DESC' },
      take: 25,
    });

    return Promise.all(sessions.map((session) => this.toResponse(session)));
  }

  async findOne(id: string) {
    const session = await this.requireSession(id);
    return this.toResponse(session);
  }

  async cancel(id: string) {
    const session = await this.requireSession(id);
    if (session.status === 'Completed' || session.status === 'Cancelled') {
      return this.toResponse(session);
    }

    session.status = 'Cancelled';
    session.logs = [
      ...session.logs,
      createApplyLog('warning', 'Apply session cancelled by user'),
    ];
    await this.sessionsRepository.save(session);
    return this.findOne(id);
  }

  async resume(id: string, dto: ResumeApplySessionDto = {}) {
    this.assertEnabled();
    const session = await this.requireSession(id);

    if (session.status !== 'Paused') {
      throw new BadRequestException(
        `Apply session ${id} is ${session.status} and cannot be resumed`,
      );
    }

    if (dto.answerBank) {
      session.answerBank = {
        ...session.answerBank,
        ...dto.answerBank,
      };
    }

    const pausedItem = await this.itemsRepository.findOne({
      where: {
        session: { id },
        status: 'PausedForQuestions',
      },
      order: { updatedAt: 'DESC' },
      relations: { jobLead: true },
    });

    if (pausedItem) {
      const resolution = dto.pausedItemResolution ?? 'skip';
      if (resolution === 'submitted' && pausedItem.jobLead) {
        await this.markItemSubmitted(session, pausedItem, pausedItem.jobLead);
      } else {
        pausedItem.status = 'Skipped';
        pausedItem.notes =
          pausedItem.notes ??
          'Skipped after pause; user did not confirm submit';
        await this.itemsRepository.save(pausedItem);
        session.stats = {
          ...session.stats,
          paused: Math.max(0, session.stats.paused - 1),
          skipped: session.stats.skipped + 1,
        };
      }
    }

    session.status = 'Running';
    session.logs = [
      ...session.logs,
      createApplyLog('info', 'Apply session resumed'),
    ];
    await this.sessionsRepository.save(session);

    void this.runSession(id, { resume: true }).catch(async (error) => {
      await this.failSession(id, readErrorMessage(error));
    });

    return this.findOne(id);
  }

  private async runSession(
    sessionId: string,
    options: { resume?: boolean } = {},
  ) {
    if (this.activeSessionIds.has(sessionId)) {
      return;
    }

    this.activeSessionIds.add(sessionId);
    let browser: Browser | null = null;

    try {
      const session = await this.requireSession(sessionId);
      if (session.status === 'Cancelled') {
        return;
      }

      session.status = 'Running';
      await this.sessionsRepository.save(session);

      const adapter = getJobApplyAdapter(session.source);
      browser = await chromium.launch({
        headless: this.isHeadless(),
        slowMo: this.getSlowMoMs(),
      });
      const context = await this.createBrowserContext(browser);
      const page = await context.newPage();

      let listings: ApplyListingCandidate[] = [];

      if (!options.resume) {
        const collected = await adapter.collectListings({
          page,
          query: session.criteria.query,
          location: session.criteria.location,
          limit: session.criteria.limit,
          naukriMode: session.criteria.naukriMode,
        });
        listings = collected.listings;
        session.logs = [...session.logs, ...collected.logs];
        session.stats = {
          ...session.stats,
          discovered: listings.length,
        };
        await this.sessionsRepository.save(session);

        for (const listing of listings) {
          const current = await this.requireSession(sessionId);
          if (current.status === 'Cancelled') {
            return;
          }

          const item = await this.createQueuedItem(current, listing);
          const decision = await this.evaluateRelevance(current, listing, item);
          if (!decision.eligible) {
            item.status = 'Skipped';
            item.notes = decision.reason;
            item.fitScore = decision.fitScore;
            await this.itemsRepository.save(item);
            await this.bumpStat(sessionId, 'skipped');
            continue;
          }

          item.fitScore = decision.fitScore;
          item.status = 'Queued';
          item.jobLead = decision.jobLead;
          await this.itemsRepository.save(item);
        }
      }

      const sessionForBulk = await this.requireSession(sessionId);
      const eligibleItems = await this.itemsRepository.find({
        where: {
          session: { id: sessionId },
          status: 'Queued',
        },
        relations: { jobLead: true },
        order: { createdAt: 'ASC' },
      });

      if (
        sessionForBulk.source === 'naukri' &&
        sessionForBulk.criteria.naukriMode === 'recommended' &&
        adapter.tryBulkApply &&
        eligibleItems.length > 0 &&
        !options.resume
      ) {
        const bulk = await adapter.tryBulkApply({
          page,
          listings: eligibleItems.map((item) => ({
            title: item.title,
            company: item.company,
            url: item.externalUrl,
            easyApply: true,
          })),
        });
        sessionForBulk.logs = [...sessionForBulk.logs, ...bulk.logs];
        await this.sessionsRepository.save(sessionForBulk);

        if (bulk.applied) {
          for (const item of eligibleItems.slice(0, 5)) {
            if (item.jobLead) {
              await this.markItemSubmitted(sessionForBulk, item, item.jobLead);
            }
          }
          await this.completeIfDone(sessionId);
          return;
        }
      }

      const queuedItems = await this.itemsRepository.find({
        where: {
          session: { id: sessionId },
          status: 'Queued',
        },
        relations: { jobLead: true },
        order: { createdAt: 'ASC' },
      });

      for (const item of queuedItems) {
        const current = await this.requireSession(sessionId);
        if (current.status === 'Cancelled') {
          return;
        }

        item.status = 'Filling';
        await this.itemsRepository.save(item);

        const listing: ApplyListingCandidate = {
          title: item.title,
          company: item.company,
          url: item.externalUrl,
          easyApply: true,
          description: item.jobLead?.description,
        };

        const outcome = await adapter.applyToListing({
          page,
          listing,
          profile: current.profile,
          answerBank: current.answerBank,
          screenshotDir: this.getScreenshotDir(),
          sessionItemId: item.id,
        });

        current.logs = [...current.logs, ...outcome.logs];
        item.fields = outcome.fields;
        item.questions = outcome.questions;
        item.screenshotPath = outcome.screenshotPath;

        if (outcome.unansweredRequired) {
          item.status = 'PausedForQuestions';
          item.notes = 'Paused for unanswered screening questions';
          await this.itemsRepository.save(item);
          current.status = 'Paused';
          current.stats = {
            ...current.stats,
            paused: current.stats.paused + 1,
          };
          await this.sessionsRepository.save(current);
          return;
        }

        if (!outcome.submitted) {
          item.status = 'Failed';
          item.notes = 'Apply flow did not confirm submission';
          await this.itemsRepository.save(item);
          await this.bumpStat(sessionId, 'failed');
          await this.sessionsRepository.save(current);
          await this.delayBetweenJobs();
          continue;
        }

        if (!item.jobLead) {
          item.status = 'Failed';
          item.notes = 'Missing job lead for submitted application';
          await this.itemsRepository.save(item);
          await this.bumpStat(sessionId, 'failed');
          continue;
        }

        await this.markItemSubmitted(current, item, item.jobLead);
        await this.delayBetweenJobs();
      }

      await this.completeIfDone(sessionId);
    } finally {
      this.activeSessionIds.delete(sessionId);
      if (browser) {
        const session = await this.sessionsRepository.findOne({
          where: { id: sessionId },
        });
        if (session?.status !== 'Paused') {
          await browser.close().catch(() => undefined);
        } else {
          // Keep browser open briefly for user review; still close to avoid leaks in API process.
          // Headless=false sessions should be resumed quickly.
          await browser.close().catch(() => undefined);
        }
      }
    }
  }

  private async evaluateRelevance(
    session: ApplySessionEntity,
    listing: ApplyListingCandidate,
    item: ApplySessionItemEntity,
  ) {
    const jobLead = await this.jobLeadsService.create({
      source: session.source,
      title: listing.title,
      company: listing.company,
      url: listing.url,
      location: listing.location,
      description: listing.description,
      externalId: listing.externalId,
    });

    if (session.criteria.relevanceMode === 'search_only') {
      return {
        eligible: true,
        jobLead: jobLead as JobLeadEntity,
        fitScore: undefined as number | undefined,
        reason: undefined as string | undefined,
      };
    }

    const fitCriteria = session.criteria.fitCriteria ?? {
      targetRoles: session.criteria.query ? [session.criteria.query] : [],
      locations: session.criteria.location
        ? [session.criteria.location]
        : [],
    };

    const fitScore = await this.fitScoringService.scoreJobLead(
      jobLead as JobLeadEntity,
      fitCriteria,
    );

    if (fitScore.score < session.criteria.minFitScore) {
      return {
        eligible: false,
        jobLead: jobLead as JobLeadEntity,
        fitScore: fitScore.score,
        reason: `Fit score ${fitScore.score} below minimum ${session.criteria.minFitScore}`,
      };
    }

    item.fitScore = fitScore.score;
    return {
      eligible: true,
      jobLead: jobLead as JobLeadEntity,
      fitScore: fitScore.score,
      reason: undefined as string | undefined,
    };
  }

  private async createQueuedItem(
    session: ApplySessionEntity,
    listing: ApplyListingCandidate,
  ) {
    const item = this.itemsRepository.create({
      session,
      externalUrl: listing.url,
      title: listing.title,
      company: listing.company,
      status: 'Queued',
      fields: [],
      questions: [],
    });
    return this.itemsRepository.save(item);
  }

  private async markItemSubmitted(
    session: ApplySessionEntity,
    item: ApplySessionItemEntity,
    jobLead: JobLeadEntity,
  ) {
    const application = await this.applicationsService.create({
      company: jobLead.company,
      role: jobLead.title,
      status: ApplicationStatus.APPLIED,
      jobLink: jobLead.url,
      notes: `Applied via apply session ${session.id}`,
      autoFollowup: session.autoFollowup ?? undefined,
    });

    await this.jobLeadsService.updateStatus(jobLead.id, { status: 'Applied' });

    item.status = 'Submitted';
    item.application = application;
    item.jobLead = jobLead;
    item.notes = item.notes ?? 'Application submitted and saved';
    await this.itemsRepository.save(item);
    await this.bumpStat(session.id, 'applied');
  }

  private async completeIfDone(sessionId: string) {
    const session = await this.requireSession(sessionId);
    if (session.status === 'Cancelled' || session.status === 'Paused') {
      return;
    }

    const remaining = await this.itemsRepository.count({
      where: [
        { session: { id: sessionId }, status: 'Queued' },
        { session: { id: sessionId }, status: 'Filling' },
        { session: { id: sessionId }, status: 'PausedForQuestions' },
      ],
    });

    if (remaining === 0) {
      session.status = 'Completed';
      session.logs = [
        ...session.logs,
        createApplyLog('info', 'Apply session completed'),
      ];
      await this.sessionsRepository.save(session);
    }
  }

  private async bumpStat(
    sessionId: string,
    key: keyof ApplySessionStats,
  ) {
    const session = await this.requireSession(sessionId);
    session.stats = {
      ...session.stats,
      [key]: session.stats[key] + 1,
    };
    await this.sessionsRepository.save(session);
  }

  private async failSession(sessionId: string, message: string) {
    const session = await this.sessionsRepository.findOne({
      where: { id: sessionId },
    });
    if (!session) {
      return;
    }

    session.status = 'Failed';
    session.errorMessage = message;
    session.logs = [...session.logs, createApplyLog('error', message)];
    await this.sessionsRepository.save(session);
  }

  private async requireSession(id: string) {
    const session = await this.sessionsRepository.findOne({
      where: { id },
      relations: {
        items: {
          jobLead: true,
          application: true,
        },
      },
      order: {
        items: {
          createdAt: 'ASC',
        },
      },
    });

    if (!session) {
      throw new NotFoundException(`Apply session ${id} not found`);
    }

    return session;
  }

  private async toResponse(session: ApplySessionEntity) {
    const full = session.items
      ? session
      : await this.requireSession(session.id);

    return {
      id: full.id,
      source: full.source,
      status: full.status,
      criteria: full.criteria,
      profile: {
        fullName: full.profile.fullName,
        email: full.profile.email,
        phone: full.profile.phone,
        location: full.profile.location,
        linkedInUrl: full.profile.linkedInUrl,
        githubUrl: full.profile.githubUrl,
        portfolioUrl: full.profile.portfolioUrl,
        resumePath: full.profile.resumePath,
        coverLetter: full.profile.coverLetter,
      },
      answerBank: full.answerBank,
      autoFollowup: full.autoFollowup ?? null,
      stats: full.stats,
      logs: full.logs,
      errorMessage: full.errorMessage ?? null,
      items: (full.items ?? []).map((item) => ({
        id: item.id,
        title: item.title,
        company: item.company,
        externalUrl: item.externalUrl,
        status: item.status,
        fitScore: item.fitScore ?? null,
        fields: item.fields,
        questions: item.questions,
        screenshotPath: item.screenshotPath ?? null,
        notes: item.notes ?? null,
        jobLeadId: item.jobLead?.id ?? null,
        applicationId: item.application?.id ?? null,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
      createdAt: full.createdAt.toISOString(),
      updatedAt: full.updatedAt.toISOString(),
    };
  }

  private validateCreateDto(dto: CreateApplySessionDto) {
    if (dto.source === 'linkedin' && !dto.query?.trim()) {
      throw new BadRequestException('query is required for LinkedIn sessions');
    }

    if (
      dto.source === 'naukri' &&
      dto.naukriMode !== 'recommended' &&
      !dto.query?.trim()
    ) {
      throw new BadRequestException(
        'query is required for Naukri search sessions',
      );
    }

    if (dto.relevanceMode === 'fit_score' && !dto.fitCriteria && !dto.query) {
      throw new BadRequestException(
        'fitCriteria or query is required when relevanceMode is fit_score',
      );
    }
  }

  private async resolveProfileAndAnswers(dto: CreateApplySessionDto) {
    const saved = await this.candidateProfileService.getProfileForMerge();
    const mergedProfile: CandidateProfileDto = {
      fullName: dto.profile?.fullName?.trim() || saved.profile.fullName || '',
      email: dto.profile?.email?.trim() || saved.profile.email || '',
      phone: dto.profile?.phone ?? saved.profile.phone,
      location: dto.profile?.location ?? saved.profile.location,
      linkedInUrl: dto.profile?.linkedInUrl ?? saved.profile.linkedInUrl,
      githubUrl: dto.profile?.githubUrl ?? saved.profile.githubUrl,
      portfolioUrl: dto.profile?.portfolioUrl ?? saved.profile.portfolioUrl,
      resumePath: dto.profile?.resumePath ?? saved.profile.resumePath,
      coverLetter: dto.profile?.coverLetter ?? saved.profile.coverLetter,
    };

    if (!mergedProfile.fullName || !mergedProfile.email) {
      throw new BadRequestException(
        'fullName and email are required. Save a candidate profile or include them in the request.',
      );
    }

    return {
      profile: mergedProfile,
      answerBank: {
        ...saved.answerBank,
        ...(dto.answerBank ?? {}),
      },
    };
  }

  private assertEnabled() {
    if (process.env.APPLY_SESSIONS_ENABLED !== 'true') {
      throw new BadRequestException(
        'Apply sessions are disabled. Set APPLY_SESSIONS_ENABLED=true to run browser apply sessions.',
      );
    }
  }

  private async createBrowserContext(browser: Browser): Promise<BrowserContext> {
    const storageState =
      process.env.APPLY_SESSIONS_STORAGE_STATE_PATH ||
      process.env.APPLICATION_AUTOMATION_STORAGE_STATE_PATH;

    return browser.newContext({
      storageState: storageState || undefined,
      userAgent:
        process.env.APPLY_SESSIONS_USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: {
        width: Number(process.env.APPLY_SESSIONS_VIEWPORT_WIDTH ?? 1366),
        height: Number(process.env.APPLY_SESSIONS_VIEWPORT_HEIGHT ?? 768),
      },
    });
  }

  private isHeadless() {
    return process.env.APPLY_SESSIONS_HEADLESS !== 'false';
  }

  private getSlowMoMs() {
    return Number(process.env.APPLY_SESSIONS_SLOW_MO_MS ?? 0);
  }

  private getScreenshotDir() {
    const directory =
      process.env.APPLY_SESSIONS_SCREENSHOT_DIR ||
      join(process.cwd(), 'automation-artifacts', 'apply-sessions');
    mkdirSync(directory, { recursive: true });
    return directory;
  }

  private async delayBetweenJobs() {
    const delayMs = Number(process.env.APPLY_SESSIONS_JOB_DELAY_MS ?? 2000);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function emptyStats(): ApplySessionStats {
  return {
    discovered: 0,
    skipped: 0,
    applied: 0,
    paused: 0,
    failed: 0,
  };
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown apply session error';
}
