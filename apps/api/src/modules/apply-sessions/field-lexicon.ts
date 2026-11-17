import { extractSkillSubject } from '../candidate-memory/screening-answer.engine';

export type LexiconMatch = {
  value: string;
  source: 'lexicon' | 'memory';
  verified?: boolean;
  requiresReview?: boolean;
  reason?: string;
};

type CandidateLike = {
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  currentCompany?: string | null;
  currentDesignation?: string | null;
  totalExperienceMonths?: number | null;
  noticePeriodDays?: number | null;
  currentCTC?: number | null;
  expectedCTC?: number | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  professionalSummary?: string | null;
  screeningAnswers?: Record<string, string> | null;
  factProvenance?: {
    compensationVerified?: boolean;
    noticeVerified?: boolean;
    experienceVerified?: boolean;
    profileVerified?: boolean;
  } | null;
  screeningAnswerMeta?: Record<string, { verified?: boolean }> | null;
};

function nonEmpty(value?: string | null): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Short label for matching — avoids prose (summary body) triggering YOE rules. */
export function labelForLexiconMatch(label: string): string {
  let text = label.replace(/\s+/g, ' ').trim();
  const summaryHead = text.match(
    /^(summary(\s*\(optional\))?|professional\s*summary|about\s*(you|me)|short\s*bio)\b/i,
  );
  if (summaryHead) {
    return summaryHead[1];
  }
  if ((text.match(/\+\d/g) || []).length >= 2) {
    if (/phone|mobile|tel/i.test(text)) return 'Phone';
  }
  return text.slice(0, 100);
}

function answerVerified(
  candidate: CandidateLike,
  key: string,
  provenanceFlag?: boolean,
): boolean {
  if (provenanceFlag) return true;
  return candidate.screeningAnswerMeta?.[key]?.verified === true;
}

function formatExpectedCtc(c: CandidateLike): string | null {
  return (
    nonEmpty(c.screeningAnswers?.['Expected CTC']) ??
    (c.expectedCTC != null ? `${c.expectedCTC} LPA` : null)
  );
}

function formatCurrentCtc(c: CandidateLike): string | null {
  return (
    nonEmpty(c.screeningAnswers?.['Current CTC']) ??
    (c.currentCTC != null ? `${c.currentCTC} LPA` : null)
  );
}

const RULES: Array<{
  pattern: RegExp;
  resolve: (c: CandidateLike) => string | null;
  verified?: (c: CandidateLike) => boolean;
  reason?: string;
}> = [
  {
    pattern: /^(full\s*)?name\*?$|candidate\s*name|your\s*full\s*name/i,
    resolve: (c) => nonEmpty(c.fullName),
  },
  {
    pattern: /\bemail\b/i,
    resolve: (c) => nonEmpty(c.email),
  },
  {
    pattern: /^(phone|mobile|tel)\b|\b(phone|mobile)\s*(number|no\.?)?\*?$/i,
    resolve: (c) => nonEmpty(c.phone),
  },
  {
    pattern: /current\s*(employer|company)|present\s*(employer|company)/i,
    resolve: (c) => nonEmpty(c.currentCompany),
  },
  {
    pattern: /current\s*(title|designation|role)|present\s*(title|designation)/i,
    resolve: (c) => nonEmpty(c.currentDesignation),
  },
  {
    pattern: /current\s*location|^\s*location\*?$|^\s*address\b/i,
    resolve: (c) => nonEmpty(c.location),
  },
  {
    pattern:
      /^(summary|professional\s*summary|about\s*(you|me)|short\s*bio)(\s*\(optional\))?$/i,
    resolve: (c) => nonEmpty(c.professionalSummary),
  },
  // Strict YOE — must look like an experience question, not summary prose.
  {
    pattern:
      /^(years?\s*of\s*(professional\s+|total\s+)?experience|total\s*(years?\s*of\s*)?(professional\s+)?experience|overall\s+experience|experience\s*\(years?\)|how\s*many\s*years(\s+of)?\s+(experience|professional|total|work)\b|experience\s*in\s*years)\b/i,
    resolve: (c) =>
      c.totalExperienceMonths != null
        ? String(Math.round((c.totalExperienceMonths / 12) * 10) / 10)
        : nonEmpty(c.screeningAnswers?.['Total experience']),
    verified: (c) =>
      answerVerified(c, 'Total experience', c.factProvenance?.experienceVerified),
    reason: 'Total professional experience only. Not skill-specific.',
  },
  {
    pattern: /notice\s*period/i,
    resolve: (c) =>
      c.noticePeriodDays != null
        ? `${c.noticePeriodDays} days`
        : nonEmpty(c.screeningAnswers?.['Notice Period']),
    verified: (c) =>
      answerVerified(c, 'Notice Period', c.factProvenance?.noticeVerified),
    reason: 'Notice period needs confirmation when it came from a default.',
  },
  {
    pattern:
      /salary\s*expectation|expected\s*(ctc|salary|compensation)|compensation\s*expectation|expected\s*pay/i,
    resolve: (c) => formatExpectedCtc(c),
    verified: (c) =>
      answerVerified(c, 'Expected CTC', c.factProvenance?.compensationVerified),
    reason: 'Compensation is not confirmed just because a default exists.',
  },
  {
    pattern: /current\s*(ctc|salary|compensation)/i,
    resolve: (c) => formatCurrentCtc(c),
    verified: (c) =>
      answerVerified(c, 'Current CTC', c.factProvenance?.compensationVerified),
    reason: 'Compensation is not confirmed just because a default exists.',
  },
  {
    pattern: /linkedin/i,
    resolve: (c) => nonEmpty(c.linkedinUrl),
  },
  {
    pattern: /github/i,
    resolve: (c) => nonEmpty(c.githubUrl),
  },
  {
    pattern: /portfolio|personal\s*website/i,
    resolve: (c) => nonEmpty(c.portfolioUrl),
  },
  {
    pattern:
      /restrictive\s*covenant|non-?compete|litigation|criminal|conviction|conflict\s*of\s*interest/i,
    resolve: (c) =>
      nonEmpty(c.screeningAnswers?.['Restrictive covenants']) ??
      nonEmpty(c.screeningAnswers?.['Litigation']),
    verified: (c) =>
      c.screeningAnswerMeta?.['Restrictive covenants']?.verified === true ||
      c.screeningAnswerMeta?.['Litigation']?.verified === true,
    reason: 'Legal answers are used only when already stored.',
  },
  {
    pattern:
      /if\s*yes|otherwise.*n\/?a|brief\s*description|please\s*type.*n\/?a|please\s*explain/i,
    resolve: () => 'N/A',
  },
  {
    pattern: /^use\s*name\s*only$/i,
    resolve: () => 'Yes',
  },
];

export function matchLexiconField(
  label: string,
  candidate: CandidateLike,
): LexiconMatch | null {
  const normalized = labelForLexiconMatch(label);
  if (/\bpronoun/i.test(normalized) && !/use\s*name\s*only/i.test(normalized)) {
    return null;
  }
  if (extractSkillSubject(normalized) && /experience|years/i.test(normalized)) {
    return null;
  }

  for (const rule of RULES) {
    if (!rule.pattern.test(normalized)) {
      continue;
    }
    const value = rule.resolve(candidate);
    if (value != null) {
      const verified = rule.verified ? rule.verified(candidate) : undefined;
      return {
        value,
        source: 'lexicon',
        verified,
        requiresReview: rule.verified ? !verified : false,
        reason: rule.reason,
      };
    }
  }
  return null;
}

export function isCoverLetterField(label: string, name?: string) {
  return (
    /cover\s*letter|coverletter|message to hiring/i.test(label) ||
    /cover/i.test(name ?? '')
  );
}

export function isResumeField(label: string, type: string, name?: string) {
  return (
    type === 'file' ||
    /resume|curriculum|c\.?v\.?/i.test(label) ||
    /resume|cv/i.test(name ?? '')
  );
}

export function isSalaryField(label: string): boolean {
  return /salary|ctc|compensation|expected\s*pay/i.test(label);
}
