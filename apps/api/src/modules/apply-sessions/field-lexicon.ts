export type LexiconMatch = {
  value: string;
  source: 'lexicon' | 'memory';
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
  screeningAnswers?: Record<string, string> | null;
};

function nonEmpty(value?: string | null): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

const RULES: Array<{
  pattern: RegExp;
  resolve: (c: CandidateLike) => string | null;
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
    pattern: /\b(phone|mobile|tel)\b/i,
    resolve: (c) => nonEmpty(c.phone),
  },
  // Only *current* employer — bare "Company*" is handled by work-history walker.
  {
    pattern: /current\s*(employer|company)|present\s*(employer|company)/i,
    resolve: (c) => nonEmpty(c.currentCompany),
  },
  {
    pattern: /current\s*(title|designation|role)|present\s*(title|designation)/i,
    resolve: (c) => nonEmpty(c.currentDesignation),
  },
  {
    pattern: /current\s*location|^\s*location\*?$/i,
    resolve: (c) => nonEmpty(c.location),
  },
  {
    pattern:
      /years?\s*of\s*experience|total\s*experience|experience\s*\(years?\)/i,
    resolve: (c) =>
      c.totalExperienceMonths != null
        ? String(Math.round((c.totalExperienceMonths / 12) * 10) / 10)
        : nonEmpty(c.screeningAnswers?.['Total experience']),
  },
  {
    pattern: /notice\s*period/i,
    resolve: (c) =>
      c.noticePeriodDays != null
        ? `${c.noticePeriodDays} days`
        : nonEmpty(c.screeningAnswers?.['Notice Period']),
  },
  {
    pattern: /expected\s*(ctc|salary|compensation)/i,
    resolve: (c) =>
      c.expectedCTC != null
        ? String(c.expectedCTC)
        : nonEmpty(c.screeningAnswers?.['Expected CTC']),
  },
  {
    pattern: /current\s*(ctc|salary|compensation)/i,
    resolve: (c) =>
      c.currentCTC != null
        ? String(c.currentCTC)
        : nonEmpty(c.screeningAnswers?.['Current CTC']),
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
  // Legal / compliance radios — default No unless screening says otherwise.
  {
    pattern:
      /restrictive\s*covenant|non-?compete|litigation|criminal|conviction|conflict\s*of\s*interest/i,
    resolve: (c) =>
      nonEmpty(c.screeningAnswers?.['Restrictive covenants']) ??
      nonEmpty(c.screeningAnswers?.['Litigation']) ??
      'No',
  },
  // Follow-up text when compliance radios are No.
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
  const normalized = label.trim();
  // Allow explicit "Use name only"; skip other pronoun noise.
  if (/\bpronoun/i.test(normalized) && !/use\s*name\s*only/i.test(normalized)) {
    return null;
  }

  for (const rule of RULES) {
    if (!rule.pattern.test(normalized)) {
      continue;
    }
    const value = rule.resolve(candidate);
    if (value != null) {
      return { value, source: 'lexicon' };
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
