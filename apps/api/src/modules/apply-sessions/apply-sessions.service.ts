import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { Browser, Page } from 'playwright';
import { Observable } from 'rxjs';
import { Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { JobLeadsService } from '../job-discovery/job-leads.service';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import { JobLeadEntity, JobLeadSource } from '../job-discovery/job-lead.entity';
import { AiFieldMapperService } from './ai-field-mapper.service';
import { ApplyProgressEvent, ApplyProgressHub } from './apply-progress.hub';
import {
  CreateApplySessionDto,
  ResumeApplySessionDto,
  ReviewApplySessionDto,
} from './apply-session.dto';
import {
  ApplySessionEntity,
  ApplySessionMode,
  ApplySessionSource,
  ApplySessionStats,
} from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { getJobApplyAdapter } from './browser-job-apply-adapters';
import { CoverLetterService } from './cover-letter.service';
import { EXTENSION_ONLY_APPLICATION_MESSAGE } from '../application-automation/extension-only-hosts';
import { ApplyBrowserContextService } from './form-engine/browser-context';
import { FormDetectorService } from './form-engine/form-detector.service';
import { FormFillerService } from './form-engine/form-filler.service';
import { ApplyListingCandidate, createApplyLog } from './job-apply-adapter';
import {
  clusterNameFromId,
  formatNaukriClusterNote,
  parseNaukriClusterFromNotes,
} from './naukri-recommended-tabs';
import { ResumeSelectorService } from './resume-selector.service';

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
    private readonly formDetector: FormDetectorService,
    private readonly formFiller: FormFillerService,
    private readonly fieldMapper: AiFieldMapperService,
    private readonly resumeSelector: ResumeSelectorService,
    private readonly coverLetterService: CoverLetterService,
    private readonly progressHub: ApplyProgressHub,
    private readonly browserContextService: ApplyBrowserContextService,
  ) {}

  async create(dto: CreateApplySessionDto) {
    this.assertEnabled();

    const mode: ApplySessionMode =
      dto.mode ??
      (dto.source === 'linkedin' || dto.source === 'naukri'
        ? 'discovery'
        : 'direct');

    const savedProfile = await this.getProfileForMerge();
    const queries = normalizeQueries(
      dto.queries,
      dto.query,
      mode === 'discovery' ? savedProfile.defaultQueries : [],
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
    this.validateCreateDto(dto, mode, queries, Boolean(fitCriteria));

    if (
      dto.executionMode !== 'extension' &&
      (dto.source === 'linkedin' || dto.source === 'naukri') &&
      !this.browserContextService.resolveStorageStatePath(dto.source)
    ) {
      throw new BadRequestException(
        `No Playwright storage-state file found for ${dto.source}. Create one while logged in and set APPLY_SESSIONS_${dto.source.toUpperCase()}_STORAGE_STATE_PATH or APPLY_SESSIONS_STORAGE_STATE_PATH. Example: corepack pnpm --filter api exec playwright codegen https://www.${dto.source === 'naukri' ? 'naukri' : 'linkedin'}.com --save-storage=./storage-state.${dto.source}.json`,
      );
    }

    const { profile, answerBank } = await this.resolveProfileAndAnswers(
      dto,
      savedProfile,
    );

    const resume = await this.resumeSelector.recommend({
      jobTitle: dto.jobTitle,
      jobDescription: dto.jobDescription,
      overrideResumeFileId: dto.resumeFileId ?? dto.profile?.resumeFileId,
    });
    if (resume?.resumeFileId) {
      profile.resumeFileId = resume.resumeFileId;
    }

    const requireCoverLetter = Boolean(dto.requireCoverLetter);
    const coverLetter = await this.coverLetterService.generate({
      jobTitle: dto.jobTitle,
      companyName: dto.companyName,
      jobDescription: dto.jobDescription,
      required: requireCoverLetter || Boolean(dto.coverLetter?.trim()),
      existing: dto.coverLetter ?? dto.profile?.coverLetter,
    });
    if (coverLetter) {
      profile.coverLetter = coverLetter;
    }

    const relevanceMode = dto.relevanceMode ?? 'search_only';
    const session = this.sessionsRepository.create({
      source: dto.source,
      status: 'Pending',
      criteria: {
        mode,
        jobUrl: dto.jobUrl,
        query: queries[0],
        queries,
        location: dto.location ?? savedProfile.profile.location,
        limit: dto.limit ?? (mode === 'direct' ? 1 : 10),
        relevanceMode,
        minFitScore: dto.minFitScore ?? 70,
        naukriMode: dto.naukriMode ?? 'search',
        executionMode: dto.executionMode ?? 'playwright',
        fitCriteria,
        requireCoverLetter,
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        jobDescription: dto.jobDescription,
      },
      profile,
      answerBank,
      resume: resume ?? null,
      coverLetter: coverLetter || null,
      autoFollowup: dto.autoFollowup ?? null,
      stats: emptyStats(),
      logs: [
        createApplyLog(
          'info',
          mode === 'direct'
            ? `Direct apply session created for ${dto.jobUrl}`
            : `Apply session created with queries: ${queries.join(' | ') || '(none)'}`,
        ),
      ],
    });

    const saved = await this.sessionsRepository.save(session);
    this.progressHub.emit(saved.id, {
      type: 'status',
      status: 'Pending',
      message: 'Apply session created',
    });

    if ((dto.executionMode ?? 'playwright') === 'extension') {
      saved.status = 'Running';
      saved.logs = [
        ...saved.logs,
        createApplyLog(
          'info',
          'Extension execution mode — waiting for in-browser assist (no Playwright)',
        ),
      ];
      await this.sessionsRepository.save(saved);
      return this.findOne(saved.id);
    }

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

  events(id: string): Observable<ApplyProgressEvent> {
    return this.progressHub.stream(id);
  }

  async review(id: string, dto: ReviewApplySessionDto) {
    const session = await this.requireSession(id);
    if (session.status !== 'Paused') {
      throw new BadRequestException(
        `Apply session ${id} is ${session.status} and cannot be reviewed`,
      );
    }

    const item = await this.findAwaitingReviewItem(id);
    if (!item) {
      throw new BadRequestException(
        `Apply session ${id} has no item awaiting review`,
      );
    }

    if (dto.answers) {
      item.answers = dto.answers;
    }
    if (dto.coverLetter !== undefined) {
      item.coverLetter = dto.coverLetter;
      session.coverLetter = dto.coverLetter;
      session.profile = {
        ...session.profile,
        coverLetter: dto.coverLetter,
      };
    }
    if (dto.resumeFileId !== undefined) {
      const resume = await this.resumeSelector.recommend({
        jobTitle: item.title,
        jobDescription:
          item.jobLead?.description ?? session.criteria.jobDescription,
        overrideResumeFileId: dto.resumeFileId,
      });
      item.resume = resume;
      session.resume = resume;
      if (resume?.resumeFileId) {
        session.profile = {
          ...session.profile,
          resumeFileId: resume.resumeFileId,
        };
      }
    }

    item.progress = {
      step: 'AwaitingReview',
      percent: 55,
      message: 'Review updates saved',
    };
    session.logs = [
      ...session.logs,
      createApplyLog('info', `Review updates saved for ${item.title}`),
    ];

    await this.itemsRepository.save(item);
    await this.sessionsRepository.save(session);

    this.progressHub.emit(id, {
      type: 'status',
      status: 'Paused',
      step: 'AwaitingReview',
      message: 'Review updates saved',
      payload: { itemId: item.id },
    });

    return this.findOne(id);
  }

  async submit(id: string) {
    this.assertEnabled();
    const session = await this.requireSession(id);
    if (session.source === 'linkedin' || session.source === 'naukri') {
      throw new BadRequestException(EXTENSION_ONLY_APPLICATION_MESSAGE);
    }
    if (session.status !== 'Paused') {
      throw new BadRequestException(
        `Apply session ${id} is ${session.status} and cannot be submitted`,
      );
    }

    const item = await this.findAwaitingReviewItem(id);
    if (!item) {
      throw new BadRequestException(
        `Apply session ${id} has no item awaiting review`,
      );
    }
    let browser: Browser | null = null;
    try {
      this.progressHub.emit(id, {
        type: 'step',
        step: 'Submitting',
        percent: 70,
        message: `Submitting ${item.title}`,
      });

      session.status = 'Running';
      item.status = 'Filling';
      item.progress = {
        step: 'Submitting',
        percent: 70,
        message: 'Reopening apply form for submit',
      };
      await this.itemsRepository.save(item);
      await this.sessionsRepository.save(session);

      const launched = await this.browserContextService.launch(session.source);
      browser = launched.browser;
      const { page } = launched;
      const adapter = getJobApplyAdapter(session.source);

      const listing: ApplyListingCandidate = {
        title: item.title,
        company: item.company,
        url: item.externalUrl,
        easyApply: true,
        description:
          item.jobLead?.description ?? session.criteria.jobDescription,
      };

      const opened = await adapter.openApplyUi({ page, listing });
      item.browserLog = [
        ...item.browserLog,
        ...opened.logs.map((log) => ({
          level: log.level,
          message: log.message,
          timestamp: log.timestamp,
        })),
      ];
      session.logs = [...session.logs, ...opened.logs];

      const fields =
        item.formState?.fields ?? (await this.formDetector.detect(page));
      const resumeFileId =
        item.resume?.resumeFileId ?? session.resume?.resumeFileId;
      const resolvedResume = resumeFileId
        ? await this.candidateMemoryService.resolveResumePathForCandidate(
            resumeFileId,
          )
        : null;
      const resumePath = resolvedResume?.filePath;
      const coverLetter =
        item.coverLetter ?? session.coverLetter ?? session.profile.coverLetter;

      const fillSummary = await this.formFiller.fill({
        sessionId: id,
        page,
        fields,
        answers: item.answers ?? [],
        resumePath,
        coverLetter: coverLetter ?? undefined,
      });

      item.fields = fillSummary.results.map((result) => ({
        field: result.label,
        selector:
          fields.find((candidate) => candidate.id === result.id)?.selector ??
          result.id,
        status:
          result.status === 'filled'
            ? 'filled'
            : result.status === 'skipped'
              ? 'skipped'
              : 'missing',
        reason: result.reason,
      }));

      if (!fillSummary.success) {
        const problems = [
          fillSummary.missingRequiredFields.length
            ? `Missing required: ${fillSummary.missingRequiredFields.join(', ')}`
            : '',
          fillSummary.failedCount
            ? `${fillSummary.failedCount} field(s) failed to fill`
            : '',
          fillSummary.validationMismatchCount
            ? `${fillSummary.validationMismatchCount} field(s) failed value verification`
            : '',
        ]
          .filter(Boolean)
          .join('; ');
        item.status = 'AwaitingReview';
        item.notes = `Submit blocked until form issues are resolved: ${problems}`;
        item.progress = {
          step: 'AwaitingReview',
          percent: fillSummary.progressPercent,
          message: item.notes,
        };
        await this.itemsRepository.save(item);
        session.status = 'Paused';
        session.logs = [
          ...session.logs,
          createApplyLog(
            'warning',
            `Blocked submit for ${item.title}: ${problems}`,
          ),
        ];
        await this.sessionsRepository.save(session);
        this.progressHub.emit(id, {
          type: 'status',
          step: 'AwaitingReview',
          percent: fillSummary.progressPercent,
          status: 'Paused',
          message: item.notes,
          payload: { itemId: item.id },
        });
        return this.findOne(id);
      }

      const submitResult = await this.formFiller.submit(page);
      if (
        submitResult.status === 'not_found' ||
        submitResult.status === 'blocked'
      ) {
        item.status = 'Failed';
        item.notes =
          submitResult.reason ?? 'Submit button was not found or click failed';
        item.progress = {
          step: 'Failed',
          percent: 100,
          message: item.notes,
        };
        await this.itemsRepository.save(item);
        session.stats = {
          ...session.stats,
          paused: Math.max(0, session.stats.paused - 1),
        };
        session.logs = [...session.logs, createApplyLog('error', item.notes)];
        await this.sessionsRepository.save(session);
        await this.bumpStat(id, 'failed');
        this.progressHub.emit(id, {
          type: 'error',
          message: item.notes,
          status: 'Failed',
        });
        await this.completeIfDone(id);
        this.continueQueuedIfAny(id);
        return this.findOne(id);
      }

      if (
        submitResult.status === 'unverified' ||
        submitResult.status === 'navigation_only'
      ) {
        const reason =
          submitResult.reason ??
          'Submission outcome could not be verified automatically; please confirm manually';
        item.status = 'AwaitingConfirmation';
        item.notes = reason;
        item.progress = {
          step: 'AwaitingConfirmation',
          percent: 90,
          message:
            'Could not verify submission automatically. Confirm whether the application was submitted.',
        };
        await this.itemsRepository.save(item);
        session.status = 'Paused';
        session.logs = [
          ...session.logs,
          createApplyLog(
            'warning',
            `Awaiting user confirmation for ${item.title}: ${reason}`,
          ),
        ];
        await this.sessionsRepository.save(session);
        this.progressHub.emit(id, {
          type: 'status',
          step: 'AwaitingConfirmation',
          percent: 90,
          status: 'Paused',
          message: item.progress.message,
          payload: { itemId: item.id },
        });
        return this.findOne(id);
      }

      session.stats = {
        ...session.stats,
        paused: Math.max(0, session.stats.paused - 1),
      };
      session.logs = [
        ...session.logs,
        createApplyLog(
          'info',
          `Verified submission for ${item.title}${submitResult.evidence ? ` (${submitResult.evidence.detail})` : ''}`,
        ),
      ];
      await this.sessionsRepository.save(session);
      await this.markItemSubmitted(
        session,
        item,
        item.jobLead,
        submitResult.evidence?.detail,
      );

      this.progressHub.emit(id, {
        type: 'status',
        step: 'Submitted',
        percent: 100,
        status: 'Submitted',
        message: `Submitted ${item.title}`,
        payload: { itemId: item.id },
      });

      await this.completeIfDone(id);
      this.continueQueuedIfAny(id);

      return this.findOne(id);
    } catch (error) {
      await this.failSession(id, readErrorMessage(error));
      throw error;
    } finally {
      if (browser) {
        await browser.close().catch(() => undefined);
      }
    }
  }

  async confirmBulkItem(
    sessionId: string,
    itemId: string,
    dto: { outcome: 'applied' | 'not_applied' },
  ) {
    const session = await this.requireSession(sessionId);
    const item = session.items?.find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new BadRequestException(
        `Apply session item ${itemId} is not awaiting confirmation`,
      );
    }

    if (item.status === 'Submitted' && dto.outcome === 'applied') {
      return this.findOne(sessionId);
    }
    if (item.status === 'Failed' && dto.outcome === 'not_applied') {
      return this.findOne(sessionId);
    }
    if (item.status !== 'AwaitingConfirmation') {
      throw new BadRequestException(
        `Apply session item ${itemId} is not awaiting confirmation`,
      );
    }

    if (dto.outcome === 'applied') {
      await this.markItemSubmitted(
        session,
        item,
        item.jobLead,
        'Application confirmed by user',
      );
    } else {
      item.status = 'Failed';
      item.notes = 'User confirmed the application was not submitted';
      item.progress = {
        step: 'Failed',
        percent: 100,
        message: item.notes,
      };
      await this.itemsRepository.save(item);
      await this.bumpStat(sessionId, 'failed');
    }

    const updated = await this.requireSession(sessionId);
    updated.stats = {
      ...updated.stats,
      paused: Math.max(0, updated.stats.paused - 1),
    };
    const hasUnconfirmedItems = updated.items?.some(
      (candidate) => candidate.status === 'AwaitingConfirmation',
    );
    updated.status = hasUnconfirmedItems ? 'Paused' : 'Running';
    await this.sessionsRepository.save(updated);

    if (!hasUnconfirmedItems) {
      await this.completeIfDone(sessionId);
    }

    return this.findOne(sessionId);
  }

  async removeItems(sessionId: string, itemIds: string[]) {
    if (itemIds.length === 0) {
      throw new BadRequestException('Select at least one job entry to remove');
    }

    const session = await this.requireSession(sessionId);
    const selectedIds = new Set(itemIds);
    const selectedItems = (session.items ?? []).filter((item) =>
      selectedIds.has(item.id),
    );
    if (selectedItems.length !== selectedIds.size) {
      throw new NotFoundException(
        'One or more selected jobs were not found in this apply session',
      );
    }

    const isActive =
      this.activeSessionIds.has(sessionId) ||
      ['Pending', 'Running', 'Paused'].includes(session.status);
    const canRemoveQueuedExtensionItems =
      session.criteria.executionMode === 'extension' &&
      selectedItems.every((item) => item.status === 'Queued');

    if (isActive && !canRemoveQueuedExtensionItems) {
      throw new BadRequestException(
        'Cancel or finish the apply session before removing in-progress job entries',
      );
    }

    if (isActive) {
      await this.cancel(sessionId);
    }

    await this.itemsRepository.delete(selectedItems.map((item) => item.id));
    return { deleted: selectedItems.length, sessionId };
  }

  async removeAllItems(sessionId: string) {
    const session = await this.requireSession(sessionId);
    if (
      this.activeSessionIds.has(sessionId) ||
      ['Pending', 'Running', 'Paused'].includes(session.status)
    ) {
      throw new BadRequestException(
        'Cancel or finish the apply session before deleting all job entries',
      );
    }

    const result = await this.itemsRepository.delete({
      session: { id: sessionId },
    });
    return { deleted: result.affected ?? 0, sessionId };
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
    this.progressHub.emit(id, {
      type: 'status',
      status: 'Cancelled',
      message: 'Apply session cancelled by user',
    });
    this.progressHub.complete(id);
    return this.findOne(id);
  }

  async remove(id: string) {
    const session = await this.requireSession(id);
    await this.itemsRepository.delete({ session: { id } });
    await this.sessionsRepository.remove(session);
    this.progressHub.complete(id);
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
      if (resolution === 'submitted') {
        session.stats = {
          ...session.stats,
          paused: Math.max(0, session.stats.paused - 1),
        };
        await this.sessionsRepository.save(session);
        await this.markItemSubmitted(
          session,
          pausedItem,
          pausedItem.jobLead,
          'Application confirmed by user on resume',
        );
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
    } else {
      const awaitingReview = await this.findAwaitingReviewItem(id);
      if (awaitingReview) {
        throw new BadRequestException(
          `Apply session ${id} is awaiting review. Use review/submit instead of resume.`,
        );
      }
    }

    session.status = 'Running';
    session.logs = [
      ...session.logs,
      createApplyLog('info', 'Apply session resumed'),
    ];
    await this.sessionsRepository.save(session);

    this.progressHub.emit(id, {
      type: 'status',
      status: 'Running',
      message: 'Apply session resumed',
    });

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

      if (session.criteria.executionMode === 'extension') {
        session.logs = [
          ...session.logs,
          createApplyLog(
            'info',
            'Skipping Playwright — session uses extension execution mode',
          ),
        ];
        await this.sessionsRepository.save(session);
        return;
      }

      session.status = 'Running';
      await this.sessionsRepository.save(session);
      this.progressHub.emit(sessionId, {
        type: 'status',
        status: 'Running',
        message: options.resume
          ? 'Resuming apply session'
          : 'Running apply session',
      });

      const adapter = getJobApplyAdapter(session.source);
      const launched = await this.browserContextService.launch(session.source);
      browser = launched.browser;
      const { page, context } = launched;
      session.logs = [
        ...session.logs,
        createApplyLog(
          'info',
          launched.storageStatePath
            ? `Using storage-state: ${launched.storageStatePath}`
            : 'No storage-state configured (guest browser session)',
        ),
      ];
      await this.sessionsRepository.save(session);

      const onLog = async (entry: ReturnType<typeof createApplyLog>) => {
        const current = await this.sessionsRepository.findOne({
          where: { id: sessionId },
        });
        if (!current) {
          return;
        }
        current.logs = [...current.logs, entry];
        await this.sessionsRepository.save(current);
        this.progressHub.emit(sessionId, {
          type: 'log',
          message: entry.message,
          payload: { level: entry.level },
        });
      };

      if (!options.resume) {
        await onLog(createApplyLog('info', 'Starting listing collection'));
        const mode = session.criteria.mode ?? 'discovery';
        const queries = session.criteria.queries?.length
          ? session.criteria.queries
          : session.criteria.query
            ? [session.criteria.query]
            : [];

        const experienceYears = await this.resolveExperienceYears();
        if (experienceYears != null) {
          await onLog(
            createApplyLog(
              'info',
              `Using experienceYears=${experienceYears} for Naukri search filters`,
            ),
          );
        }

        const collectedListings: ApplyListingCandidate[] = [];
        const seenUrls = new Set<string>();

        if (mode === 'direct') {
          const collected = await adapter.collectListings({
            page,
            query: session.criteria.jobTitle ?? session.criteria.query,
            location: session.criteria.location,
            experienceYears,
            limit: session.criteria.limit,
            naukriMode: session.criteria.naukriMode,
            jobUrl: session.criteria.jobUrl,
            onLog,
          });
          for (const listing of collected.listings) {
            collectedListings.push({
              ...listing,
              title:
                session.criteria.jobTitle?.trim() ||
                listing.title ||
                'Application',
              company:
                session.criteria.companyName?.trim() ||
                listing.company ||
                'Unknown company',
              description:
                session.criteria.jobDescription?.trim() || listing.description,
            });
          }
        } else if (session.criteria.naukriMode === 'recommended') {
          // Recommended is query-agnostic — hit it once. Never reopen it per query
          // (that was crashing the browser: "Target page ... has been closed").
          const discoverLimit = Math.max(session.criteria.limit * 10, 50);
          const collected = await adapter.collectListings({
            page,
            location: session.criteria.location,
            experienceYears,
            limit: session.criteria.limit,
            discoverLimit,
            naukriMode: 'recommended',
            onLog,
          });
          // Live logger already persisted adapter logs; avoid duplicating in final save.
          for (const listing of collected.listings) {
            if (seenUrls.has(listing.url)) {
              continue;
            }
            seenUrls.add(listing.url);
            collectedListings.push(listing);
          }
          await onLog(
            createApplyLog(
              'info',
              `Recommended candidate pool size=${collectedListings.length} (discoverLimit=${discoverLimit}, applyLimit=${session.criteria.limit})`,
            ),
          );

          if (collectedListings.length === 0) {
            const searchQueries =
              queries.length > 0 ? queries : ['software engineer'];
            await onLog(
              createApplyLog(
                'warning',
                'Naukri recommended returned 0 jobs; falling back to search mode',
              ),
            );
            for (const query of searchQueries) {
              if (collectedListings.length >= session.criteria.limit) {
                break;
              }
              await onLog(createApplyLog('info', `Search query: ${query}`));
              const collectedSearch = await adapter.collectListings({
                page,
                query,
                location: session.criteria.location,
                experienceYears,
                limit: session.criteria.limit,
                naukriMode: 'search',
                // Recommended path already opened the browser session.
                skipSessionWarmup: true,
                onLog,
              });
              for (const listing of collectedSearch.listings) {
                if (seenUrls.has(listing.url)) {
                  continue;
                }
                seenUrls.add(listing.url);
                collectedListings.push(listing);
              }
            }
          }
        } else {
          for (const [index, query] of queries.entries()) {
            await onLog(createApplyLog('info', `Search query: ${query}`));
            const collected = await adapter.collectListings({
              page,
              query,
              location: session.criteria.location,
              experienceYears,
              limit: session.criteria.limit,
              naukriMode: session.criteria.naukriMode,
              skipSessionWarmup: index > 0,
              onLog,
            });
            for (const listing of collected.listings) {
              if (seenUrls.has(listing.url)) {
                continue;
              }
              seenUrls.add(listing.url);
              collectedListings.push(listing);
            }
          }
        }

        const candidatePool = collectedListings;
        const latest = await this.requireSession(sessionId);
        latest.stats = {
          ...latest.stats,
          discovered: candidatePool.length,
        };
        await this.sessionsRepository.save(latest);

        this.progressHub.emit(sessionId, {
          type: 'log',
          message: `Discovered ${candidatePool.length} listings (will queue up to ${session.criteria.limit} eligible)`,
          payload: { discovered: candidatePool.length },
        });

        if (mode === 'direct' && session.criteria.jobUrl) {
          await page
            .goto(session.criteria.jobUrl, {
              waitUntil: 'domcontentloaded',
              timeout: Number(
                process.env.APPLY_SESSIONS_NAVIGATION_TIMEOUT_MS ?? 30000,
              ),
            })
            .catch(() => undefined);
        }

        // If we already scraped listings, do not treat leftover login modals as logout.
        if (candidatePool.length === 0) {
          const loginIssue = await detectLoginWall(page, session.source);
          if (loginIssue) {
            await this.failSession(sessionId, loginIssue);
            return;
          }

          await this.failSession(
            sessionId,
            mode === 'direct'
              ? 'Direct apply URL produced no listing. Confirm jobUrl and storage-state.'
              : 'No job listings were found. Confirm you are logged in (per-site storage-state), Naukri recommended/search cards are visible, and APPLY_SESSIONS_HEADLESS=false while debugging. Check session logs for cardCount/apiHits and any screenshot path.',
          );
          return;
        }

        await this.persistStorageStateIfAuthenticated(
          context,
          session.source,
          page,
          sessionId,
        );

        let queuedCount = 0;
        let skippedAlreadyApplied = 0;
        let skippedLowFit = 0;

        // Prefer fresh jobs: move already-applied to the end so we fill applyLimit
        // from new listings first when the API returns mixed order.
        const rankedPool: ApplyListingCandidate[] = [];
        const alreadyAppliedPool: ApplyListingCandidate[] = [];
        for (const listing of candidatePool) {
          if (await this.wasAlreadyApplied(listing)) {
            alreadyAppliedPool.push(listing);
          } else {
            rankedPool.push(listing);
          }
        }
        const orderedPool = [...rankedPool, ...alreadyAppliedPool];
        await onLog(
          createApplyLog(
            'info',
            `Ranking candidates: fresh=${rankedPool.length}, alreadyApplied=${alreadyAppliedPool.length}, total=${orderedPool.length}`,
          ),
        );

        for (const listing of orderedPool) {
          const current = await this.requireSession(sessionId);
          if (current.status === 'Cancelled') {
            return;
          }

          // Keep evaluating the pool until we have `limit` Queued jobs.
          // Already-applied / low-fit are Skipped and do not consume the quota.
          if (queuedCount >= session.criteria.limit) {
            break;
          }

          const item = await this.createQueuedItem(current, listing);
          const decision = await this.evaluateRelevance(current, listing, item);
          if (!decision.eligible) {
            item.status = 'Skipped';
            item.notes = decision.reason;
            item.fitScore = decision.fitScore;
            await this.itemsRepository.save(item);
            await this.bumpStat(sessionId, 'skipped');
            if (decision.reason?.startsWith('Already applied')) {
              skippedAlreadyApplied += 1;
            } else {
              skippedLowFit += 1;
            }
            continue;
          }

          item.fitScore = decision.fitScore;
          item.status = 'Queued';
          item.jobLead = decision.jobLead;
          await this.itemsRepository.save(item);
          queuedCount += 1;
        }

        await onLog(
          createApplyLog(
            'info',
            `Queue result: queued=${queuedCount}/${session.criteria.limit}, skippedAlreadyApplied=${skippedAlreadyApplied}, skippedOther=${skippedLowFit}, pool=${orderedPool.length}`,
          ),
        );

        if (queuedCount === 0) {
          const exhausted = await this.requireSession(sessionId);
          exhausted.logs = [
            ...exhausted.logs,
            createApplyLog(
              'warning',
              `No new eligible jobs to apply from ${orderedPool.length} candidates (alreadyApplied=${skippedAlreadyApplied}, lowFit/other=${skippedLowFit}). Open Naukri Recommended → try another tab, or wait for new jobs.`,
            ),
          ];
          await this.sessionsRepository.save(exhausted);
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
        // Select in Naukri-sized batches, but leave final submission to the user.
        const batchSize = 5;
        sessionForBulk.logs = [
          ...sessionForBulk.logs,
          createApplyLog(
            'info',
            `Preparing ${eligibleItems.length} Naukri jobs for manual submission in batches of ${batchSize}`,
          ),
        ];
        await this.sessionsRepository.save(sessionForBulk);
        this.progressHub.emit(sessionId, {
          type: 'log',
          message: `Preparing ${eligibleItems.length} Naukri jobs for manual submission in batches of ${batchSize}`,
        });

        const toListing = (item: ApplySessionItemEntity) => {
          const clusterId = parseNaukriClusterFromNotes(item.notes);
          return {
            title: item.title,
            company: item.company,
            url: item.externalUrl,
            easyApply: true as const,
            clusterId,
            clusterName: clusterNameFromId(clusterId),
          };
        };

        let awaitingConfirmation = false;
        for (
          let offset = 0;
          offset < eligibleItems.length;
          offset += batchSize
        ) {
          const batch = eligibleItems.slice(offset, offset + batchSize);
          const batchNumber = Math.floor(offset / batchSize) + 1;
          const totalBatches = Math.ceil(eligibleItems.length / batchSize);

          await onLog(
            createApplyLog(
              'info',
              `Naukri recommended batch ${batchNumber}/${totalBatches} (${batch.length} jobs)`,
            ),
          );

          // Clear prior selection state between batches when possible.
          await page.keyboard.press('Escape').catch(() => undefined);
          await page.waitForTimeout(300).catch(() => undefined);

          let matched = new Set<string>();
          const bulk = await adapter.tryBulkApply({
            page,
            listings: batch.map(toListing),
          });
          const latestSession = await this.requireSession(sessionId);
          sessionForBulk.logs = [...latestSession.logs, ...bulk.logs];
          sessionForBulk.stats = latestSession.stats;
          await this.sessionsRepository.save(sessionForBulk);

          if (bulk.selected) {
            matched = new Set(
              (bulk.matchedListings ?? []).map(
                (listing) =>
                  `${listing.company.trim().toLowerCase()}::${listing.title.trim().toLowerCase()}`,
              ),
            );
          }

          for (const item of batch) {
            const key = `${item.company.trim().toLowerCase()}::${item.title.trim().toLowerCase()}`;
            if (matched.has(key) && item.jobLead) {
              awaitingConfirmation = true;
              item.status = 'AwaitingConfirmation';
              item.notes =
                'Selected in Naukri; submit manually, then confirm the result before tracking';
              item.progress = {
                step: 'AwaitingConfirmation',
                percent: 95,
                message:
                  'Submit on Naukri, then confirm the application result',
              };
              await this.itemsRepository.save(item);
              sessionForBulk.stats = {
                ...sessionForBulk.stats,
                paused: sessionForBulk.stats.paused + 1,
              };
              continue;
            }
            item.status = 'Failed';
            item.notes =
              matched.size === 0
                ? 'Could not select the matching Naukri job card'
                : 'Not selected on Naukri recommended page (avoided unrelated card)';
            await this.itemsRepository.save(item);
            sessionForBulk.stats = {
              ...sessionForBulk.stats,
              failed: sessionForBulk.stats.failed + 1,
            };
          }

          // Brief pause so Naukri can settle before the next selection batch.
          await this.sessionsRepository.save(sessionForBulk);
          await page.waitForTimeout(800).catch(() => undefined);
        }

        sessionForBulk.status = awaitingConfirmation ? 'Paused' : 'Running';
        await this.sessionsRepository.save(sessionForBulk);
        this.progressHub.emit(sessionId, {
          type: 'status',
          status: awaitingConfirmation ? 'Paused' : 'Running',
          message: awaitingConfirmation
            ? 'Confirm Naukri application outcomes in Apply Sessions'
            : 'No Naukri jobs selected for manual submission',
        });
        await this.completeIfDone(sessionId);
        return;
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
        item.progress = {
          step: 'Opening',
          percent: 10,
          message: `Opening apply UI for ${item.title}`,
        };
        await this.itemsRepository.save(item);
        this.progressHub.emit(sessionId, {
          type: 'step',
          step: 'Opening',
          percent: 10,
          message: item.progress.message,
          payload: { itemId: item.id },
        });

        const listing: ApplyListingCandidate = {
          title: item.title,
          company: item.company,
          url: item.externalUrl,
          easyApply: true,
          description: item.jobLead?.description,
        };

        if (current.source === 'linkedin' || current.source === 'naukri') {
          item.status = 'Skipped';
          item.notes = EXTENSION_ONLY_APPLICATION_MESSAGE;
          item.progress = {
            step: 'ExtensionRequired',
            percent: 100,
            message: EXTENSION_ONLY_APPLICATION_MESSAGE,
          };
          await this.itemsRepository.save(item);
          current.logs = [
            ...current.logs,
            createApplyLog('info', EXTENSION_ONLY_APPLICATION_MESSAGE),
          ];
          await this.sessionsRepository.save(current);
          await this.bumpStat(sessionId, 'skipped');
          continue;
        }

        try {
          const opened = await adapter.openApplyUi({ page, listing });
          current.logs = [...current.logs, ...opened.logs];
          item.browserLog = [
            ...item.browserLog,
            ...opened.logs.map((log) => ({
              level: log.level,
              message: log.message,
              timestamp: log.timestamp,
            })),
          ];

          this.progressHub.emit(sessionId, {
            type: 'step',
            step: 'Detecting',
            percent: 25,
            message: `Detecting form fields for ${item.title}`,
            payload: { itemId: item.id },
          });

          const fields = await this.formDetector.detect(page);
          const mapped = await this.fieldMapper.mapFields(fields);

          let coverLetter =
            mapped.coverLetter?.trim() ||
            item.coverLetter ||
            current.coverLetter ||
            current.profile.coverLetter ||
            '';
          if (
            (mapped.coverLetterRequired ||
              current.criteria.requireCoverLetter) &&
            !coverLetter.trim()
          ) {
            coverLetter = await this.coverLetterService.generate({
              jobTitle: item.title,
              companyName: item.company,
              jobDescription:
                item.jobLead?.description ?? current.criteria.jobDescription,
              required: true,
              existing: coverLetter,
            });
          }

          const resume =
            item.resume ??
            current.resume ??
            (await this.resumeSelector.recommend({
              jobTitle: item.title,
              jobDescription:
                item.jobLead?.description ?? current.criteria.jobDescription,
            }));

          item.formState = {
            fields,
            coverLetterRequired:
              mapped.coverLetterRequired ||
              Boolean(current.criteria.requireCoverLetter),
            detectedAt: new Date().toISOString(),
          };
          item.answers = mapped.answers;
          item.aiSuggestions = mapped.aiSuggestions;
          item.resume = resume;
          item.coverLetter = coverLetter || null;
          item.status = 'AwaitingReview';
          item.notes = 'Paused for manual review before submit';
          item.progress = {
            step: 'AwaitingReview',
            percent: 50,
            message: 'Form mapped — awaiting review',
          };
          item.questions = mapped.answers.map((answer) => ({
            prompt: answer.label,
            answer: answer.value,
            status: 'answered' as const,
          }));
          await this.itemsRepository.save(item);

          current.status = 'Paused';
          current.coverLetter = coverLetter || current.coverLetter;
          if (resume) {
            current.resume = resume;
          }
          current.stats = {
            ...current.stats,
            paused: current.stats.paused + 1,
          };
          current.logs = [
            ...current.logs,
            createApplyLog(
              'info',
              `Paused for review: ${item.company} - ${item.title}`,
            ),
          ];
          await this.sessionsRepository.save(current);

          this.progressHub.emit(sessionId, {
            type: 'status',
            status: 'Paused',
            step: 'AwaitingReview',
            percent: 50,
            message: `Awaiting review for ${item.title}`,
            payload: {
              itemId: item.id,
              fieldCount: fields.length,
              suggestionCount: mapped.aiSuggestions.length,
            },
          });
          return;
        } catch (error) {
          const message = readErrorMessage(error);
          item.status = 'Failed';
          item.notes = message;
          item.progress = {
            step: 'Failed',
            percent: 100,
            message,
          };
          await this.itemsRepository.save(item);
          current.logs = [
            ...current.logs,
            createApplyLog('error', `Failed ${item.title}: ${message}`),
          ];
          await this.sessionsRepository.save(current);
          await this.bumpStat(sessionId, 'failed');
          this.progressHub.emit(sessionId, {
            type: 'error',
            message: `Failed ${item.title}: ${message}`,
            payload: { itemId: item.id },
          });
          await this.delayBetweenJobs();
        }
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
          process.env.APPLY_SESSIONS_HEADLESS === 'false'
        ) {
          await this.delayKeepOpen();
        }
        await browser.close().catch(() => undefined);
      }
    }
  }

  private async persistStorageStateIfAuthenticated(
    context: import('playwright').BrowserContext,
    source: ApplySessionEntity['source'],
    page: Page,
    sessionId: string,
  ) {
    const loginIssue = await detectLoginWall(page, source);
    if (loginIssue) {
      return;
    }
    try {
      const path = await this.browserContextService.persistStorageState(
        context,
        source,
      );
      if (!path) {
        return;
      }
      const session = await this.requireSession(sessionId);
      session.logs = [
        ...session.logs,
        createApplyLog('info', `Refreshed storage-state at ${path}`),
      ];
      await this.sessionsRepository.save(session);
    } catch {
      // Non-fatal: session can continue without rewriting cookies.
    }
  }

  private async evaluateRelevance(
    session: ApplySessionEntity,
    listing: ApplyListingCandidate,
    item: ApplySessionItemEntity,
  ) {
    const jobLead = await this.jobLeadsService.create({
      source: mapJobLeadSource(session.source),
      title: listing.title,
      company: listing.company,
      url: listing.url,
      location: listing.location,
      description: listing.description,
      externalId: listing.externalId,
    });

    if (await this.wasAlreadyApplied(listing)) {
      return {
        eligible: false,
        jobLead: jobLead as JobLeadEntity,
        fitScore: undefined as number | undefined,
        reason: `Already applied earlier: ${listing.company} - ${listing.title}`,
      };
    }

    const softGate = this.passesRoleSkillGate(session, listing);
    if (!softGate.eligible) {
      return {
        eligible: false,
        jobLead: jobLead as JobLeadEntity,
        fitScore: undefined as number | undefined,
        reason: softGate.reason,
      };
    }

    if (session.criteria.relevanceMode === 'search_only') {
      return {
        eligible: true,
        jobLead: jobLead as JobLeadEntity,
        fitScore: undefined as number | undefined,
        reason: undefined as string | undefined,
      };
    }

    const criteria = session.criteria.fitCriteria ?? {
      targetRoles: [
        ...(session.criteria.queries ?? []),
        ...(session.criteria.query ? [session.criteria.query] : []),
      ],
      locations: session.criteria.location ? [session.criteria.location] : [],
    };

    if (
      (!criteria.targetRoles || criteria.targetRoles.length === 0) &&
      (session.criteria.queries?.length || session.criteria.query)
    ) {
      criteria.targetRoles = [
        ...(session.criteria.queries ?? []),
        ...(session.criteria.query ? [session.criteria.query] : []),
      ];
    }

    const fitScore = await this.fitScoringService.scoreJobLead(
      jobLead as JobLeadEntity,
      criteria,
    );

    if (fitScore.score >= session.criteria.minFitScore) {
      item.fitScore = fitScore.score;
      return {
        eligible: true,
        jobLead: jobLead as JobLeadEntity,
        fitScore: fitScore.score,
        reason: undefined as string | undefined,
      };
    }

    // Recommended cards often ship without a real JD — skill scoring collapses to ~25-50.
    // If the title clearly matches a target role and isn't a wrong stack, allow apply.
    if (
      this.isThinJobDescription(listing) &&
      this.titleMatchesTargetRole(listing.title, criteria.targetRoles ?? []) &&
      !this.isWrongStackTitle(listing.title, criteria.requiredSkills ?? [])
    ) {
      item.fitScore = fitScore.score;
      return {
        eligible: true,
        jobLead: jobLead as JobLeadEntity,
        fitScore: fitScore.score,
        reason: undefined as string | undefined,
      };
    }

    // Title may be frontend-only while tagsAndSkills still overlap the profile
    // (e.g. React.js + TypeScript + Next.js). Let clear skill overlap through.
    const requiredSkillHits = this.countRequiredSkillHits(
      listing,
      criteria.requiredSkills ?? [],
    );
    if (
      requiredSkillHits >= 2 &&
      !this.isWrongStackTitle(listing.title, criteria.requiredSkills ?? [])
    ) {
      item.fitScore = fitScore.score;
      return {
        eligible: true,
        jobLead: jobLead as JobLeadEntity,
        fitScore: fitScore.score,
        reason: undefined as string | undefined,
      };
    }

    return {
      eligible: false,
      jobLead: jobLead as JobLeadEntity,
      fitScore: fitScore.score,
      reason: `Fit score ${fitScore.score} below minimum ${session.criteria.minFitScore}`,
    };
  }

  private countRequiredSkillHits(
    listing: ApplyListingCandidate,
    requiredSkills: string[],
  ) {
    if (requiredSkills.length === 0) {
      return 0;
    }
    const haystack = this.normalizeSkillText(
      [listing.title, listing.company, listing.description ?? ''].join(' '),
    );
    return requiredSkills.filter((skill) =>
      haystack.includes(this.normalizeSkillText(skill)),
    ).length;
  }

  private isThinJobDescription(listing: ApplyListingCandidate) {
    const description = (listing.description ?? '').trim();
    if (description.length < 80) {
      return true;
    }
    const stub = `${listing.title} at ${listing.company}`.toLowerCase();
    return description.toLowerCase() === stub;
  }

  private titleMatchesTargetRole(title: string, targetRoles: string[]) {
    if (!targetRoles.length) {
      return false;
    }
    const titleText = title.toLowerCase();
    return targetRoles.some((role) => {
      const tokens = role
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .filter((token) => token.length > 2)
        .filter((token) => !['with', 'and', 'the', 'for'].includes(token));
      if (!tokens.length) {
        return false;
      }
      const hits = tokens.filter((token) => {
        if (titleText.includes(token)) {
          return true;
        }
        if (token === 'engineer') {
          return /developer|dev|programmer/.test(titleText);
        }
        if (token === 'developer') {
          return /engineer|dev|programmer/.test(titleText);
        }
        if (token === 'backend') {
          return /back-?end|node|nest|api/.test(titleText);
        }
        if (token === 'fullstack' || token === 'full') {
          return /full\s*-?\s*stack|frontend|front-?end|react/.test(titleText);
        }
        if (token === 'stack') {
          return /full\s*-?\s*stack|frontend|front-?end/.test(titleText);
        }
        return false;
      });
      return hits.length >= Math.ceil(tokens.length * 0.6);
    });
  }

  private isWrongStackTitle(title: string, requiredSkills: string[]) {
    const titleText = title.toLowerCase();
    const skillText = requiredSkills.join(' ').toLowerCase();
    const prefersNode =
      /node|nest|typescript|express/.test(skillText) ||
      requiredSkills.length === 0;

    if (!prefersNode) {
      return false;
    }

    const clearlyOtherStack =
      /(\bjava\b(?!\s*script)|\.net\b|golang|go developer|\bc\+\+|ruby on rails|php\b|salesforce|servicenow|sap\b)/i.test(
        title,
      ) &&
      !/node|typescript|javascript|react|full\s*-?\s*stack/.test(titleText);

    const pythonOnly =
      /\bpython\b/i.test(title) &&
      !/full\s*-?\s*stack|node|typescript|javascript|react/i.test(title);

    return clearlyOtherStack || pythonOnly;
  }

  private async wasAlreadyApplied(listing: ApplyListingCandidate) {
    const priorItem = await this.itemsRepository
      .createQueryBuilder('item')
      .where('item.status = :status', { status: 'Submitted' })
      .andWhere(
        '(item.externalUrl = :url OR (LOWER(item.company) = :company AND LOWER(item.title) = :title))',
        {
          url: listing.url,
          company: listing.company.trim().toLowerCase(),
          title: listing.title.trim().toLowerCase(),
        },
      )
      .getOne();
    if (priorItem) {
      return true;
    }

    return this.applicationsService.hasExistingApplication({
      company: listing.company,
      role: listing.title,
      jobLink: listing.url,
    });
  }

  /**
   * Lightweight gate so Naukri recommended / search_only cannot apply pure mismatches.
   * Does NOT hard-reject frontend titles when the profile lists React/Next/frontend skills.
   */
  private passesRoleSkillGate(
    session: ApplySessionEntity,
    listing: ApplyListingCandidate,
  ): { eligible: boolean; reason?: string } {
    const roles = [
      ...(session.criteria.queries ?? []),
      ...(session.criteria.query ? [session.criteria.query] : []),
      ...(session.criteria.fitCriteria?.targetRoles ?? []),
    ]
      .map((value) => value.trim())
      .filter(Boolean);

    const skills = [
      ...(session.criteria.fitCriteria?.requiredSkills ?? []),
      ...(session.criteria.fitCriteria?.preferredSkills ?? []),
    ]
      .map((value) => value.trim())
      .filter(Boolean);

    if (roles.length === 0 && skills.length === 0) {
      return { eligible: true };
    }

    const title = listing.title;
    const profileHasFrontend = skills.some((skill) =>
      /react|next\.?js|angular|vue|frontend|html|css/i.test(skill),
    );

    const haystack = this.normalizeSkillText(
      [listing.title, listing.company, listing.description ?? ''].join(' '),
    );
    const skillHits = skills.filter((skill) =>
      haystack.includes(this.normalizeSkillText(skill)),
    );

    // Hard rejects — clear mismatches for a Node/TS backend-leaning profile.
    if (
      this.isWrongStackTitle(title, skills) &&
      !this.titleMatchesTargetRole(title, roles)
    ) {
      return {
        eligible: false,
        reason: `Skipped wrong tech stack for your profile: ${title}`,
      };
    }

    const frontendOnlyTitle =
      /\breact(\.js| js)?\b|\bangular\b|\bvue(\.js)?\b|\bfrontend\b|\bui\/ux\b|\bui developer\b/i.test(
        title,
      ) &&
      !/\bfull\s*-?\s*stack\b|\bbackend\b|\bnode\b|\bnest\b|\bsoftware engineer\b/i.test(
        title,
      );

    // Only skip frontend titles with zero skill overlap and no frontend in profile.
    // TCS "React JS Developer" / "Frontend Developers…" with React+TS tags must pass.
    if (frontendOnlyTitle && !profileHasFrontend && skillHits.length === 0) {
      return {
        eligible: false,
        reason: `Skipped unrelated frontend role: ${title}`,
      };
    }

    // Strong title ↔ target role match is enough to pass the soft gate.
    if (this.titleMatchesTargetRole(title, roles)) {
      return { eligible: true };
    }

    // Skill overlap from tagsAndSkills / JD (e.g. React.js + TypeScript on a frontend title).
    if (skillHits.length >= 2) {
      return { eligible: true };
    }

    // Frontend title + profile has frontend skills + at least one skill hit → let fit_score decide.
    if (frontendOnlyTitle && (profileHasFrontend || skillHits.length >= 1)) {
      return { eligible: true };
    }

    // Generic titles with no signal — let fit_score decide when JD exists;
    // for thin recommended cards, skip low-signal noise.
    if (
      this.isThinJobDescription(listing) &&
      (session.criteria.naukriMode === 'recommended' || roles.length > 0)
    ) {
      return {
        eligible: false,
        reason: `Skipped low relevance to your roles/skills: ${title}`,
      };
    }

    return { eligible: true };
  }

  private normalizeSkillText(value: string) {
    return value
      .toLowerCase()
      .replace(/node\.?\s*js/g, 'nodejs')
      .replace(/react\.?\s*js/g, 'reactjs')
      .replace(/next\.?\s*js/g, 'nextjs')
      .replace(/[^a-z0-9+#]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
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
      answers: [],
      aiSuggestions: [],
      browserLog: [],
      resume: session.resume ?? null,
      coverLetter: session.coverLetter ?? null,
      notes: listing.clusterId
        ? formatNaukriClusterNote(listing.clusterId)
        : undefined,
    });
    return this.itemsRepository.save(item);
  }

  private async resolveExperienceYears(): Promise<number | undefined> {
    try {
      const candidate = await this.candidateMemoryService.getCandidate();
      const months = candidate.totalExperienceMonths;
      if (typeof months === 'number' && months > 0) {
        return Math.max(0, Math.round(months / 12));
      }
    } catch {
      // Profile optional for search filters.
    }
    return undefined;
  }

  private async markItemSubmitted(
    session: ApplySessionEntity,
    item: ApplySessionItemEntity,
    jobLead?: JobLeadEntity | null,
    evidenceNote?: string,
  ) {
    if (item.status === 'Submitted') {
      return;
    }

    const company = jobLead?.company ?? item.company;
    const role = jobLead?.title ?? item.title;
    const jobLink = jobLead?.url ?? item.externalUrl;
    const application =
      (await this.applicationsService.findExistingApplication({
        company,
        role,
        jobLink,
      })) ??
      (await this.applicationsService.create({
        company,
        role,
        status: ApplicationStatus.APPLIED,
        jobLink,
        notes: `Applied via apply session ${session.id}`,
        autoFollowup: session.autoFollowup ?? undefined,
      }));

    if (jobLead) {
      await this.jobLeadsService.updateStatus(jobLead.id, {
        status: 'Applied',
      });
    }

    item.status = 'Submitted';
    item.application = application;
    item.jobLead = jobLead ?? null;
    item.notes = evidenceNote ?? item.notes ?? 'Application submitted and saved';
    item.progress = {
      step: 'Submitted',
      percent: 100,
      message: evidenceNote ?? 'Application submitted and saved',
    };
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
        { session: { id: sessionId }, status: 'AwaitingConfirmation' },
        { session: { id: sessionId }, status: 'AwaitingReview' },
      ],
    });

    if (remaining === 0) {
      session.status = 'Completed';
      session.logs = [
        ...session.logs,
        createApplyLog('info', 'Apply session completed'),
      ];
      await this.sessionsRepository.save(session);
      this.progressHub.emit(sessionId, {
        type: 'done',
        status: 'Completed',
        percent: 100,
        message: 'Apply session completed',
      });
      this.progressHub.complete(sessionId);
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
    this.progressHub.emit(sessionId, {
      type: 'error',
      status: 'Failed',
      message,
    });
    this.progressHub.complete(sessionId);
  }

  private continueQueuedIfAny(sessionId: string) {
    void this.itemsRepository
      .count({ where: { session: { id: sessionId }, status: 'Queued' } })
      .then((remainingQueued) => {
        if (remainingQueued <= 0) {
          return;
        }
        return this.runSession(sessionId, { resume: true });
      })
      .catch(async (error) => {
        await this.failSession(sessionId, readErrorMessage(error));
      });
  }

  private async findAwaitingReviewItem(sessionId: string) {
    return this.itemsRepository.findOne({
      where: {
        session: { id: sessionId },
        status: 'AwaitingReview',
      },
      order: { updatedAt: 'DESC' },
      relations: { jobLead: true },
    });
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
        resumeFileId: full.profile.resumeFileId,
        coverLetter: full.profile.coverLetter,
      },
      answerBank: full.answerBank,
      resume: full.resume ?? null,
      coverLetter: full.coverLetter ?? null,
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
        formState: item.formState ?? null,
        answers: item.answers ?? [],
        aiSuggestions: item.aiSuggestions ?? [],
        progress: item.progress ?? null,
        browserLog: item.browserLog ?? [],
        resume: item.resume ?? null,
        coverLetter: item.coverLetter ?? null,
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
    mode: ApplySessionMode,
    queries: string[],
    hasFitCriteria: boolean,
  ) {
    if (mode === 'direct') {
      if (!dto.jobUrl?.trim()) {
        throw new BadRequestException(
          'jobUrl is required for direct apply sessions',
        );
      }
    } else {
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
      resumeFileId:
        dto.resumeFileId ??
        dto.profile?.resumeFileId ??
        savedProfile.profile.resumeFileId,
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
  const message =
    error instanceof Error ? error.message : 'Unknown apply session error';
  if (/has been closed|Target closed|Browser has been closed/i.test(message)) {
    return `${message} — Do not close the Playwright window while the session is Running.`;
  }
  return message;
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

function mapJobLeadSource(source: ApplySessionSource): JobLeadSource {
  return source === 'linkedin' || source === 'naukri' ? source : 'manual';
}

async function detectLoginWall(
  page: Page,
  source: ApplySessionEntity['source'],
): Promise<string | null> {
  const url = page.url().toLowerCase();

  if (source === 'naukri') {
    const onLoginPage =
      url.includes('/nlogin') ||
      url.includes('mnjuser/login') ||
      (url.includes('/login') &&
        !url.includes('recommended') &&
        !url.includes('job'));
    if (onLoginPage) {
      return 'Naukri appears to require login. Re-export APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH with playwright codegen while logged in. Session marked Failed — not Completed.';
    }
  }

  if (source === 'linkedin') {
    // URL-only: LinkedIn jobs pages often keep hidden password fields / join modals
    // in the DOM even when logged in (that caused false "logged out" after discovering jobs).
    const onLoginPage =
      url.includes('/uas/login') ||
      url.includes('/login') ||
      url.includes('authwall') ||
      url.includes('/checkpoint/lg/') ||
      url.includes('/checkpoint/challenges');
    const onJobsOrFeed =
      url.includes('/jobs') || url.includes('/feed') || url.includes('/in/');
    if (onLoginPage && !onJobsOrFeed) {
      return 'LinkedIn session invalid or logged out (automation often triggers this). Re-run codegen login into APPLY_SESSIONS_LINKEDIN_STORAGE_STATE_PATH, keep HEADLESS=false, use system Chrome. Do not reuse a storage-state after LinkedIn forced logout. Session marked Failed — not Completed.';
    }
  }

  if (source !== 'linkedin' && source !== 'naukri') {
    const passwordCount = await page
      .locator('input[type="password"]')
      .count()
      .catch(() => 0);
    const fieldCount = await page
      .locator('input:not([type="hidden"]), textarea, select')
      .count()
      .catch(() => 0);
    if (passwordCount > 0 && fieldCount === passwordCount) {
      return 'Apply page appears to require login (password field only). Create a Playwright storage-state while logged in and set APPLY_SESSIONS_STORAGE_STATE_PATH (see docs). Session marked Failed — not Completed.';
    }
  }

  return null;
}
