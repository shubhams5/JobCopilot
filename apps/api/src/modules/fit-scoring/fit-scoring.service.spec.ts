import { Repository } from 'typeorm';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { FitScoreEntity } from './fit-score.entity';
import { FitScoringService } from './fit-scoring.service';

type FitScoreRepositoryMock = {
  create: jest.Mock<FitScoreEntity, [Partial<FitScoreEntity>]>;
  save: jest.Mock<Promise<FitScoreEntity>, [FitScoreEntity]>;
};

describe('FitScoringService', () => {
  let service: FitScoringService;
  let repository: FitScoreRepositoryMock;

  beforeEach(() => {
    repository = {
      create: jest.fn((entity) => entity as FitScoreEntity),
      save: jest.fn(async (entity) => ({
        ...entity,
        id: 'fit-score-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
    };

    service = new FitScoringService(
      repository as unknown as Repository<FitScoreEntity>,
    );
  });

  it('returns a strong fit when role, skills, location, and salary match', async () => {
    const lead = {
      title: 'Senior Backend Engineer',
      company: 'Acme',
      location: 'Remote',
      description:
        'Build APIs with NestJS, TypeScript, PostgreSQL, Redis, and distributed systems.',
      remote: true,
      salaryMax: 140000,
    } as JobLeadEntity;

    const result = await service.scoreJobLead(lead, {
      targetRoles: ['Backend Engineer'],
      requiredSkills: ['NestJS', 'TypeScript', 'PostgreSQL'],
      preferredSkills: ['Redis'],
      excludedKeywords: ['unpaid'],
      locations: ['Remote'],
      minimumSalary: 100000,
    });

    expect(result.score).toBe(100);
    expect(result.recommendation).toBe('Strong fit');
    expect(result.breakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'Required skills',
          matched: ['NestJS', 'TypeScript', 'PostgreSQL'],
        }),
      ]),
    );
  });

  it('penalizes leads containing excluded keywords', async () => {
    const lead = {
      title: 'Backend Engineer',
      company: 'Acme',
      description: 'This role is unpaid and requires weekend availability.',
    } as JobLeadEntity;

    const result = await service.scoreJobLead(lead, {
      targetRoles: ['Backend Engineer'],
      excludedKeywords: ['unpaid', 'weekend'],
    });

    expect(result.score).toBeLessThan(55);
    expect(result.recommendation).toBe('Weak fit');
    expect(result.breakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'Exclusions',
          matched: ['unpaid', 'weekend'],
          score: -30,
        }),
      ]),
    );
  });
});
