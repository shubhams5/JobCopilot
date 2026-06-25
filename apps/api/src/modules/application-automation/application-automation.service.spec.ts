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
});
