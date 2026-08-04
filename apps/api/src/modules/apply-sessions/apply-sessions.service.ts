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
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { JobLeadsService } from '../job-discovery/job-leads.service';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import {
  CreateApplySessionDto,
  ResumeApplySessionDto,
} from './apply-session.dto';
import { ApplySessionEntity, ApplySessionStats } from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { getJobApplyAdapter } from './browser-job-apply-adapters';
import { ApplyListingCandidate, createApplyLog } from './job-apply-adapter';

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
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  async create(dto: CreateApplySessionDto) {
    this.assertEnabled();

    const savedProfile = await this.getProfileForMerge();
    const queries = normalizeQueries(
      dto.queries,
      dto.query,
      savedProfile.defaultQueries,
    );
    const fitCriteria =
      dto.fitCriteria ??
      savedProfile.defaultFitCriteria ??
      (savedProfile.skills.length || savedProfile.preferredSkills.length
        ? {
            requiredSkills: savedProfile.skills,
            preferredSkills: savedProfile.preferredSkills,
            targetRoles: queries,
          }
        : undefined);
    this.validateCreateDto(dto, queries, Boolean(fitCriteria));

    const { profile, answerBank } = await this.resolveProfileAndAnswers(
      dto,
      savedProfile,
    );

    const session = this.sessionsRepository.create({
      source: dto.source,
      status: 'Pending',
      criteria: {
        query: queries[0],
        queries,
        location: dto.location ?? savedProfile.profile.location,
        limit: dto.limit ?? 10,
        relevanceMode: dto.relevanceMode,
        minFitScore: dto.minFitScore ?? 70,
        naukriMode: dto.naukriMode ?? 'search',
        fitCriteria,
      },
      profile,
      answerBank,
      autoFollowup: dto.autoFollowup ?? null,
      stats: emptyStats(),
      logs: [
        createApplyLog(
          'info',
          `Apply session created with queries: ${queries.join(' | ') || '(none)'}`,
        ),
      ],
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

  async remove(id: string) {
    const session = await this.requireSession(id);
    await this.itemsRepository.delete({ session: { id } });
    await this.sessionsRepository.remove(session);
    return { deleted: true, id };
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
        const queries = session.criteria.queries?.length
          ? session.criteria.queries
          : session.criteria.query
            ? [session.criteria.query]
            : [];

        const collectedListings: ApplyListingCandidate[] = [];
        const seenUrls = new Set<string>();
        const collectionLogs: ApplySessionEntity['logs'] = [];

        if (session.criteria.naukriMode === 'recommended' && !queries.length) {
          const collected = await adapter.collectListings({
            page,
            location: session.criteria.location,
            limit: session.criteria.limit,
            naukriMode: session.criteria.naukriMode,
          });
          collectionLogs.push(...collected.logs);
          for (const listing of collected.listings) {
            if (seenUrls.has(listing.url)) {
              continue;
            }
            seenUrls.add(listing.url);
            collectedListings.push(listing);
          }
        } else {
          for (const query of queries) {
            const collected = await adapter.collectListings({
              page,
              query,
              location: session.criteria.location,
              limit: session.criteria.limit,
              naukriMode: session.criteria.naukriMode,
            });
            collectionLogs.push(
              createApplyLog('info', `Search query: ${query}`),
              ...collected.logs,
            );
            for (const listing of collected.listings) {
              if (seenUrls.has(listing.url)) {
                continue;
              }
              seenUrls.add(listing.url);
              collectedListings.push(listing);
            }
          }
        }

        listings = collectedListings.slice(0, session.criteria.limit);
        session.logs = [...session.logs, ...collectionLogs];
        session.stats = {
          ...session.stats,
          discovered: listings.length,
        };
        await this.sessionsRepository.save(session);

        const loginIssue = await detectLoginWall(page, session.source);
        if (loginIssue) {
          await this.failSession(sessionId, loginIssue);
          return;
        }

        if (listings.length === 0) {
          await this.failSession(
            sessionId,
            'No job listings were found. Confirm you are logged in (storage-state), your search queries, and that APPLY_SESSIONS_HEADLESS=false while debugging.',
          );
          return;
        }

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
        if (
          session &&
          (session.status === 'Failed' || session.status === 'Paused') &&
          !this.isHeadless()
        ) {
          await this.delayKeepOpen();
        }
        await browser.close().catch(() => undefined);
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
      locations: session.criteria.location ? [session.criteria.location] : [],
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
    if (
      session.status === 'Cancelled' ||
      session.status === 'Paused' ||
      session.status === 'Failed'
    ) {
      return;
    }

    if (session.stats.discovered === 0) {
      await this.failSession(
        sessionId,
        'Apply session finished with zero discovered jobs.',
      );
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

  private async bumpStat(sessionId: string, key: keyof ApplySessionStats) {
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

  private validateCreateDto(
    dto: CreateApplySessionDto,
    queries: string[],
    hasFitCriteria: boolean,
  ) {
    if (dto.source === 'linkedin' && queries.length === 0) {
      throw new BadRequestException(
        'query or queries is required for LinkedIn sessions',
      );
    }

    if (
      dto.source === 'naukri' &&
      dto.naukriMode !== 'recommended' &&
      queries.length === 0
    ) {
      throw new BadRequestException(
        'query or queries is required for Naukri search sessions',
      );
    }

    if (
      dto.relevanceMode === 'fit_score' &&
      !hasFitCriteria &&
      queries.length === 0
    ) {
      throw new BadRequestException(
        'fitCriteria, skills on your saved profile, or at least one search query is required when relevanceMode is fit_score',
      );
    }
  }

  private async resolveProfileAndAnswers(
    dto: CreateApplySessionDto,
    saved?: Awaited<ReturnType<ApplySessionsService['getProfileForMerge']>>,
  ) {
    const savedProfile = saved ?? (await this.getProfileForMerge());
    const mergedProfile: CandidateProfileDto = {
      fullName:
        dto.profile?.fullName?.trim() || savedProfile.profile.fullName || '',
      email: dto.profile?.email?.trim() || savedProfile.profile.email || '',
      phone: dto.profile?.phone ?? savedProfile.profile.phone,
      location: dto.profile?.location ?? savedProfile.profile.location,
      linkedInUrl: dto.profile?.linkedInUrl ?? savedProfile.profile.linkedInUrl,
      githubUrl: dto.profile?.githubUrl ?? savedProfile.profile.githubUrl,
      portfolioUrl:
        dto.profile?.portfolioUrl ?? savedProfile.profile.portfolioUrl,
      resumePath: dto.profile?.resumePath ?? savedProfile.profile.resumePath,
      coverLetter: dto.profile?.coverLetter ?? savedProfile.profile.coverLetter,
    };

    if (!mergedProfile.fullName || !mergedProfile.email) {
      throw new BadRequestException(
        'fullName and email are required. Save a candidate profile or include them in the request.',
      );
    }

    return {
      profile: mergedProfile,
      answerBank: {
        ...savedProfile.answerBank,
        ...(dto.answerBank ?? {}),
      },
    };
  }

  private async getProfileForMerge(): Promise<{
    profile: Partial<CandidateProfileDto>;
    answerBank: Record<string, string>;
    skills: string[];
    preferredSkills: string[];
    defaultQueries: string[];
    defaultFitCriteria: FitScoreCriteriaDto | null;
  }> {
    const candidate = await this.candidateMemoryService.getCandidate();
    const skills = normalizeStringList([
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
      ...(candidate.cloudSkills ?? []),
      ...(candidate.devopsSkills ?? []),
    ]);
    const preferredSkills = normalizeStringList(candidate.aiSkills ?? []);
    const defaultQueries = normalizeStringList(candidate.preferredRoles ?? []);

    return {
      profile: {
        fullName: candidate.fullName ?? undefined,
        email: candidate.email ?? undefined,
        phone: candidate.phone ?? undefined,
        location: candidate.location ?? undefined,
        linkedInUrl: candidate.linkedinUrl ?? undefined,
        githubUrl: candidate.githubUrl ?? undefined,
        portfolioUrl: candidate.portfolioUrl ?? undefined,
        resumePath: candidate.resumeFileId ?? undefined,
      },
      answerBank: candidate.screeningAnswers ?? {},
      skills,
      preferredSkills,
      defaultQueries,
      defaultFitCriteria:
        skills.length || preferredSkills.length || defaultQueries.length
          ? {
              targetRoles: defaultQueries,
              requiredSkills: skills,
              preferredSkills,
              locations: candidate.preferredLocations ?? [],
            }
          : null,
    };
  }

  private assertEnabled() {
    if (process.env.APPLY_SESSIONS_ENABLED !== 'true') {
      throw new BadRequestException(
        'Apply sessions are disabled. Set APPLY_SESSIONS_ENABLED=true to run browser apply sessions.',
      );
    }
  }

  private async createBrowserContext(
    browser: Browser,
  ): Promise<BrowserContext> {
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

  private async delayKeepOpen() {
    const delayMs = Number(process.env.APPLY_SESSIONS_KEEP_OPEN_MS ?? 8000);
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

function normalizeStringList(values?: string[] | null) {
  if (!values) {
    return [] as string[];
  }

  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown apply session error';
}

function normalizeQueries(
  queries?: string[],
  query?: string,
  defaults: string[] = [],
) {
  const fromRequest = [...(queries ?? []), ...(query ? [query] : [])];
  const values = fromRequest.length > 0 ? fromRequest : defaults;

  return [
    ...new Set(
      values
        .flatMap((value) => value.split(/[\n,]+/))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

async function detectLoginWall(
  page: Page,
  source: ApplySessionEntity['source'],
): Promise<string | null> {
  const url = page.url().toLowerCase();
  const passwordCount = await page
    .locator('input[type="password"]')
    .count()
    .catch(() => 0);
  const listingCount = await page
    .locator(
      source === 'naukri'
        ? '.srp-jobtuple-wrapper, .jobTuple, article.jobTuple, .cust-job-tuple'
        : '.jobs-search-results__list-item, .job-card-container, li.jobs-search-results__list-item',
    )
    .count()
    .catch(() => 0);

  if (source === 'naukri') {
    const onLoginPage =
      url.includes('/nlogin') ||
      url.includes('/login') ||
      url.includes('mnjuser/login') ||
      url.includes('register');
    if (onLoginPage || (passwordCount > 0 && listingCount === 0)) {
      return 'Naukri appears to require login. Create a Playwright storage-state while logged in and set APPLY_SESSIONS_STORAGE_STATE_PATH (see docs). Session marked Failed — not Completed.';
    }
  }

  if (source === 'linkedin') {
    const onLoginPage =
      url.includes('/login') ||
      url.includes('/uas/login') ||
      url.includes('authwall') ||
      url.includes('/checkpoint');
    if (onLoginPage || (passwordCount > 0 && listingCount === 0)) {
      return 'LinkedIn appears to require login. Create a Playwright storage-state while logged in and set APPLY_SESSIONS_STORAGE_STATE_PATH (see docs). Session marked Failed — not Completed.';
    }
  }

  return null;
}
