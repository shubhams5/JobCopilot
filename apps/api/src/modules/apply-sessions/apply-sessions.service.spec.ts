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
      { launch: jest.fn(), getScreenshotDir: jest.fn() } as never,
    );

    const result = await service.create({
      source: 'linkedin',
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
      { launch: jest.fn(), getScreenshotDir: jest.fn() } as never,
    );

    await expect(
      service.create({
        source: 'linkedin',
        query: 'Backend Engineer',
        relevanceMode: 'search_only',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
