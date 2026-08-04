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

const RULES: Array<{ pattern: RegExp; resolve: (c: CandidateLike) => string | null }> = [
  {
    pattern: /\b(full\s*)?name\b|candidate\s*name/i,
    resolve: (c) => c.fullName ?? null,
  },
  {
    pattern: /\bemail\b/i,
    resolve: (c) => c.email ?? null,
  },
  {
    pattern: /\b(phone|mobile|tel)\b/i,
    resolve: (c) => c.phone ?? null,
  },
  {
    pattern: /current\s*(employer|company)|company\s*name/i,
    resolve: (c) => c.currentCompany ?? null,
  },
  {
    pattern: /current\s*(title|designation|role)|job\s*title/i,
    resolve: (c) => c.currentDesignation ?? null,
  },
  {
    pattern: /\b(city|location|based\s*in)\b/i,
    resolve: (c) => c.location ?? null,
  },
  {
    pattern: /years?\s*of\s*experience|total\s*experience|experience\s*\(years?\)/i,
    resolve: (c) =>
      c.totalExperienceMonths != null
        ? String(Math.round((c.totalExperienceMonths / 12) * 10) / 10)
        : null,
  },
  {
    pattern: /notice\s*period/i,
    resolve: (c) =>
      c.noticePeriodDays != null
        ? `${c.noticePeriodDays} days`
        : c.screeningAnswers?.['Notice Period'] ??
          c.screeningAnswers?.['notice period'] ??
          null,
  },
  {
    pattern: /expected\s*(ctc|salary|compensation)/i,
    resolve: (c) =>
      c.expectedCTC != null
        ? String(c.expectedCTC)
        : c.screeningAnswers?.['Expected CTC'] ?? null,
  },
  {
    pattern: /current\s*(ctc|salary|compensation)/i,
    resolve: (c) =>
      c.currentCTC != null
        ? String(c.currentCTC)
        : c.screeningAnswers?.['Current CTC'] ?? null,
  },
  {
    pattern: /linkedin/i,
    resolve: (c) => c.linkedinUrl ?? null,
  },
  {
    pattern: /github/i,
    resolve: (c) => c.githubUrl ?? null,
  },
  {
    pattern: /portfolio|personal\s*website|website\s*url/i,
    resolve: (c) => c.portfolioUrl ?? null,
  },
];

export function matchLexiconField(
  label: string,
  candidate: CandidateLike,
): LexiconMatch | null {
  for (const rule of RULES) {
    if (!rule.pattern.test(label)) {
      continue;
    }
    const value = rule.resolve(candidate);
    if (value != null && String(value).trim()) {
      return { value: String(value).trim(), source: 'lexicon' };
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
