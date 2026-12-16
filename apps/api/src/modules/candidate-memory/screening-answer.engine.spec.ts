import {
  resolveAnswer,
  resolveQuestionBatch,
  upsertScreeningAnswer,
} from './screening-answer.engine';

const verified = (key: string) => ({
  [key]: { source: 'user' as const, verified: true },
});

describe('screening answer engine', () => {
  it('reuses a confirmed exact answer', () => {
    const resolved = resolveAnswer('What is your notice period?', {
      screeningAnswers: { 'Notice Period': '30 days' },
      screeningAnswerMeta: verified('Notice Period'),
    });
    expect(resolved.answer).toBe('30 days');
    expect(resolved.source).toBe('verified_memory');
    expect(resolved.verified).toBe(true);
    expect(resolved.requiresReview).toBe(false);
  });

  it('treats equivalent backend questions as the same fact', () => {
    const facts = {
      screeningAnswers: { 'Backend experience': '5 years' },
      screeningAnswerMeta: verified('Backend experience'),
    };
    const questions = [
      'Years of backend development experience?',
      'How long have you worked as a backend developer?',
      'Total backend development experience?',
    ];
    const answers = resolveQuestionBatch(questions, facts).map(
      (item) => item.answer,
    );
    expect(answers).toEqual(['5 years', '5 years', '5 years']);
  });

  it('does not reuse total experience for a technology', () => {
    const resolved = resolveAnswer('How many years of Node.js experience?', {
      totalExperienceMonths: 72,
      factProvenance: { experienceVerified: true },
      backendSkills: ['Node.js'],
      screeningAnswers: { 'Total experience': '6' },
      screeningAnswerMeta: verified('Total experience'),
    });
    expect(resolved.answer).toBeNull();
    expect(resolved.eligibleForDraft).toBe(false);
    expect(resolved.reason).toMatch(/not substitutes/i);
  });

  it('does not treat MongoDB experience as Cosmos DB experience', () => {
    const resolved = resolveAnswer('Years of Cosmos DB experience?', {
      databaseSkills: ['MongoDB'],
      screeningAnswers: { 'MongoDB experience': '4 years' },
      screeningAnswerMeta: verified('MongoDB experience'),
    });
    expect(resolved.answer).toBeNull();
    expect(resolved.reason).toMatch(/Cosmos DB/i);
  });

  it('does not invent an unknown fact', () => {
    const resolved = resolveAnswer('What is your visa status?', {
      screeningAnswers: {},
    });
    expect(resolved.answer).toBeNull();
    expect(resolved.eligibleForDraft).toBe(false);
  });

  it('marks unverified compensation for review', () => {
    const resolved = resolveAnswer('Expected CTC', {
      expectedCTC: 28,
      factProvenance: { compensationVerified: false, seeded: true },
    });
    expect(resolved.answer).toBe('28 LPA');
    expect(resolved.verified).toBe(false);
    expect(resolved.requiresReview).toBe(true);
    expect(resolved.source).toBe('candidate_fact');
  });

  it('asks when confirmed answers conflict', () => {
    const resolved = resolveAnswer('Years of Node.js experience?', {
      screeningAnswers: {
        'Node.js experience': '3',
        'nodejs years': '5',
      },
      screeningAnswerMeta: {
        'Node.js experience': { source: 'user', verified: true },
        'nodejs years': { source: 'user', verified: true },
      },
    });
    expect(resolved.conflict).toBe(true);
    expect(resolved.answer).toBeNull();
  });

  it('saves a confirmed answer and updates the same fact instead of duplicating', () => {
    const created = upsertScreeningAnswer(
      {},
      {},
      'Notice Period',
      '30 days',
    );
    expect(created.bank[created.key]).toBe('30 days');
    expect(created.meta[created.key].verified).toBe(true);

    const blocked = upsertScreeningAnswer(
      created.bank,
      created.meta,
      'What is your notice period?',
      '45 days',
    );
    expect(blocked.conflict?.existing).toBe('30 days');
    expect(Object.keys(blocked.bank)).toHaveLength(1);

    const replaced = upsertScreeningAnswer(
      created.bank,
      created.meta,
      'What is your notice period?',
      '45 days',
      { overwrite: true },
    );
    expect(replaced.bank[created.key]).toBe('45 days');
    expect(Object.keys(replaced.bank)).toHaveLength(1);
  });

  it('leaves narrative questions eligible for one draft', () => {
    const resolved = resolveAnswer('Why do you want this role?', {
      professionalSummary: 'Backend engineer.',
    });
    expect(resolved.answer).toBeNull();
    expect(resolved.eligibleForDraft).toBe(true);
  });

  it('matches canonical skill aliases for Naukri years-of-experience questions', () => {
    const aliasGroups: Array<{
      storedKey: string;
      storedValue: string;
      aliases: string[];
    }> = [
      {
        storedKey: 'Years of experience in React',
        storedValue: '5',
        aliases: ['React', 'React.js', 'ReactJS', 'React.Js'],
      },
      {
        storedKey: 'Years of experience in Node.js',
        storedValue: '6',
        aliases: ['Node', 'Node.js', 'NodeJS'],
      },
      {
        storedKey: 'Years of experience in Next.js',
        storedValue: '3',
        aliases: ['Next', 'Next.js', 'NextJS'],
      },
      {
        storedKey: 'Years of experience in NestJS',
        storedValue: '4',
        aliases: ['Nest', 'NestJS', 'Nest.js'],
      },
      {
        storedKey: 'Years of experience in MongoDB',
        storedValue: '5',
        aliases: ['Mongo', 'MongoDB'],
      },
      {
        storedKey: 'Years of experience in PostgreSQL',
        storedValue: '4',
        aliases: ['Postgres', 'PostgreSQL'],
      },
      {
        storedKey: 'Years of experience in Kubernetes',
        storedValue: '2',
        aliases: ['K8s', 'Kubernetes'],
      },
    ];

    for (const group of aliasGroups) {
      const facts = {
        screeningAnswers: { [group.storedKey]: group.storedValue },
        screeningAnswerMeta: verified(group.storedKey),
      };

      for (const alias of group.aliases) {
        const question = `How many years of experience do you have in ${alias}?`;
        const resolved = resolveAnswer(question, facts);
        expect(resolved.answer).toBe(group.storedValue);
        expect(resolved.source).toBe('verified_memory');
        expect(resolved.verified).toBe(true);
      }
    }
  });

  it('never copies total experience into a skill-specific alias question', () => {
    for (const alias of ['React.Js', 'Node', 'Next', 'Nest', 'Mongo', 'Postgres', 'K8s']) {
      const resolved = resolveAnswer(
        `How many years of experience do you have in ${alias}?`,
        {
          totalExperienceMonths: 84,
          factProvenance: { experienceVerified: true },
          screeningAnswers: { 'Total experience': '7' },
          screeningAnswerMeta: verified('Total experience'),
        },
      );
      expect(resolved.answer).toBeNull();
      expect(resolved.eligibleForDraft).toBe(false);
    }
  });

  it('derives location answers from verified current location and requires review on derived No', () => {
    const facts = {
      location: 'Pune, Maharashtra',
      factProvenance: { profileVerified: true },
      screeningAnswers: {
        'Years of experience in Node.js': '6',
        'Years of experience in NestJS': '4',
      },
      screeningAnswerMeta: {
        'Years of experience in Node.js': { source: 'user' as const, verified: true },
        'Years of experience in NestJS': { source: 'user' as const, verified: true },
      },
    };

    const slashMatch = resolveAnswer('Are you currently staying in pune/kochi', facts);
    expect(slashMatch.answer).toBe('Yes');
    expect(slashMatch.source).toBe('derived-from-fact');
    expect(slashMatch.confidence).toBeGreaterThanOrEqual(0.9);
    expect(slashMatch.requiresReview).toBe(false);
    expect(slashMatch.reason).toContain('Derived from your current location: Pune, Maharashtra');

    const orMatch = resolveAnswer('Are you currently staying in Pune or Mumbai?', facts);
    expect(orMatch.answer).toBe('Yes');
    expect(orMatch.source).toBe('derived-from-fact');
    expect(orMatch.confidence).toBeGreaterThanOrEqual(0.9);

    const noMatch = resolveAnswer('Are you based in Bangalore/Hyderabad?', facts);
    expect(noMatch.answer).toBe('No');
    expect(noMatch.source).toBe('derived-from-fact');
    expect(noMatch.requiresReview).toBe(true);
    expect(noMatch.verified).toBe(false);

    const nodejs = resolveAnswer('How many years of Experience do you have in nodejs', facts);
    expect(nodejs.answer).toBe('6');
    expect(nodejs.source).toBe('verified_memory');

    const nestjs = resolveAnswer('How many years of experience do you have in Nestjs?', facts);
    expect(nestjs.answer).toBe('4');
    expect(nestjs.source).toBe('verified_memory');

    // Unverified location must not derive an answer.
    const unverified = resolveAnswer('Are you currently staying in pune/kochi', {
      location: 'Pune, Maharashtra',
      factProvenance: { profileVerified: false },
    });
    expect(unverified.answer).toBeNull();
  });
});
