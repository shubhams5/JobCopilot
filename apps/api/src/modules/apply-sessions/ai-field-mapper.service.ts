import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { findAnswerForPrompt } from './screening.util';
import {
  isCoverLetterField,
  isResumeField,
  matchLexiconField,
} from './field-lexicon';
import {
  ApplyAiSuggestion,
  ApplyFieldAnswer,
  NormalizedField,
} from './form-engine/normalized-field';
import {
  isWorkHistoryField,
  mapWorkHistoryFields,
  type WorkHistoryEntry,
} from './work-history-mapper';

const PLACEHOLDER_RE =
  /^\[[^\]]+\]$|\[Start Date\]|\[End Date\]|\[Previous Company\]|Role details based on|based on previous experie/i;

function isPlaceholderAnswer(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_RE.test(trimmed)) return true;
  if (/^\[.+\]$/.test(trimmed)) return true;
  return false;
}

@Injectable()
export class AiFieldMapperService {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
    private readonly aiService: AiService,
  ) {}

  async mapFields(fields: NormalizedField[]): Promise<{
    answers: ApplyFieldAnswer[];
    aiSuggestions: ApplyAiSuggestion[];
    coverLetterRequired: boolean;
  }> {
    const candidate = await this.candidateMemoryService.getCandidate();
    const answers: ApplyFieldAnswer[] = [];
    const answeredIds = new Set<string>();
    const unknown: NormalizedField[] = [];
    let coverLetterRequired = false;

    const workHistory = (candidate.workHistory ?? []) as WorkHistoryEntry[];
    for (const mapped of mapWorkHistoryFields(fields, workHistory)) {
      answers.push(mapped);
      answeredIds.add(mapped.fieldId);
    }

    for (const field of fields) {
      if (answeredIds.has(field.id)) {
        continue;
      }
      if (isCoverLetterField(field.label, field.name)) {
        coverLetterRequired = true;
        continue;
      }
      if (isResumeField(field.label, field.type, field.name)) {
        continue;
      }

      // Employment rows already handled; skip lexicon for remaining work-history labels.
      if (isWorkHistoryField(field.label)) {
        unknown.push(field);
        continue;
      }

      const lexicon = matchLexiconField(field.label, candidate);
      if (lexicon) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: lexicon.value,
          source: 'lexicon',
        });
        answeredIds.add(field.id);
        continue;
      }

      const screening = findAnswerForPrompt(
        field.label,
        candidate.screeningAnswers ?? {},
      );
      if (screening && !isPlaceholderAnswer(screening)) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: screening,
          source: 'memory',
        });
        answeredIds.add(field.id);
        continue;
      }

      unknown.push(field);
    }

    const aiSuggestions: ApplyAiSuggestion[] = [];
    if (unknown.length > 0) {
      const suggestions = await this.suggestWithAi(unknown, candidate);
      for (const suggestion of suggestions) {
        if (isPlaceholderAnswer(suggestion.value)) {
          continue;
        }
        aiSuggestions.push(suggestion);
        answers.push({
          fieldId: suggestion.fieldId,
          label: suggestion.label,
          value: suggestion.value,
          source: 'ai',
        });
      }
    }

    return { answers, aiSuggestions, coverLetterRequired };
  }

  private async suggestWithAi(
    fields: NormalizedField[],
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
  ): Promise<ApplyAiSuggestion[]> {
    const resumeSnippet = (candidate.resumeText ?? '').slice(0, 4000);
    const workHistory = JSON.stringify(candidate.workHistory ?? [], null, 0);
    const education = JSON.stringify(candidate.education ?? [], null, 0);

    const prompt = `Suggest short, concrete answers for these job-application form fields.
Use ONLY facts from Candidate Memory / resume below. Never invent employers, dates, or CTC.
If you do not know a value, OMIT that field from the response (do not use placeholders).
Never return values like "[Start Date]", "[Previous Company]", or bracketed templates.

Return JSON: {"answers":[{"fieldId":"...","label":"...","value":"...","rationale":"..."}]}

Fields:
${JSON.stringify(fields.map((f) => ({ fieldId: f.id, label: f.label, type: f.type, required: f.required })))}

Candidate:
Name: ${candidate.fullName ?? ''}
Role: ${candidate.currentDesignation ?? ''}
Company: ${candidate.currentCompany ?? ''}
Location: ${candidate.location ?? ''}
Experience months: ${candidate.totalExperienceMonths ?? ''}
Skills: ${[
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
      ...(candidate.devopsSkills ?? []),
      ...(candidate.aiSkills ?? []),
    ].join(', ')}
Summary: ${candidate.professionalSummary ?? ''}
Work history JSON: ${workHistory}
Education JSON: ${education}
Screening answers: ${JSON.stringify(candidate.screeningAnswers ?? {})}
Resume path: ${candidate.resumePath ?? ''}
Resume text (truncated):
${resumeSnippet}`;

    try {
      const { text } = await this.aiService.generateJson(prompt);
      const parsed = JSON.parse(text) as {
        answers?: ApplyAiSuggestion[];
      };
      return (parsed.answers ?? []).filter(
        (item) =>
          item.fieldId &&
          item.value &&
          !isPlaceholderAnswer(String(item.value)),
      );
    } catch {
      return [];
    }
  }
}
