import { BadRequestException } from '@nestjs/common';
import { JobDiscoveryService } from './job-discovery.service';
import { JobLeadsService } from './job-leads.service';

describe('JobDiscoveryService', () => {
  const originalEnv = process.env.JOB_DISCOVERY_AUTOMATION_ENABLED;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.JOB_DISCOVERY_AUTOMATION_ENABLED;
    } else {
      process.env.JOB_DISCOVERY_AUTOMATION_ENABLED = originalEnv;
    }
  });

  it('requires explicit opt-in before browser discovery runs', async () => {
    delete process.env.JOB_DISCOVERY_AUTOMATION_ENABLED;

    const service = new JobDiscoveryService({} as JobLeadsService);

    await expect(
      service.discover({
        query: 'backend engineer',
        sources: ['linkedin'],
        limit: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
