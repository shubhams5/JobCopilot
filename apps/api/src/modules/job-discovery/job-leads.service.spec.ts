import { Repository } from 'typeorm';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { JobLeadEntity } from './job-lead.entity';
import { JobLeadsService } from './job-leads.service';

describe('JobLeadsService bulk removal', () => {
  it('deletes the selected leads and reports the affected count', async () => {
    const repository = {
      delete: jest.fn().mockResolvedValue({ affected: 2 }),
    };
    const service = new JobLeadsService(
      repository as unknown as Repository<JobLeadEntity>,
      {} as FitScoringService,
    );

    await expect(service.removeMany(['lead-1', 'lead-2'])).resolves.toEqual({
      deleted: 2,
    });
    expect(repository.delete).toHaveBeenCalledWith(['lead-1', 'lead-2']);
  });
});
