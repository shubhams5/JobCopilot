import {
  buildHumanReadableSummary,
  normalizeStructured,
} from './jd-analysis.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { JdAnalyzeResultDto, JdExtractResultDto } from './jd-analysis.dto';

describe('JdAnalysisService helpers', () => {
  it('normalizes messy AI payloads into lists and nullables', () => {
    const normalized = normalizeStructured({
      summary: '  Backend role  ',
      requiredSkills: ['TypeScript', ' NestJS ', 'TypeScript'],
      preferredSkills: 'Redis',
      responsibilities: ['Build APIs'],
      yearsOfExperience: '',
      education: null,
      location: 'Bengaluru',
      salary: undefined,
      employmentType: 'Full-time',
      technologies: ['Node.js'],
      fitScore: '82.4',
      missingSkills: ['GraphQL'],
      strengths: ['NestJS'],
      recommendation: 'Apply',
    });

    expect(normalized.summary).toBe('Backend role');
    expect(normalized.requiredSkills).toEqual(['TypeScript', 'NestJS']);
    expect(normalized.preferredSkills).toEqual(['Redis']);
    expect(normalized.yearsOfExperience).toBeNull();
    expect(normalized.salary).toBeNull();
    expect(normalized.fitScore).toBe(82);
    expect(normalized.recommendation).toBe('Apply');
  });

  it('accepts a valid extract payload via class-validator', () => {
    const instance = plainToInstance(
      JdExtractResultDto,
      normalizeStructured({
        summary: 'A NestJS backend role.',
        requiredSkills: ['TypeScript'],
        preferredSkills: [],
        responsibilities: ['Ship APIs'],
        yearsOfExperience: '3+',
        education: null,
        location: null,
        salary: null,
        employmentType: 'Full-time',
        technologies: ['NestJS'],
      }),
    );

    expect(validateSync(instance)).toHaveLength(0);
  });

  it('rejects analyze payloads with invalid recommendation', () => {
    const instance = plainToInstance(JdAnalyzeResultDto, {
      summary: 'A NestJS backend role.',
      requiredSkills: ['TypeScript'],
      preferredSkills: [],
      responsibilities: ['Ship APIs'],
      yearsOfExperience: null,
      education: null,
      location: null,
      salary: null,
      employmentType: null,
      technologies: [],
      fitScore: 70,
      missingSkills: [],
      strengths: [],
      recommendation: 'Hire now',
    });

    expect(validateSync(instance).length).toBeGreaterThan(0);
  });

  it('builds a human-readable summary for analyze results', () => {
    const text = buildHumanReadableSummary(
      {
        summary: 'Strong backend opening.',
        requiredSkills: ['TypeScript'],
        preferredSkills: ['Redis'],
        responsibilities: [],
        yearsOfExperience: '4+',
        education: null,
        location: 'Remote',
        salary: null,
        employmentType: 'Full-time',
        technologies: ['NestJS'],
        fitScore: 78,
        missingSkills: ['Kafka'],
        strengths: ['TypeScript'],
        recommendation: 'Maybe',
      },
      'analyze',
    );

    expect(text).toContain('Strong backend opening.');
    expect(text).toContain('Fit score: 78/100');
    expect(text).toContain('Recommendation: Maybe');
    expect(text).toContain('Missing skills: Kafka');
  });
});
