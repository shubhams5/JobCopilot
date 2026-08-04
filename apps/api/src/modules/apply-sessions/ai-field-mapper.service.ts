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
    const unknown: NormalizedField[] = [];
    let coverLetterRequired = false;

    for (const field of fields) {
      if (isCoverLetterField(field.label, field.name)) {
        coverLetterRequired = true;
        continue;
      }
      if (isResumeField(field.label, field.type, field.name)) {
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
        continue;
      }

      const screening = findAnswerForPrompt(
        field.label,
        candidate.screeningAnswers ?? {},
      );
      if (screening) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: screening,
          source: 'memory',
        });
        continue;
      }

      if (field.required || field.type === 'textarea') {
        unknown.push(field);
      }
    }

    const aiSuggestions: ApplyAiSuggestion[] = [];
    if (unknown.length > 0) {
      const suggestions = await this.suggestWithAi(unknown, candidate);
      for (const suggestion of suggestions) {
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
    const prompt = `Suggest short answers for these job-application form fields for the candidate below.
Return JSON: {"answers":[{"fieldId":"...","label":"...","value":"...","rationale":"..."}]}

Fields:
${JSON.stringify(fields.map((f) => ({ fieldId: f.id, label: f.label, type: f.type, required: f.required })))}

Candidate:
Name: ${candidate.fullName ?? ''}
Role: ${candidate.currentDesignation ?? ''}
Company: ${candidate.currentCompany ?? ''}
Skills: ${[
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
    ].join(', ')}
Summary: ${candidate.professionalSummary ?? ''}
Screening answers: ${JSON.stringify(candidate.screeningAnswers ?? {})}`;

    try {
      const { text } = await this.aiService.generateJson(prompt);
      const parsed = JSON.parse(text) as {
        answers?: ApplyAiSuggestion[];
      };
      return (parsed.answers ?? []).filter(
        (item) => item.fieldId && item.value,
      );
    } catch {
      return [];
    }
  }
}
