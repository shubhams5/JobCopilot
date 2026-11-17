import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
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
      {} as Repository<ApplicationEntity>,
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
    const runs = { create: jest.fn(), save: jest.fn() };
    const service = new ApplicationAutomationService(
      runs as unknown as Repository<AutomationRunEntity>,
      jobLeads as unknown as Repository<JobLeadEntity>,
      {} as Repository<ApplicationEntity>,
    );

    await expect(
      service.fillFromJobLead('job-lead-1', {
        profile: { fullName: 'Jane Candidate', email: 'jane@example.com' },
      }),
    ).rejects.toThrow(/Chrome extension/);
    expect(runs.create).not.toHaveBeenCalled();
  });
});
