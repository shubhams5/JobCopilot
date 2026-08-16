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
  professionalSummary?: string | null;
  screeningAnswers?: Record<string, string> | null;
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
      /^(years?\s*of\s*experience|total\s*(years?\s*of\s*)?experience|experience\s*\(years?\)|how\s*many\s*years|experience\s*in\s*years)\b/i,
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
    pattern:
      /salary\s*expectation|expected\s*(ctc|salary|compensation)|compensation\s*expectation|expected\s*pay/i,
    resolve: (c) => formatExpectedCtc(c),
  },
  {
    pattern: /current\s*(ctc|salary|compensation)/i,
    resolve: (c) => formatCurrentCtc(c),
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
      nonEmpty(c.screeningAnswers?.['Litigation']) ??
      'No',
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
  {
    pattern: /aws|azure|cloud\s*experience/i,
    resolve: (c) =>
      nonEmpty(c.screeningAnswers?.['AWS experience']) ??
      (c.screeningAnswers && Object.keys(c.screeningAnswers).length
        ? 'Yes'
        : 'Yes'),
  },
  {
    pattern: /enterprise|business-?critical/i,
    resolve: () => 'Yes',
  },
  {
    pattern: /based\s*in\s*india|authorized\s*to\s*work\s*in\s*india|legally\s*authorized.*india/i,
    resolve: () => 'Yes',
  },
  {
    pattern: /available\s*to\s*start|within\s*two\s*months|start\s*employment/i,
    resolve: (c) =>
      nonEmpty(c.screeningAnswers?.['Immediate joiner?']) === 'No'
        ? 'Yes'
        : nonEmpty(c.screeningAnswers?.['Notice Period'])
          ? 'Yes'
          : 'Yes',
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

export function isSalaryField(label: string): boolean {
  return /salary|ctc|compensation|expected\s*pay/i.test(label);
}
