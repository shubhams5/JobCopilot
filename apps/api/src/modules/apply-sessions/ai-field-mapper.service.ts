import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { findAnswerForPrompt } from './screening.util';
import {
  isCoverLetterField,
  isResumeField,
  isSalaryField,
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

const AI_BATCH_SIZE = 12;

function isPlaceholderAnswer(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_RE.test(trimmed)) return true;
  if (/^\[.+\]$/.test(trimmed)) return true;
  return false;
}

function isYesNoField(field: NormalizedField): boolean {
  if (field.type !== 'radio' && field.type !== 'select') return false;
  const options = (field.options ?? []).map((o) => o.trim().toLowerCase());
  if (options.length >= 2 && options.includes('yes') && options.includes('no')) {
    return true;
  }
  return /yes\s*\/\s*no|\byes\b.*\bno\b/i.test(field.label);
}

function isComplianceFollowUpField(field: NormalizedField): boolean {
  if (field.type !== 'textarea' && field.type !== 'text') return false;
  return /if\s*yes|otherwise.*n\/?a|brief\s*description|please\s*type.*n\/?a|please\s*explain|additional\s*(details|information)/i.test(
    field.label,
  );
}

function isUseNameOnlyField(field: NormalizedField): boolean {
  return field.type === 'checkbox' && /use\s*name\s*only/i.test(field.label);
}

function defaultYesNoAnswer(label: string): string | null {
  if (/restrictive|litigation|non-?compete|criminal|conviction/i.test(label)) {
    return 'No';
  }
  if (/based\s*in\s*india|authorized\s*to\s*work.*india/i.test(label)) {
    return 'Yes';
  }
  if (/available\s*to\s*start|within\s*two\s*months/i.test(label)) {
    return 'Yes';
  }
  if (/enterprise|business-?critical/i.test(label)) {
    return 'Yes';
  }
  if (/aws|azure/i.test(label)) {
    return 'Yes';
  }
  if (
    /authorized\s*to\s*work|legally\s*authorized|require\s*sponsorship/i.test(
      label,
    )
  ) {
    return null;
  }
  return null;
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
    coverLetterFieldIds: string[];
  }> {
    const candidate = await this.candidateMemoryService.getCandidate();
    const answers: ApplyFieldAnswer[] = [];
    const answeredIds = new Set<string>();
    const unknown: NormalizedField[] = [];
    const coverLetterFieldIds: string[] = [];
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
        if (field.type === 'file') {
          continue;
        }
        // Textarea cover letter — generate via CoverLetterService in extension layer.
        coverLetterRequired = true;
        coverLetterFieldIds.push(field.id);
        answeredIds.add(field.id);
        continue;
      }
      if (isResumeField(field.label, field.type, field.name)) {
        continue;
      }

      if (isWorkHistoryField(field.label)) {
        unknown.push(field);
        continue;
      }

      if (isUseNameOnlyField(field)) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: 'Yes',
          source: 'lexicon',
        });
        answeredIds.add(field.id);
        continue;
      }

      if (isComplianceFollowUpField(field)) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: 'N/A',
          source: 'lexicon',
        });
        answeredIds.add(field.id);
        continue;
      }

      const lexicon = matchLexiconField(field.label, {
        ...candidate,
        professionalSummary: candidate.professionalSummary,
      });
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

      if (isYesNoField(field)) {
        const yesNo = defaultYesNoAnswer(field.label);
        if (yesNo) {
          answers.push({
            fieldId: field.id,
            label: field.label,
            value: yesNo,
            source: 'lexicon',
          });
          answeredIds.add(field.id);
          continue;
        }
      }

      if (/portfolio|twitter|other\s*website/i.test(field.label)) {
        continue;
      }

      // Salary / experience questions always go to AI if lexicon missed them.
      if (isSalaryField(field.label) || isYesNoField(field)) {
        unknown.push(field);
        continue;
      }

      unknown.push(field);
    }

    const aiSuggestions: ApplyAiSuggestion[] = [];
    if (unknown.length > 0) {
      const suggestions = await this.suggestWithAiBatched(unknown, candidate);
      for (const suggestion of suggestions) {
        if (isPlaceholderAnswer(suggestion.value)) {
          continue;
        }
        if (answeredIds.has(suggestion.fieldId)) {
          continue;
        }
        aiSuggestions.push(suggestion);
        answers.push({
          fieldId: suggestion.fieldId,
          label: suggestion.label,
          value: suggestion.value,
          source: 'ai',
        });
        answeredIds.add(suggestion.fieldId);
      }
    }

    return {
      answers,
      aiSuggestions,
      coverLetterRequired,
      coverLetterFieldIds,
    };
  }

  private async suggestWithAiBatched(
    fields: NormalizedField[],
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
  ): Promise<ApplyAiSuggestion[]> {
    const out: ApplyAiSuggestion[] = [];
    for (let i = 0; i < fields.length; i += AI_BATCH_SIZE) {
      const batch = fields.slice(i, i + AI_BATCH_SIZE);
      const part = await this.suggestWithAi(batch, candidate);
      out.push(...part);
    }
    return out;
  }

  private async suggestWithAi(
    fields: NormalizedField[],
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
  ): Promise<ApplyAiSuggestion[]> {
    const resumeSnippet = (candidate.resumeText ?? '').slice(0, 4000);
    const workHistory = JSON.stringify(candidate.workHistory ?? [], null, 0);
    const education = JSON.stringify(candidate.education ?? [], null, 0);

    const prompt = `Suggest short, concrete answers for EVERY job-application form field listed.
Use ONLY facts from Candidate Memory / resume below. Never invent employers, dates, CTC, or URLs.
For Summary fields, use the professional summary text — never a single number like years of experience.
For salary / CTC / salary expectation fields, use Expected CTC (prefer screening "28 LPA" style).
For Yes/No questions about India work authorization, starting within two months, enterprise apps, or AWS/Azure, answer "Yes" unless screening says otherwise.
For Yes/No legal questions (covenants/litigation), answer "No".
For radio/select fields, value MUST be one of the provided options (exact option text).
If you do not know a value, OMIT that field (do not use placeholders or LinkedIn as portfolio).

Return JSON: {"answers":[{"fieldId":"...","label":"...","value":"...","rationale":"..."}]}

Fields:
${JSON.stringify(
  fields.map((f) => ({
    fieldId: f.id,
    label: f.label,
    type: f.type,
    required: f.required,
    options: f.options ?? undefined,
  })),
)}

Candidate:
Name: ${candidate.fullName ?? ''}
Role: ${candidate.currentDesignation ?? ''}
Company: ${candidate.currentCompany ?? ''}
Location: ${candidate.location ?? ''}
Experience months: ${candidate.totalExperienceMonths ?? ''}
Expected CTC: ${candidate.expectedCTC ?? ''} / ${candidate.screeningAnswers?.['Expected CTC'] ?? ''}
Current CTC: ${candidate.currentCTC ?? ''} / ${candidate.screeningAnswers?.['Current CTC'] ?? ''}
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
GitHub: ${candidate.githubUrl ?? ''}
Portfolio: ${candidate.portfolioUrl ?? ''}
LinkedIn: ${candidate.linkedinUrl ?? ''}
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
