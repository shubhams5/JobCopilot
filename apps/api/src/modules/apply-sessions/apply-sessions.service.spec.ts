import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { JobLeadsService } from '../job-discovery/job-leads.service';
import { ApplySessionEntity } from './apply-session.entity';
import { ApplySessionItemEntity } from './apply-session-item.entity';
import { ApplySessionsService } from './apply-sessions.service';

describe('ApplySessionsService profile merge', () => {
  const originalEnv = process.env.APPLY_SESSIONS_ENABLED;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.APPLY_SESSIONS_ENABLED;
    } else {
      process.env.APPLY_SESSIONS_ENABLED = originalEnv;
    }
  });

  it('merges saved profile when request profile is omitted', async () => {
    process.env.APPLY_SESSIONS_ENABLED = 'true';

    let findOneCalls = 0;
    const sessionsRepository = {
      create: jest.fn((entity) => entity),
      save: jest.fn(async (entity) => ({
        ...entity,
        id: 'session-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        items: [],
      })),
      findOne: jest.fn(async () => {
        findOneCalls += 1;
        return {
          id: 'session-1',
          source: 'linkedin',
          status: findOneCalls === 1 ? 'Pending' : 'Cancelled',
          criteria: {
            query: 'Backend Engineer',
            limit: 5,
            relevanceMode: 'search_only',
            minFitScore: 70,
          },
          profile: {
            fullName: 'Alex Developer',
            email: 'alex@example.com',
          },
          answerBank: { 'notice period': '30 days' },
          autoFollowup: null,
          stats: {
            discovered: 0,
            skipped: 0,
            applied: 0,
            paused: 0,
            failed: 0,
          },
          logs: [],
          items: [],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        };
      }),
    };

    const candidateMemoryService = {
      getCandidate: jest.fn(async () => ({
        id: 'memory-1',
        fullName: 'Alex Developer',
        email: 'alex@example.com',
        phone: '+919999999999',
        linkedinUrl: null,
        githubUrl: null,
        portfolioUrl: null,
        location: null,
        dateOfBirth: null,
        currentCompany: null,
        currentDesignation: null,
        totalExperienceMonths: null,
        noticePeriodDays: null,
        currentCTC: null,
        expectedCTC: null,
        preferredLocations: [],
        preferredRoles: [],
        professionalSummary: null,
        backendSkills: [],
        frontendSkills: [],
        databaseSkills: [],
        cloudSkills: [],
        devopsSkills: [],
        aiSkills: [],
        softSkills: [],
        workHistory: [],
        education: [],
        achievements: [],
        resumeFileId: null,
        resumeText: null,
        resumeVersion: null,
        screeningAnswers: { 'notice period': '30 days' },
        allowRemote: true,
        allowHybrid: true,
        allowRelocation: true,
        autoGenerateCoverLetter: true,
        autoGenerateRecruiterMessage: true,
        createdAt: null,
        updatedAt: null,
      })),
    };

    const service = new ApplySessionsService(
      sessionsRepository as unknown as Repository<ApplySessionEntity>,
      {
        find: jest.fn(),
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn(),
        count: jest.fn(),
      } as unknown as Repository<ApplySessionItemEntity>,
      {} as JobLeadsService,
      {} as FitScoringService,
      {} as ApplicationsService,
      candidateMemoryService as unknown as CandidateMemoryService,
      { detect: jest.fn() } as never,
      { fill: jest.fn(), submit: jest.fn() } as never,
      { mapFields: jest.fn() } as never,
      {
        recommend: jest.fn(async () => null),
      } as never,
      {
        generate: jest.fn(async () => ''),
      } as never,
      {
        emit: jest.fn(),
        stream: jest.fn(),
        complete: jest.fn(),
      } as never,
      {
        launch: jest.fn(),
        getScreenshotDir: jest.fn(),
      } as never,
    );

    const result = await service.create({
      source: 'greenhouse',
      jobUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      query: 'Backend Engineer',
      relevanceMode: 'search_only',
    });

    expect(candidateMemoryService.getCandidate).toHaveBeenCalled();
    expect(sessionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({
          fullName: 'Alex Developer',
          email: 'alex@example.com',
          phone: '+919999999999',
        }),
        answerBank: { 'notice period': '30 days' },
      }),
    );
    expect(result.id).toBe('session-1');
  });

  it('rejects create when merged profile still lacks email', async () => {
    process.env.APPLY_SESSIONS_ENABLED = 'true';

    const service = new ApplySessionsService(
      {
        create: jest.fn(),
        save: jest.fn(),
        findOne: jest.fn(),
      } as unknown as Repository<ApplySessionEntity>,
      {} as Repository<ApplySessionItemEntity>,
      {} as JobLeadsService,
      {} as FitScoringService,
      {} as ApplicationsService,
      {
        getCandidate: jest.fn(async () => ({
          id: 'memory-1',
          fullName: 'Alex Developer',
          email: null,
          phone: null,
          linkedinUrl: null,
          githubUrl: null,
          portfolioUrl: null,
          location: null,
          dateOfBirth: null,
          currentCompany: null,
          currentDesignation: null,
          totalExperienceMonths: null,
          noticePeriodDays: null,
          currentCTC: null,
          expectedCTC: null,
          preferredLocations: [],
          preferredRoles: [],
          professionalSummary: null,
          backendSkills: [],
          frontendSkills: [],
          databaseSkills: [],
          cloudSkills: [],
          devopsSkills: [],
          aiSkills: [],
          softSkills: [],
          workHistory: [],
          education: [],
          achievements: [],
          resumeFileId: null,
          resumeText: null,
          resumeVersion: null,
          screeningAnswers: {},
          allowRemote: true,
          allowHybrid: true,
          allowRelocation: true,
          autoGenerateCoverLetter: true,
          autoGenerateRecruiterMessage: true,
          createdAt: null,
          updatedAt: null,
        })),
      } as unknown as CandidateMemoryService,
      { detect: jest.fn() } as never,
      { fill: jest.fn(), submit: jest.fn() } as never,
      { mapFields: jest.fn() } as never,
      { recommend: jest.fn(async () => null) } as never,
      { generate: jest.fn(async () => '') } as never,
      {
        emit: jest.fn(),
        stream: jest.fn(),
        complete: jest.fn(),
      } as never,
      {
        launch: jest.fn(),
        getScreenshotDir: jest.fn(),
      } as never,
    );

    await expect(
      service.create({
        source: 'greenhouse',
        jobUrl: 'https://boards.greenhouse.io/acme/jobs/123',
        query: 'Backend Engineer',
        relevanceMode: 'search_only',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects linkedin and naukri apply sessions with extension and alert-email guidance', async () => {
    process.env.APPLY_SESSIONS_ENABLED = 'true';

    const service = new ApplySessionsService(
      {} as Repository<ApplySessionEntity>,
      {} as Repository<ApplySessionItemEntity>,
      {} as JobLeadsService,
      {} as FitScoringService,
      {} as ApplicationsService,
      {} as CandidateMemoryService,
      { detect: jest.fn() } as never,
      { fill: jest.fn(), submit: jest.fn() } as never,
      { mapFields: jest.fn() } as never,
      { recommend: jest.fn(async () => null) } as never,
      { generate: jest.fn(async () => '') } as never,
      { emit: jest.fn(), stream: jest.fn(), complete: jest.fn() } as never,
      { launch: jest.fn(), getScreenshotDir: jest.fn() } as never,
    );

    await expect(
      service.create({
        source: 'linkedin',
        query: 'Backend Engineer',
      }),
    ).rejects.toThrow(/Chrome extension.*alert-email/i);

    await expect(
      service.create({
        source: 'naukri',
        query: 'Backend Engineer',
      }),
    ).rejects.toThrow(/Chrome extension.*alert-email/i);
  });
});

describe('ApplySessionsService bulk outcome confirmation', () => {
  function createService() {
    const item = {
      id: 'item-1',
      status: 'AwaitingConfirmation',
      jobLead: { id: 'lead-1' },
    } as ApplySessionItemEntity;
    const session = {
      id: 'session-1',
      status: 'Paused',
      stats: { discovered: 1, skipped: 0, applied: 0, paused: 1, failed: 0 },
      items: [item],
    } as ApplySessionEntity;
    const service = Object.create(
      ApplySessionsService.prototype,
    ) as ApplySessionsService;
    const internals = service as unknown as {
      requireSession: jest.Mock;
      itemsRepository: { save: jest.Mock };
      sessionsRepository: { save: jest.Mock };
      markItemSubmitted: jest.Mock;
      bumpStat: jest.Mock;
      completeIfDone: jest.Mock;
      findOne: jest.Mock;
    };

    internals.requireSession = jest.fn().mockResolvedValue(session);
    internals.itemsRepository = { save: jest.fn() };
    internals.sessionsRepository = { save: jest.fn() };
    internals.markItemSubmitted = jest.fn(async (_session, submittedItem) => {
      submittedItem.status = 'Submitted';
    });
    internals.bumpStat = jest.fn();
    internals.completeIfDone = jest.fn();
    internals.findOne = jest.fn().mockResolvedValue(session);

    return { service, internals, item, session };
  }

  it('creates a tracker only after an applied outcome is confirmed', async () => {
    const { service, internals, item, session } = createService();

    await service.confirmBulkItem('session-1', 'item-1', {
      outcome: 'applied',
    });

    expect(internals.markItemSubmitted).toHaveBeenCalledWith(
      session,
      item,
      item.jobLead,
      'Application confirmed by user',
    );
    expect(item.status).toBe('Submitted');
    expect(session.stats.paused).toBe(0);
    expect(internals.completeIfDone).toHaveBeenCalledWith('session-1');
  });

  it('is idempotent on repeated applied confirmation and does not duplicate stats or tracker', async () => {
    const { service, internals, item, session } = createService();

    await service.confirmBulkItem('session-1', 'item-1', {
      outcome: 'applied',
    });
    await service.confirmBulkItem('session-1', 'item-1', {
      outcome: 'applied',
    });

    expect(internals.markItemSubmitted).toHaveBeenCalledTimes(1);
    expect(item.status).toBe('Submitted');
    expect(session.stats.paused).toBe(0);
  });

  it('does not create a tracker when the user confirms it was not applied', async () => {
    const { service, internals, item } = createService();

    await service.confirmBulkItem('session-1', 'item-1', {
      outcome: 'not_applied',
    });

    expect(internals.markItemSubmitted).not.toHaveBeenCalled();
    expect(item.status).toBe('Failed');
    expect(internals.bumpStat).toHaveBeenCalledWith('session-1', 'failed');
  });

  it('confirms an application from the item snapshot when its lead was removed', async () => {
    const { service, internals, item, session } = createService();
    item.jobLead = null;

    await service.confirmBulkItem('session-1', 'item-1', {
      outcome: 'applied',
    });

    expect(internals.markItemSubmitted).toHaveBeenCalledWith(
      session,
      item,
      null,
      'Application confirmed by user',
    );
    expect(item.status).toBe('Submitted');
  });
});

describe('ApplySessionsService submit verification', () => {
  const originalEnv = process.env.APPLY_SESSIONS_ENABLED;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.APPLY_SESSIONS_ENABLED;
    } else {
      process.env.APPLY_SESSIONS_ENABLED = originalEnv;
    }
  });

  function createSubmitHarness(submitResult: {
    status: 'verified' | 'unverified' | 'navigation_only' | 'not_found' | 'blocked' | 'failed';
    evidence?: { type: 'confirmation_text'; detail: string };
    reason?: string;
  }) {
    process.env.APPLY_SESSIONS_ENABLED = 'true';

    const item = {
      id: 'item-1',
      title: 'Backend Engineer',
      company: 'Acme',
      externalUrl: 'https://boards.greenhouse.io/acme/jobs/1',
      status: 'AwaitingReview',
      answers: [],
      browserLog: [],
      formState: { fields: [], coverLetterRequired: false, detectedAt: '' },
      jobLead: { id: 'lead-1', company: 'Acme', title: 'Backend Engineer', url: 'https://boards.greenhouse.io/acme/jobs/1' },
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as unknown as ApplySessionItemEntity;

    const session = {
      id: 'session-1',
      source: 'greenhouse',
      status: 'Paused',
      criteria: { mode: 'direct', limit: 1, relevanceMode: 'search_only', minFitScore: 0 },
      profile: { fullName: 'Alex', email: 'alex@example.com' },
      answerBank: {},
      stats: { discovered: 1, skipped: 0, applied: 0, paused: 1, failed: 0 },
      logs: [],
      items: [item],
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as unknown as ApplySessionEntity;

    const applicationsService = {
      findExistingApplication: jest.fn(async () => null),
      create: jest.fn(async (dto) => ({ id: 'app-1', ...dto })),
    };
    const jobLeadsService = {
      updateStatus: jest.fn(async () => undefined),
    };
    const itemsRepository = {
      findOne: jest.fn(async () => item),
      save: jest.fn(async (entity) => entity),
      count: jest.fn(async () => 0),
    };
    const sessionsRepository = {
      findOne: jest.fn(async () => session),
      save: jest.fn(async (entity) => entity),
    };
    const page = {
      goto: jest.fn(async () => undefined),
      url: jest.fn(() => 'https://boards.greenhouse.io/acme/jobs/1'),
      locator: jest.fn(() => ({
        first: () => ({
          count: jest.fn(async () => 0),
          isVisible: jest.fn(async () => false),
        }),
      })),
    };
    const browser = {
      close: jest.fn(async () => undefined),
    };

    const service = new ApplySessionsService(
      sessionsRepository as unknown as Repository<ApplySessionEntity>,
      itemsRepository as unknown as Repository<ApplySessionItemEntity>,
      jobLeadsService as unknown as JobLeadsService,
      {} as FitScoringService,
      applicationsService as unknown as ApplicationsService,
      {} as CandidateMemoryService,
      { detect: jest.fn(async () => []) } as never,
      {
        fill: jest.fn(async () => ({
          results: [],
          filledCount: 0,
          skippedCount: 0,
          failedCount: 0,
          requiresReviewCount: 0,
          validationMismatchCount: 0,
          missingRequiredFields: [],
          progressPercent: 100,
          success: true,
        })),
        submit: jest.fn(async () => submitResult),
      } as never,
      { mapFields: jest.fn() } as never,
      { recommend: jest.fn(async () => null) } as never,
      { generate: jest.fn(async () => '') } as never,
      { emit: jest.fn(), stream: jest.fn(), complete: jest.fn() } as never,
      {
        launch: jest.fn(async () => ({ browser, page, context: {} })),
      } as never,
    );

    return { service, session, item, applicationsService, jobLeadsService };
  }

  it('moves item to AwaitingConfirmation when submit click has no confirmation evidence', async () => {
    const { service, session, item, applicationsService } = createSubmitHarness({
      status: 'unverified',
      reason: 'No confirmation detected',
    });

    await service.submit('session-1');

    expect(item.status).toBe('AwaitingConfirmation');
    expect(session.status).toBe('Paused');
    expect(session.stats.applied).toBe(0);
    expect(applicationsService.create).not.toHaveBeenCalled();
  });

  it('moves item to AwaitingConfirmation when only navigation buttons exist', async () => {
    const { service, session, item, applicationsService } = createSubmitHarness({
      status: 'navigation_only',
      reason: 'Only Next/Continue found',
    });

    await service.submit('session-1');

    expect(item.status).toBe('AwaitingConfirmation');
    expect(session.status).toBe('Paused');
    expect(session.stats.applied).toBe(0);
    expect(applicationsService.create).not.toHaveBeenCalled();
  });

  it('marks application Applied and increments stats when submit is verified', async () => {
    const { service, session, item, applicationsService, jobLeadsService } =
      createSubmitHarness({
        status: 'verified',
        evidence: {
          type: 'confirmation_text',
          detail: 'Detected confirmation message: "Thank you for applying"',
        },
      });

    await service.submit('session-1');

    expect(item.status).toBe('Submitted');
    expect(session.stats.applied).toBe(1);
    expect(session.stats.paused).toBe(0);
    expect(applicationsService.create).toHaveBeenCalledTimes(1);
    expect(jobLeadsService.updateStatus).toHaveBeenCalledWith('lead-1', {
      status: 'Applied',
    });
  });

  it('marks item Failed and does not increment applied stats when submit button is not found', async () => {
    const { service, session, item, applicationsService } = createSubmitHarness({
      status: 'not_found',
      reason: 'Final submit button not found',
    });

    await service.submit('session-1');

    expect(item.status).toBe('Failed');
    expect(session.stats.applied).toBe(0);
    expect(session.stats.failed).toBe(1);
    expect(applicationsService.create).not.toHaveBeenCalled();
  });

  it('marks item Failed and never Applied when submit click fails', async () => {
    const { service, session, item, applicationsService } = createSubmitHarness({
      status: 'failed',
      reason: 'Submit click failed: Element intercepted by overlay',
    });

    await service.submit('session-1');

    expect(item.status).toBe('Failed');
    expect(item.notes).toContain('Submit click failed');
    expect(session.stats.applied).toBe(0);
    expect(session.stats.failed).toBe(1);
    expect(applicationsService.create).not.toHaveBeenCalled();
  });

  it('moves item to AwaitingConfirmation and never Applied when post-submit page read fails', async () => {
    const { service, session, item, applicationsService } = createSubmitHarness({
      status: 'unverified',
      reason:
        'Submit button was clicked, but reading the post-submit page failed: Execution context was destroyed',
    });

    await service.submit('session-1');

    expect(item.status).toBe('AwaitingConfirmation');
    expect(item.notes).toContain('reading the post-submit page failed');
    expect(session.status).toBe('Paused');
    expect(session.stats.applied).toBe(0);
    expect(applicationsService.create).not.toHaveBeenCalled();
  });
});

describe('ApplySessionsService bulk item removal', () => {
  function createRemovalService(status: ApplySessionEntity['status']) {
    const session = {
      id: 'session-1',
      status,
      criteria: { executionMode: 'playwright' },
      logs: [],
      items: [
        { id: 'item-1', status: 'Queued' },
        { id: 'item-2', status: 'Queued' },
      ],
    } as unknown as ApplySessionEntity;
    const service = Object.create(
      ApplySessionsService.prototype,
    ) as ApplySessionsService;
    const internals = service as unknown as {
      activeSessionIds: Set<string>;
      requireSession: jest.Mock;
      itemsRepository: { delete: jest.Mock };
    };

    internals.activeSessionIds = new Set();
    internals.requireSession = jest.fn().mockResolvedValue(session);
    internals.itemsRepository = {
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    return { service, internals, session };
  }

  it('removes only selected entries from a completed session', async () => {
    const { service, internals } = createRemovalService('Completed');

    await expect(service.removeItems('session-1', ['item-2'])).resolves.toEqual(
      {
        deleted: 1,
        sessionId: 'session-1',
      },
    );
    expect(internals.itemsRepository.delete).toHaveBeenCalledWith(['item-2']);
  });

  it('removes all entries from a cancelled session', async () => {
    const { service, internals } = createRemovalService('Cancelled');
    internals.itemsRepository.delete.mockResolvedValue({ affected: 2 });

    await expect(service.removeAllItems('session-1')).resolves.toEqual({
      deleted: 2,
      sessionId: 'session-1',
    });
    expect(internals.itemsRepository.delete).toHaveBeenCalledWith({
      session: { id: 'session-1' },
    });
  });

  it('blocks deleting all entries from an active session', async () => {
    const { service, internals } = createRemovalService('Running');

    await expect(service.removeAllItems('session-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(internals.itemsRepository.delete).not.toHaveBeenCalled();
  });

  it.each(['Pending', 'Running', 'Paused'] as const)(
    'blocks removal from a %s non-extension session',
    async (status) => {
      const { service, internals } = createRemovalService(status);

      await expect(
        service.removeItems('session-1', ['item-1']),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(internals.itemsRepository.delete).not.toHaveBeenCalled();
    },
  );

  it('cancels an active extension session before removing queued entries', async () => {
    const { service, internals, session } = createRemovalService('Running');
    session.criteria.executionMode = 'extension';
    const cancel = jest
      .spyOn(service, 'cancel')
      .mockImplementation(async () => {
        session.status = 'Cancelled';
        return {} as never;
      });

    await expect(
      service.removeItems('session-1', ['item-1', 'item-2']),
    ).resolves.toEqual({
      deleted: 2,
      sessionId: 'session-1',
    });
    expect(cancel).toHaveBeenCalledWith('session-1');
    expect(session.status).toBe('Cancelled');
    expect(internals.itemsRepository.delete).toHaveBeenCalledWith([
      'item-1',
      'item-2',
    ]);
  });

  it('blocks removal of in-progress extension entries', async () => {
    const { service, internals, session } = createRemovalService('Running');
    session.criteria.executionMode = 'extension';
    session.items![0].status = 'Filling';

    await expect(
      service.removeItems('session-1', ['item-1']),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(internals.itemsRepository.delete).not.toHaveBeenCalled();
  });

  it('rejects entries that do not belong to the selected session', async () => {
    const { service, internals } = createRemovalService('Completed');

    await expect(service.removeItems('session-1', ['item-3'])).rejects.toThrow(
      'One or more selected jobs were not found',
    );
    expect(internals.itemsRepository.delete).not.toHaveBeenCalled();
  });
});
