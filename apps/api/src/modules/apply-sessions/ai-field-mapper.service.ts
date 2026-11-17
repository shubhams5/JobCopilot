import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { findAnswerForPrompt } from './screening.util';
import {
  CandidateFacts,
  resolveAnswer,
} from '../candidate-memory/screening-answer.engine';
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

function elapsedMs(startedAt: number) {
  return Date.now() - startedAt;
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
    /** Cover letter body from the same AI batch (when generated). */
    coverLetter: string | null;
  }> {
    const totalStarted = Date.now();
    const memoryStarted = Date.now();
    const candidate = await this.candidateMemoryService.getCandidate();
    console.log(
      `[ApplyAssist] candidate memory: ${elapsedMs(memoryStarted)}ms`,
    );

    const deterministicStarted = Date.now();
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
          verified: lexicon.verified === true,
          requiresReview: lexicon.requiresReview === true,
          reason: lexicon.reason,
          resolutionSource:
            lexicon.verified === true ? 'verified_memory' : 'candidate_fact',
          confidence: lexicon.verified === true ? 0.95 : 0.7,
        });
        answeredIds.add(field.id);
        continue;
      }

      const resolved = resolveAnswer(field.label, factsFromCandidate(candidate));
      if (resolved.conflict || (resolved.answer && !isPlaceholderAnswer(resolved.answer))) {
        if (resolved.answer && !isPlaceholderAnswer(resolved.answer)) {
          answers.push({
            fieldId: field.id,
            label: field.label,
            value: resolved.answer,
            source: 'memory',
            verified: resolved.verified,
            requiresReview: resolved.requiresReview,
            matchedFact: resolved.matchedFact,
            reason: resolved.reason,
            resolutionSource: resolved.source,
            confidence: resolved.confidence,
          });
          answeredIds.add(field.id);
          continue;
        }
      }

      const screening = findAnswerForPrompt(
        field.label,
        candidate.screeningAnswers ?? {},
      );
      if (
        screening &&
        !isPlaceholderAnswer(screening) &&
        resolved.verified
      ) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: screening,
          source: 'memory',
          verified: true,
          requiresReview: false,
          resolutionSource: 'verified_memory',
          confidence: 0.98,
        });
        answeredIds.add(field.id);
        continue;
      }

      if (!resolved.eligibleForDraft) {
        answers.push({
          fieldId: field.id,
          label: field.label,
          value: '',
          source: 'memory',
          verified: false,
          requiresReview: true,
          reason: resolved.reason ?? 'Unknown. Not invented.',
          resolutionSource: 'candidate_fact',
          confidence: 0,
        });
        answeredIds.add(field.id);
        continue;
      }

      if (/portfolio|twitter|other\s*website/i.test(field.label)) {
        continue;
      }

      if (isSalaryField(field.label) || isYesNoField(field)) {
        unknown.push(field);
        continue;
      }

      unknown.push(field);
    }

    console.log(
      `[ApplyAssist] field mapping: ${elapsedMs(deterministicStarted)}ms (resolved=${answers.length} unknown=${unknown.length} coverLetter=${coverLetterRequired})`,
    );

    const aiSuggestions: ApplyAiSuggestion[] = [];
    let coverLetter: string | null = null;

    const needsAi = unknown.length > 0 || coverLetterRequired;
    if (needsAi) {
      const coverLetterOnly = unknown.length === 0 && coverLetterRequired;
      const aiStarted = Date.now();
      const aiResult = await this.suggestWithAi(
        unknown,
        candidate,
        coverLetterRequired,
      );
      console.log(
        `[ApplyAssist] AI batch: ${elapsedMs(aiStarted)}ms (coverLetterOnly=${coverLetterOnly} chunks=${Math.max(1, Math.ceil(unknown.length / 12))})`,
      );

      coverLetter = aiResult.coverLetter;

      for (const suggestion of aiResult.suggestions) {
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
          verified: false,
          requiresReview: true,
          resolutionSource: 'ai_draft',
          confidence: 0.45,
          reason: 'AI draft. Not a confirmed Candidate Memory fact.',
        });
        answeredIds.add(suggestion.fieldId);
      }
    } else {
      console.log('[ApplyAssist] AI batch: skipped (0 unknown fields)');
    }

    console.log(`[ApplyAssist] total: ${elapsedMs(totalStarted)}ms`);

    return {
      answers,
      aiSuggestions,
      coverLetterRequired,
      coverLetterFieldIds,
      coverLetter,
    };
  }

  private async suggestWithAi(
    fields: NormalizedField[],
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
    includeCoverLetter: boolean,
  ): Promise<{
    suggestions: ApplyAiSuggestion[];
    coverLetter: string | null;
  }> {
    const chunks: NormalizedField[][] = [];
    for (let index = 0; index < fields.length; index += 12) {
      chunks.push(fields.slice(index, index + 12));
    }
    if (!chunks.length) {
      chunks.push([]);
    }

    const suggestions: ApplyAiSuggestion[] = [];
    let coverLetter: string | null = null;
    for (let index = 0; index < chunks.length; index += 1) {
      const chunkResult = await this.suggestChunk(
        chunks[index],
        candidate,
        includeCoverLetter && index === 0,
      );
      suggestions.push(...chunkResult.suggestions);
      if (chunkResult.coverLetter) {
        coverLetter = chunkResult.coverLetter;
      }
    }
    return { suggestions, coverLetter };
  }

  private async suggestChunk(
    fields: NormalizedField[],
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
    includeCoverLetter: boolean,
  ): Promise<{
    suggestions: ApplyAiSuggestion[];
    coverLetter: string | null;
  }> {
    const context = compactCandidateContext(candidate);
    const coverLetterInstruction = includeCoverLetter
      ? `
Also write a concise cover letter (180-250 words) for this candidate using only Candidate Memory facts.
Include it as "coverLetter" (string) in the JSON root.`
      : `
Do not include a coverLetter field.`;

    const fieldsInstruction =
      fields.length === 0
        ? `There are no unresolved form fields. Return "answers": [] and focus on coverLetter only.`
        : `Suggest short, concrete answers for EVERY unresolved narrative field listed.
Use ONLY the facts below. Never invent employers, dates, compensation, notice period, or years in a technology.
Never copy total experience into a technology-specific question.
For radio/select fields, value MUST be one of the provided options (exact option text).
If a fact is missing, OMIT that field.`;

    const prompt = `${fieldsInstruction}
${coverLetterInstruction}

Return JSON: {"answers":[{"fieldId":"...","label":"...","value":"...","rationale":"..."}]${includeCoverLetter ? ',"coverLetter":"..."' : ''}}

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

Candidate context (compact, not the full resume):
${context}`;

    try {
      const { text } = await this.withTimeout(
        this.aiService.generateJson(prompt, 'fast'),
        20000,
      );
      const parsed = JSON.parse(text) as {
        answers?: ApplyAiSuggestion[];
        coverLetter?: string;
      };
      const suggestions = (parsed.answers ?? []).filter(
        (item) =>
          item.fieldId &&
          item.value &&
          !isPlaceholderAnswer(String(item.value)),
      );
      const coverLetter =
        typeof parsed.coverLetter === 'string' && parsed.coverLetter.trim()
          ? parsed.coverLetter.trim()
          : null;
      return { suggestions, coverLetter };
    } catch (error) {
      if (
        error instanceof HttpException &&
        error.getStatus() === HttpStatus.TOO_MANY_REQUESTS
      ) {
        console.warn(
          '[ApplyAssist] AI rate limited (429); leaving unresolved fields for review',
        );
      } else {
        console.warn(
          '[ApplyAssist] AI batch failed; leaving unresolved fields for review',
        );
      }
      return { suggestions: [], coverLetter: null };
    }
  }

  private withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`AI request timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
      work.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}

function compactCandidateContext(
  candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
): string {
  const summary = (candidate.professionalSummary ?? candidate.resumeText ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
  const skills = [
    ...(candidate.backendSkills ?? []),
    ...(candidate.frontendSkills ?? []),
    ...(candidate.databaseSkills ?? []),
    ...(candidate.devopsSkills ?? []),
    ...(candidate.aiSkills ?? []),
  ].join(', ');
  return [
    `Name: ${candidate.fullName ?? ''}`,
    `Role: ${candidate.currentDesignation ?? ''}`,
    `Company: ${candidate.currentCompany ?? ''}`,
    `Location: ${candidate.location ?? ''}`,
    `Skills: ${skills}`,
    `Summary: ${summary}`,
    `Work history: ${JSON.stringify(candidate.workHistory ?? []).slice(0, 1200)}`,
  ].join('\n');
}

function factsFromCandidate(
  candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
): CandidateFacts {
  return {
    fullName: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone,
    location: candidate.location,
    currentCompany: candidate.currentCompany,
    currentDesignation: candidate.currentDesignation,
    totalExperienceMonths: candidate.totalExperienceMonths,
    noticePeriodDays: candidate.noticePeriodDays,
    currentCTC: candidate.currentCTC,
    expectedCTC: candidate.expectedCTC,
    linkedinUrl: candidate.linkedinUrl,
    githubUrl: candidate.githubUrl,
    portfolioUrl: candidate.portfolioUrl,
    professionalSummary: candidate.professionalSummary,
    backendSkills: candidate.backendSkills,
    frontendSkills: candidate.frontendSkills,
    databaseSkills: candidate.databaseSkills,
    cloudSkills: candidate.cloudSkills,
    devopsSkills: candidate.devopsSkills,
    aiSkills: candidate.aiSkills,
    screeningAnswers: candidate.screeningAnswers,
    screeningAnswerMeta: candidate.screeningAnswerMeta,
    factProvenance: candidate.factProvenance,
  };
}
