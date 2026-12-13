import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ApplySessionsService } from '../apply-sessions/apply-sessions.service';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { ApplicationAutomationService } from './application-automation.service';
import { AutomationRunEntity } from './automation-run.entity';

describe('ApplicationAutomationService', () => {
  const originalEnv = process.env.APPLICATION_AUTOMATION_ENABLED;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.APPLICATION_AUTOMATION_ENABLED;
    } else {
      process.env.APPLICATION_AUTOMATION_ENABLED = originalEnv;
    }
  });

  it('requires explicit opt-in before browser form filling runs', async () => {
    delete process.env.APPLICATION_AUTOMATION_ENABLED;

    const service = new ApplicationAutomationService(
      {} as Repository<AutomationRunEntity>,
      {} as Repository<JobLeadEntity>,
      { create: jest.fn() } as unknown as ApplySessionsService,
    );

    await expect(
      service.fillFromJobLead('job-lead-1', {
        profile: {
          fullName: 'Jane Candidate',
          email: 'jane@example.com',
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses LinkedIn and Naukri application automation', async () => {
    process.env.APPLICATION_AUTOMATION_ENABLED = 'true';
    const jobLeads = {
      findOne: jest.fn(async () => ({
        id: 'job-lead-1',
        source: 'linkedin',
        company: 'Acme',
        title: 'Engineer',
        url: 'https://www.linkedin.com/jobs/view/1',
        application: null,
      })),
    };
    const applySessions = { create: jest.fn() };
    const service = new ApplicationAutomationService(
      {} as Repository<AutomationRunEntity>,
      jobLeads as unknown as Repository<JobLeadEntity>,
      applySessions as unknown as ApplySessionsService,
    );

    await expect(
      service.fillFromJobLead('job-lead-1', {
        profile: { fullName: 'Jane Candidate', email: 'jane@example.com' },
      }),
    ).rejects.toThrow(/Chrome extension/);
    expect(applySessions.create).not.toHaveBeenCalled();
  });

  it('delegates supported leads to shared ApplySessionsService', async () => {
    process.env.APPLICATION_AUTOMATION_ENABLED = 'true';
    const jobLeads = {
      findOne: jest.fn(async () => ({
        id: 'job-lead-2',
        source: 'manual',
        company: 'Acme',
        title: 'Backend Engineer',
        description: 'Build APIs',
        url: 'https://boards.greenhouse.io/acme/jobs/1',
        application: null,
      })),
    };
    const applySessions = {
      create: jest.fn(async () => ({ id: 'session-1', status: 'Pending' })),
    };
    const service = new ApplicationAutomationService(
      {} as Repository<AutomationRunEntity>,
      jobLeads as unknown as Repository<JobLeadEntity>,
      applySessions as unknown as ApplySessionsService,
    );

    const result = await service.fillFromJobLead('job-lead-2', {
      profile: {
        fullName: 'Jane Candidate',
        email: 'jane@example.com',
        resumeFileId: 'file-1',
      },
    });

    expect(applySessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'custom',
        mode: 'direct',
        jobUrl: 'https://boards.greenhouse.io/acme/jobs/1',
        resumeFileId: 'file-1',
      }),
    );
    expect(result).toEqual({ id: 'session-1', status: 'Pending' });
  });
});
