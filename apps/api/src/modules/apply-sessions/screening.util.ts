import { ApplySessionQuestionResult } from './apply-session-item.entity';

export function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function findAnswerForPrompt(
  prompt: string,
  answerBank: Record<string, string>,
): string | undefined {
  const normalizedPrompt = normalizeText(prompt);

  for (const [key, value] of Object.entries(answerBank)) {
    const trimmed = String(value ?? '').trim();
    if (!trimmed) {
      continue;
    }
    const normalizedKey = normalizeText(key);
    if (
      normalizedPrompt.includes(normalizedKey) ||
      normalizedKey.includes(normalizedPrompt)
    ) {
      return trimmed;
    }
  }

  return undefined;
}

export function resolveScreeningQuestions(
  prompts: string[],
  answerBank: Record<string, string>,
): ApplySessionQuestionResult[] {
  return prompts.map((prompt) => {
    const answer = findAnswerForPrompt(prompt, answerBank);
    return {
      prompt,
      answer,
      status: answer ? 'answered' : 'unanswered',
    };
  });
}

export function hasUnansweredQuestions(questions: ApplySessionQuestionResult[]) {
  return questions.some((question) => question.status === 'unanswered');
}
