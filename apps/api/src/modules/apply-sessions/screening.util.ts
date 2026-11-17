import { ApplySessionQuestionResult } from './apply-session-item.entity';
import {
  resolveAnswer,
  ScreeningAnswerMeta,
} from '../candidate-memory/screening-answer.engine';

export function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function findAnswerForPrompt(
  prompt: string,
  answerBank: Record<string, string>,
): string | undefined {
  const screeningAnswerMeta: Record<string, ScreeningAnswerMeta> = {};
  for (const [key, value] of Object.entries(answerBank)) {
    if (!String(value ?? '').trim()) continue;
    screeningAnswerMeta[key] = { source: 'user', verified: true };
  }
  const resolved = resolveAnswer(prompt, {
    screeningAnswers: answerBank,
    screeningAnswerMeta,
  });
  if (!resolved.answer || resolved.conflict) {
    return undefined;
  }
  return resolved.answer;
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
