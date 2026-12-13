import { HttpException, HttpStatus } from '@nestjs/common';
import { AiFieldMapperService } from './ai-field-mapper.service';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { NormalizedField } from './form-engine/normalized-field';

function field(
  partial: Partial<NormalizedField> & Pick<NormalizedField, 'id' | 'label'>,
): NormalizedField {
  return {
    selector: `#${partial.id}`,
    type: 'text',
    required: false,
    ...partial,
  };
}

describe('AiFieldMapperService', () => {
  const candidate = {
    fullName: 'Alex Developer',
    email: 'alex@example.com',
    phone: '+919999999999',
    currentCompany: 'Acme',
    currentDesignation: 'Backend Engineer',
    totalExperienceMonths: 48,
    noticePeriodDays: 30,
    expectedCTC: 28,
    linkedinUrl: 'https://linkedin.com/in/alex',
    professionalSummary: 'Senior backend engineer.',
    screeningAnswers: {
      'Notice Period': '30 days',
      'Expected CTC': '28 LPA',
    },
    workHistory: [],
    education: [],
    backendSkills: ['Node.js'],
    frontendSkills: [],
    databaseSkills: [],
    devopsSkills: [],
    aiSkills: [],
  };

  let generateJson: jest.Mock;
  let mapper: AiFieldMapperService;

  beforeEach(() => {
    generateJson = jest.fn();
    const aiService = {
      generateJson,
    } as unknown as AiService;
    const candidateMemory = {
      getCandidate: jest.fn(async () => candidate),
    } as unknown as CandidateMemoryService;
    mapper = new AiFieldMapperService(candidateMemory, aiService);
  });

  it('resolves known Candidate Memory fields with zero AI calls', async () => {
    const result = await mapper.mapFields([
      field({ id: 'f1', label: 'Full Name' }),
      field({ id: 'f2', label: 'Email Address', type: 'email' }),
      field({ id: 'f3', label: 'Notice Period' }),
    ]);

    expect(generateJson).not.toHaveBeenCalled();
    expect(result.answers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fieldId: 'f1',
          value: 'Alex Developer',
          source: 'lexicon',
        }),
        expect.objectContaining({
          fieldId: 'f2',
          value: 'alex@example.com',
          source: 'lexicon',
        }),
        expect.objectContaining({
          fieldId: 'f3',
          value: '30 days',
        }),
      ]),
    );
    expect(result.aiSuggestions).toHaveLength(0);
  });

  it('batches multiple unresolved questions into exactly one AI request', async () => {
    generateJson.mockResolvedValue({
      provider: 'groq',
      text: JSON.stringify({
        answers: [
          {
            fieldId: 'u1',
            label: 'Why do you want this role?',
            value: 'I build scalable APIs at Acme.',
          },
          {
            fieldId: 'u2',
            label: 'What is your proudest project?',
            value: 'Led payments migration.',
          },
        ],
        coverLetter: 'Dear hiring manager…',
      }),
    });

    const result = await mapper.mapFields([
      field({ id: 'f1', label: 'Full Name' }),
      field({
        id: 'u1',
        label: 'Why do you want this role?',
        type: 'textarea',
      }),
      field({
        id: 'u2',
        label: 'What is your proudest project?',
        type: 'textarea',
      }),
      field({ id: 'cl', label: 'Cover Letter', type: 'textarea' }),
    ]);

    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledWith(
      expect.stringContaining('"fieldId":"u1"'),
      'fast',
    );
    const prompt = generateJson.mock.calls[0][0] as string;
    expect(prompt).toContain('"fieldId":"u2"');
    expect(prompt).toContain('coverLetter');

    expect(result.answers.find((a) => a.fieldId === 'u1')?.value).toBe(
      'I build scalable APIs at Acme.',
    );
    expect(result.answers.find((a) => a.fieldId === 'u2')?.value).toBe(
      'Led payments migration.',
    );
    expect(result.coverLetter).toBe('Dear hiring manager…');
    expect(result.coverLetterRequired).toBe(true);
  });

  it('maps AI answers by fieldId regardless of response order', async () => {
    generateJson.mockResolvedValue({
      provider: 'groq',
      text: JSON.stringify({
        answers: [
          { fieldId: 'b', label: 'Second', value: 'two' },
          { fieldId: 'a', label: 'First', value: 'one' },
        ],
      }),
    });

    const result = await mapper.mapFields([
      field({ id: 'a', label: 'Tell us about yourself', type: 'textarea' }),
      field({ id: 'b', label: 'Additional notes', type: 'textarea' }),
    ]);

    expect(result.answers.find((row) => row.fieldId === 'a')?.value).toBe(
      'one',
    );
    expect(result.answers.find((row) => row.fieldId === 'b')?.value).toBe(
      'two',
    );
  });

  it('soft-fails on Groq 429 and keeps deterministic answers', async () => {
    generateJson.mockRejectedValue(
      new HttpException('Groq rate limit', HttpStatus.TOO_MANY_REQUESTS),
    );

    const result = await mapper.mapFields([
      field({ id: 'f1', label: 'Full Name' }),
      field({
        id: 'u1',
        label: 'Why should we hire you?',
        type: 'textarea',
      }),
    ]);

    expect(result.answers).toEqual([
      expect.objectContaining({
        fieldId: 'f1',
        value: 'Alex Developer',
        source: 'lexicon',
      }),
    ]);
    expect(result.answers.find((a) => a.fieldId === 'u1')).toBeUndefined();
    expect(result.aiSuggestions).toHaveLength(0);
  });

  it('does not send unknown technology years to the AI', async () => {
    const result = await mapper.mapFields([
      field({
        id: 'cosmos',
        label: 'Years of Cosmos DB experience?',
        type: 'number',
      }),
      field({ id: 'f1', label: 'Full Name' }),
    ]);

    expect(generateJson).not.toHaveBeenCalled();
    expect(result.answers.find((row) => row.fieldId === 'cosmos')?.value).toBe(
      '',
    );
    expect(
      result.answers.find((row) => row.fieldId === 'cosmos')?.requiresReview,
    ).toBe(true);
  });

  it('reuses equivalent backend experience without an AI call', async () => {
    const memory = {
      getCandidate: jest.fn(async () => ({
        ...candidate,
        screeningAnswers: {
          ...candidate.screeningAnswers,
          'Backend experience': '5 years',
        },
        screeningAnswerMeta: {
          'Backend experience': { source: 'user', verified: true },
        },
      })),
    } as unknown as CandidateMemoryService;
    const local = new AiFieldMapperService(
      memory,
      { generateJson } as unknown as AiService,
    );
    const result = await local.mapFields([
      field({
        id: 'be',
        label: 'How long have you worked as a backend developer?',
      }),
    ]);
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.answers[0]).toEqual(
      expect.objectContaining({ value: '5 years', verified: true }),
    );
  });

  it('cover-letter-only forms still make exactly one AI request', async () => {
    generateJson.mockResolvedValue({
      provider: 'groq',
      text: JSON.stringify({
        answers: [],
        coverLetter: 'I am excited to apply for this role at your company.',
      }),
    });

    const result = await mapper.mapFields([
      field({ id: 'f1', label: 'Full Name' }),
      field({ id: 'f2', label: 'Email Address', type: 'email' }),
      field({ id: 'cl', label: 'Cover Letter', type: 'textarea' }),
    ]);

    expect(generateJson).toHaveBeenCalledTimes(1);
    const prompt = generateJson.mock.calls[0][0] as string;
    expect(prompt).toContain('coverLetter');
    expect(prompt).toContain('no unresolved form fields');
    expect(result.coverLetterRequired).toBe(true);
    expect(result.coverLetter).toBe(
      'I am excited to apply for this role at your company.',
    );
    expect(result.answers.every((a) => a.source !== 'ai')).toBe(true);
    expect(result.answers.find((a) => a.fieldId === 'f1')?.value).toBe(
      'Alex Developer',
    );
  });

  it('never auto-answers legal, work authorization, availability, AWS/Azure, compliance follow-up, or Use name only fields', async () => {
    const localMemory = {
      getCandidate: jest.fn(async () => ({
        ...candidate,
        cloudSkills: ['AWS', 'Azure'],
        devopsSkills: ['Kubernetes', 'Docker'],
        screeningAnswers: {},
        screeningAnswerMeta: {},
      })),
    } as unknown as CandidateMemoryService;
    const local = new AiFieldMapperService(
      localMemory,
      { generateJson } as unknown as AiService,
    );

    const fieldsToCheck: NormalizedField[] = [
      field({ id: 'auth', label: 'Are you legally authorized to work in India?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'visa', label: 'Will you now or in the future require visa sponsorship?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'cov', label: 'Are you bound by any restrictive covenants or non-compete agreements?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'lit', label: 'Have you ever been involved in litigation with a former employer?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'join', label: 'Can you start within 2 months?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'aws', label: 'Do you have enterprise AWS experience?', type: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'azure', label: 'How many years of Azure experience do you have?', type: 'number' }),
      field({ id: 'k8s', label: 'How many years of Kubernetes experience do you have?', type: 'number' }),
      field({ id: 'followup', label: 'If yes, please explain (otherwise type N/A)', type: 'textarea' }),
      field({ id: 'nameonly', label: 'Use name only', type: 'checkbox' }),
    ];

    const result = await local.mapFields(fieldsToCheck);

    expect(generateJson).not.toHaveBeenCalled();
    for (const f of fieldsToCheck) {
      const ans = result.answers.find((a) => a.fieldId === f.id);
      expect(ans).toBeDefined();
      expect(ans?.value).toBe('');
      expect(ans?.requiresReview).toBe(true);
      expect(ans?.verified).toBe(false);
    }
  });

  it('reuses explicitly verified screening answer for work authorization without AI call', async () => {
    const localMemory = {
      getCandidate: jest.fn(async () => ({
        ...candidate,
        screeningAnswers: {
          'Are you legally authorized to work in India?': 'Yes',
        },
        screeningAnswerMeta: {
          'Are you legally authorized to work in India?': {
            source: 'user',
            verified: true,
          },
        },
      })),
    } as unknown as CandidateMemoryService;
    const local = new AiFieldMapperService(
      localMemory,
      { generateJson } as unknown as AiService,
    );

    const result = await local.mapFields([
      field({
        id: 'auth',
        label: 'Are you legally authorized to work in India?',
        type: 'radio',
        options: ['Yes', 'No'],
      }),
    ]);

    expect(generateJson).not.toHaveBeenCalled();
    expect(result.answers[0]).toEqual(
      expect.objectContaining({
        fieldId: 'auth',
        value: 'Yes',
        verified: true,
        requiresReview: false,
        resolutionSource: 'verified_memory',
      }),
    );
  });
});
