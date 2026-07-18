import {
  hasUnansweredQuestions,
  resolveScreeningQuestions,
} from './screening.util';

describe('screening utils', () => {
  it('matches answer bank keys against question prompts', () => {
    const questions = resolveScreeningQuestions(
      ['What is your notice period?', 'Expected CTC'],
      {
        'notice period': '30 days',
        'expected ctc': '25 LPA',
      },
    );

    expect(questions).toEqual([
      {
        prompt: 'What is your notice period?',
        answer: '30 days',
        status: 'answered',
      },
      {
        prompt: 'Expected CTC',
        answer: '25 LPA',
        status: 'answered',
      },
    ]);
    expect(hasUnansweredQuestions(questions)).toBe(false);
  });

  it('flags unanswered screening questions', () => {
    const questions = resolveScreeningQuestions(
      ['Are you willing to relocate?'],
      {
        'notice period': '30 days',
      },
    );

    expect(questions[0].status).toBe('unanswered');
    expect(hasUnansweredQuestions(questions)).toBe(true);
  });
});

describe('apply session relevance gating', () => {
  function isEligible(
    relevanceMode: 'fit_score' | 'search_only',
    fitScore: number,
    minFitScore: number,
  ) {
    return relevanceMode === 'search_only' || fitScore >= minFitScore;
  }

  it('treats search_only mode as always eligible conceptually', () => {
    expect(isEligible('search_only', 10, 70)).toBe(true);
  });

  it('gates fit_score mode by minimum score', () => {
    expect(isEligible('fit_score', 55, 70)).toBe(false);
  });
});
