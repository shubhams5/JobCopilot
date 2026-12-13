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

  it('scores frontend recommended jobs when Full Stack + React/TS overlap', async () => {
    const lead = {
      title: 'Frontend Developers - Microsoft Tech(Contract-Offshore Remote-3 yrs)',
      company: 'Radiantpath Talent Solutions',
      location: 'Remote',
      description:
        'Key skills: SEO Optimization,React.js,Nextjs,Responsive Web Development,Html/Css,TypeScript,Analytics Instrumentation,API Integration',
      remote: true,
    } as JobLeadEntity;

    const result = await service.scoreJobLead(lead, {
      targetRoles: [
        'Senior Software Engineer',
        'Backend Engineer',
        'Full Stack Developer',
      ],
      requiredSkills: [
        'Node.js',
        'TypeScript',
        'NestJS',
        'Express.js',
        'React.js',
        'Next.js',
        'PostgreSQL',
        'MongoDB',
        'Elasticsearch',
        'Docker',
        'Kubernetes',
        'CI/CD',
        'Linux',
      ],
      preferredSkills: ['OpenAI', 'HuggingFace', 'RAG'],
      locations: ['Pune, India'],
    });

    // Role aligns via Full Stack ↔ frontend; 3 of first-5 skill slots match.
    expect(result.score).toBeGreaterThanOrEqual(55);
    expect(result.breakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'Role alignment',
          score: 25,
        }),
        expect.objectContaining({
          category: 'Required skills',
          matched: expect.arrayContaining(['TypeScript', 'React.js', 'Next.js']),
        }),
      ]),
    );
  });

  it('prevents substring false positives and matches skill aliases with word boundaries', async () => {
    const lead = {
      title: 'Backend Engineer',
      company: 'DataCo',
      location: 'Remote',
      description:
        'Good JavaScript, NoSQL, MongoDB, CSS, Postgres, K8s, and Golang experience.',
      remote: true,
    } as JobLeadEntity;

    const result = await service.scoreJobLead(lead, {
      targetRoles: ['Backend Engineer'],
      requiredSkills: ['Go', 'Java', 'C', 'SQL', 'PostgreSQL', 'Kubernetes'],
    });

    const skillsItem = result.breakdown.find(
      (item) => item.category === 'Required skills',
    );
    expect(skillsItem?.matched).toEqual(
      expect.arrayContaining(['Go', 'PostgreSQL', 'Kubernetes']),
    );
    expect(skillsItem?.matched).not.toContain('Java');
    expect(skillsItem?.matched).not.toContain('C');
    expect(skillsItem?.matched).not.toContain('SQL');
  });

  it('runs deterministic rule filters before LLM ranking and excludes rejected leads from LLM calls', async () => {
    const aiService = {
      generateJson: jest.fn().mockResolvedValue({
        provider: 'groq',
        text: JSON.stringify([
          {
            id: 'lead-pass',
            score: 92,
            reason: 'Strong NestJS and Postgres alignment.',
          },
        ]),
      }),
    };

    const serviceWithAi = new FitScoringService(
      repository as unknown as Repository<FitScoreEntity>,
      aiService as unknown as ConstructorParameters<typeof FitScoringService>[1],
    );

    const passingLead = {
      id: 'lead-pass',
      title: 'Senior Backend Engineer',
      company: 'Acme',
      location: 'Remote',
      description: 'TypeScript, NestJS, Postgres, Docker',
      remote: true,
      salaryMax: 150000,
    } as JobLeadEntity;

    const excludedLead = {
      id: 'lead-excluded',
      title: 'Unpaid Backend Intern',
      company: 'SpamCo',
      location: 'Remote',
      description: 'Unpaid internship with TypeScript',
      remote: true,
    } as JobLeadEntity;

    const ranked = await serviceWithAi.rankJobLeads(
      [excludedLead, passingLead],
      {
        targetRoles: ['Backend Engineer'],
        requiredSkills: ['TypeScript', 'PostgreSQL'],
        excludedKeywords: ['unpaid'],
        locations: ['Remote'],
        minimumSalary: 100000,
      },
      { useLlm: true, topN: 5 },
    );

    expect(ranked.filteredOut).toBe(1);
    expect(ranked.llmUsed).toBe(true);
    expect(aiService.generateJson).toHaveBeenCalledTimes(1);
    const promptSent = aiService.generateJson.mock.calls[0][0] as string;
    expect(promptSent).toContain('lead-pass');
    expect(promptSent).not.toContain('lead-excluded');
    expect(ranked.results[0].jobLead.id).toBe('lead-pass');
    expect(ranked.results[0].llmApplied).toBe(true);
    expect(ranked.results[1].jobLead.id).toBe('lead-excluded');
    expect(ranked.results[1].ruleFilter.passed).toBe(false);
  });
});
