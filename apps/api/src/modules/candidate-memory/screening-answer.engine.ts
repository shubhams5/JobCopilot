export type AnswerResolutionSource =
  | 'verified_memory'
  | 'candidate_fact'
  | 'derived-from-fact'
  | 'ai_draft'
  | 'user';

export type ScreeningAnswerContext = {
  jobTitle?: string;
  company?: string;
  jobUrl?: string;
  capturedAt?: string;
};

export type ScreeningAnswerAlternative = {
  answer: string;
  source: string;
  capturedAt: string;
  context?: ScreeningAnswerContext;
};

export type ScreeningAnswerMeta = {
  source: 'user' | 'seed' | 'import' | 'ai' | 'naukri-manual';
  verified: boolean;
  updatedAt?: string;
  context?: ScreeningAnswerContext;
  alternatives?: ScreeningAnswerAlternative[];
};

export type FactProvenance = {
  seeded?: boolean;
  profileVerified?: boolean;
  compensationVerified?: boolean;
  noticeVerified?: boolean;
  experienceVerified?: boolean;
  relocationVerified?: boolean;
  resumeSource?: 'user' | 'import' | 'bundled-default' | null;
  resumeVerified?: boolean;
};

export type CandidateFacts = {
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
  allowRelocation?: boolean | null;
  backendSkills?: string[] | null;
  frontendSkills?: string[] | null;
  databaseSkills?: string[] | null;
  cloudSkills?: string[] | null;
  devopsSkills?: string[] | null;
  aiSkills?: string[] | null;
  screeningAnswers?: Record<string, string> | null;
  screeningAnswerMeta?: Record<string, ScreeningAnswerMeta> | null;
  factProvenance?: FactProvenance | null;
};

export type ResolvedAnswer = {
  question: string;
  answer: string | null;
  source: AnswerResolutionSource;
  confidence: number;
  verified: boolean;
  requiresReview: boolean;
  matchedFact?: string;
  reason?: string;
  eligibleForDraft: boolean;
  conflict?: boolean;
};

export type FullTextHit = {
  key: string;
  answer: string;
  rank: number;
};

type BankRow = {
  key: string;
  value: string;
  canonical: string;
  skill?: string;
  verified: boolean;
};

const SKILL_ALIASES: Array<[RegExp, string]> = [
  [/\bcosmos\s*db\b|\bcosmosdb\b|\bazure\s+cosmos\b/i, 'cosmos db'],
  [/\bmongodb\b|\bmongo\b/i, 'mongodb'],
  [/\bpostgresql\b|\bpostgres\b/i, 'postgresql'],
  [/\bnode\.?js\b|\bnodejs\b|\bnode\b/i, 'node.js'],
  [/\bnest\.?js\b|\bnestjs\b|\bnest\b/i, 'nestjs'],
  [/\breact\.?js\b|\breactjs\b|\breact\b/i, 'react'],
  [
    /\bnext\.?js\b|\bnextjs\b|\bin\s+next\b|\bwith\s+next\b|\bnext\s+(?:experience|years?|framework|developer|dev)\b|^next$/i,
    'next.js',
  ],
  [/\bexpress\.?js\b|\bexpress\b/i, 'express'],
  [/\btypescript\b/i, 'typescript'],
  [/\bjavascript\b/i, 'javascript'],
  [/\bkubernetes\b|\bk8s\b/i, 'kubernetes'],
  [/\bdocker\b/i, 'docker'],
  [/\belasticsearch\b/i, 'elasticsearch'],
  [/\baws\b|\bamazon web services\b/i, 'aws'],
  [/\bazure\b/i, 'azure'],
  [/\bgcp\b|\bgoogle cloud\b/i, 'gcp'],
  [/\bbackend\b|\bback-end\b/i, 'backend'],
  [/\bfrontend\b|\bfront-end\b/i, 'frontend'],
  [/\bfull[\s-]?stack\b/i, 'full stack'],
];

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'in',
  'on',
  'for',
  'to',
  'and',
  'or',
  'your',
  'you',
  'do',
  'does',
  'have',
  'has',
  'how',
  'many',
  'what',
  'is',
  'are',
  'please',
  'with',
  'as',
  'a',
  'long',
  'worked',
  'working',
  'work',
]);

export function normalizeQuestionKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9.+#\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSkillSubject(question: string): string | undefined {
  const text = question.toLowerCase();
  for (const [pattern, skill] of SKILL_ALIASES) {
    if (pattern.test(text)) {
      return skill;
    }
  }
  return undefined;
}

function isYearsQuestion(question: string): boolean {
  return /how\s+long|how\s+many\s+years|years?\s+of|experience\s+in\s+years|total\s+.+\s+experience|worked\s+as|work\s+experience/i.test(
    question,
  );
}

function isYesNoQuestion(question: string): boolean {
  return /^(do|did|have|has|are|can|will)\b|\?$|yes\s*\/\s*no/i.test(
    question.trim(),
  );
}

function looksLikeDuration(value?: string): boolean {
  return /\d/.test(value ?? '');
}

export function canonicalQuestion(question: string, answer?: string): {
  canonical: string;
  skill?: string;
  kind:
    | 'skill_years'
    | 'skill_yesno'
    | 'total_experience'
    | 'current_ctc'
    | 'expected_ctc'
    | 'notice'
    | 'relocation'
    | 'summary'
    | 'narrative'
    | 'identity'
    | 'other';
} {
  const skill = extractSkillSubject(question);
  const text = normalizeQuestionKey(question);

  if (/current\s+(ctc|salary|compensation|pay)/i.test(text)) {
    return { canonical: 'current ctc', kind: 'current_ctc', skill };
  }
  if (
    /expected\s+(ctc|salary|compensation|pay)|salary\s+expectation|compensation\s+expectation/i.test(
      text,
    )
  ) {
    return { canonical: 'expected ctc', kind: 'expected_ctc', skill };
  }
  if (/notice\s+period|notice\s+days/i.test(text) && !/serving\s+notice/i.test(text)) {
    return { canonical: 'notice period', kind: 'notice' };
  }
  if (
    /relocat|willing\s+to\s+move/i.test(text) &&
    !/willing\s+to\s+relocate\s+to\s+[a-z]/i.test(text)
  ) {
    return { canonical: 'relocation', kind: 'relocation' };
  }
  if (/^(summary|professional summary|short bio)\b/i.test(text)) {
    return { canonical: 'professional summary', kind: 'summary' };
  }
  if (skill && (isYearsQuestion(question) || looksLikeDuration(answer))) {
    return { canonical: `skill:${skill}:years`, skill, kind: 'skill_years' };
  }
  if (skill && (isYesNoQuestion(question) || /experience|familiar|worked with/i.test(text))) {
    return { canonical: `skill:${skill}:yesno`, skill, kind: 'skill_yesno' };
  }
  if (
    !skill &&
    /^(years of experience|total experience|total years|overall experience|how many years of experience|years of professional experience|total professional experience)\b/i.test(
      text,
    )
  ) {
    return { canonical: 'total experience', kind: 'total_experience' };
  }
  if (
    !skill &&
    /how many years/.test(text) &&
    /experience|professional|working/.test(text)
  ) {
    return { canonical: 'total experience', kind: 'total_experience' };
  }
  if (
    /why|tell us|describe|proud|motivation|cover letter|additional notes|strength/i.test(
      text,
    )
  ) {
    return { canonical: text, kind: 'narrative' };
  }
  if (/full name|email|phone|mobile|linkedin|github|portfolio|current company|current title|designation|location/i.test(text)) {
    return { canonical: text, kind: 'identity' };
  }
  return { canonical: text, skill, kind: 'other' };
}

function indexBank(facts: CandidateFacts): BankRow[] {
  const bank = facts.screeningAnswers ?? {};
  const meta = facts.screeningAnswerMeta ?? {};
  const rows: BankRow[] = [];
  for (const [key, raw] of Object.entries(bank)) {
    const value = String(raw ?? '').trim();
    if (!value) continue;
    const parsed = canonicalQuestion(key, value);
    rows.push({
      key,
      value,
      canonical: parsed.canonical,
      skill: parsed.skill,
      verified: meta[key]?.verified === true,
    });
  }
  return rows;
}

function tokens(value: string): string[] {
  return normalizeQuestionKey(value)
    .split(' ')
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

function lexicalScore(question: string, key: string): number {
  const left = new Set(tokens(question));
  const right = tokens(key);
  if (!left.size || !right.length) return 0;
  const overlap = right.filter((token) => left.has(token)).length;
  return overlap / right.length;
}

function skillsCompatible(questionSkill?: string, keySkill?: string): boolean {
  if (questionSkill && keySkill) return questionSkill === keySkill;
  if (questionSkill && !keySkill) return false;
  if (!questionSkill && keySkill) return false;
  return true;
}

function fromRow(
  question: string,
  row: BankRow,
  reason: string,
): ResolvedAnswer {
  if (row.verified) {
    return {
      question,
      answer: row.value,
      source: 'verified_memory',
      confidence: 0.98,
      verified: true,
      requiresReview: false,
      matchedFact: row.key,
      reason,
      eligibleForDraft: false,
    };
  }
  return {
    question,
    answer: row.value,
    source: 'candidate_fact',
    confidence: 0.62,
    verified: false,
    requiresReview: true,
    matchedFact: row.key,
    reason: `${reason} Stored value is not a confirmed fact.`,
    eligibleForDraft: false,
  };
}

function missing(
  question: string,
  reason: string,
  eligibleForDraft = false,
): ResolvedAnswer {
  return {
    question,
    answer: null,
    source: 'candidate_fact',
    confidence: 0,
    verified: false,
    requiresReview: true,
    reason,
    eligibleForDraft,
  };
}

function factAnswer(
  question: string,
  answer: string,
  matchedFact: string,
  verified: boolean,
  reason: string,
): ResolvedAnswer {
  return {
    question,
    answer,
    source: verified ? 'verified_memory' : 'candidate_fact',
    confidence: verified ? 0.95 : 0.7,
    verified,
    requiresReview: !verified,
    matchedFact,
    reason,
    eligibleForDraft: false,
  };
}

function yearsFromMonths(months?: number | null): string | null {
  if (months == null || Number.isNaN(months)) return null;
  const years = Math.round((months / 12) * 10) / 10;
  return String(years);
}

export function resolveAnswer(
  question: string,
  facts: CandidateFacts,
  options: {
    fullTextHits?: FullTextHit[];
    semanticAvailable?: boolean;
  } = {},
): ResolvedAnswer {
  const parsed = canonicalQuestion(question);
  const rows = indexBank(facts);
  const sameCanonical = rows.filter((row) => row.canonical === parsed.canonical);

  const verifiedValues = [
    ...new Set(sameCanonical.filter((row) => row.verified).map((row) => row.value)),
  ];
  if (verifiedValues.length > 1) {
    return {
      question,
      answer: null,
      source: 'candidate_fact',
      confidence: 0,
      verified: false,
      requiresReview: true,
      conflict: true,
      matchedFact: sameCanonical.map((row) => row.key).join(' | '),
      reason: 'Confirmed answers disagree. Pick the correct one.',
      eligibleForDraft: false,
    };
  }
  if (verifiedValues.length === 1) {
    const row = sameCanonical.find((item) => item.verified && item.value === verifiedValues[0]);
    if (row) {
      return fromRow(question, row, 'Exact confirmed screening answer.');
    }
  }

  const unverified = sameCanonical.find((row) => !row.verified);
  if (unverified) {
    return fromRow(question, unverified, 'Equivalent stored screening answer.');
  }

  if (parsed.kind === 'total_experience') {
    const verified = facts.factProvenance?.experienceVerified === true;
    const years = yearsFromMonths(facts.totalExperienceMonths);
    if (years) {
      return factAnswer(
        question,
        years,
        'totalExperienceMonths',
        verified,
        verified
          ? 'Structured total experience.'
          : 'Total experience is on file but not confirmed. It is not reused as skill-specific experience.',
      );
    }
  }

  if (parsed.kind === 'expected_ctc' || parsed.kind === 'current_ctc') {
    const verified = facts.factProvenance?.compensationVerified === true;
    const amount =
      parsed.kind === 'expected_ctc' ? facts.expectedCTC : facts.currentCTC;
    if (amount != null) {
      return factAnswer(
        question,
        `${amount} LPA`,
        parsed.kind,
        verified,
        verified
          ? 'Confirmed compensation fact.'
          : 'Compensation exists as a default or unverified value. Review it before use.',
      );
    }
  }

  if (parsed.kind === 'notice') {
    const verified = facts.factProvenance?.noticeVerified === true;
    if (facts.noticePeriodDays != null) {
      return factAnswer(
        question,
        `${facts.noticePeriodDays} days`,
        'noticePeriodDays',
        verified,
        verified
          ? 'Confirmed notice period.'
          : 'Notice period is on file but not confirmed.',
      );
    }
  }

  if (parsed.kind === 'summary' && facts.professionalSummary?.trim()) {
    const verified = facts.factProvenance?.profileVerified === true;
    return factAnswer(
      question,
      facts.professionalSummary.trim(),
      'professionalSummary',
      verified,
      'Professional summary from Candidate Memory.',
    );
  }

  if (parsed.kind === 'relocation') {
    const verified = facts.factProvenance?.relocationVerified === true;
    if (verified && facts.allowRelocation != null) {
      return factAnswer(
        question,
        facts.allowRelocation ? 'Yes' : 'No',
        'allowRelocation',
        true,
        'Confirmed relocation preference.',
      );
    }
  }

  if (parsed.kind === 'skill_years' && parsed.skill) {
    return missing(
      question,
      `No confirmed years for ${parsed.skill}. Total experience and related technologies are not substitutes.`,
      false,
    );
  }

  if (parsed.kind === 'skill_yesno' && parsed.skill) {
    return missing(
      question,
      `No explicitly confirmed screening answer for ${parsed.skill}. Skills lists are not used to auto-answer yes/no questions.`,
      false,
    );
  }

  const scored = rows
    .map((row) => ({
      row,
      score: lexicalScore(question, row.key),
    }))
    .filter(
      (item) =>
        item.score >= 0.6 &&
        skillsCompatible(parsed.skill, item.row.skill) &&
        item.row.canonical === parsed.canonical,
    )
    .sort((a, b) => b.score - a.score);

  if (scored[0]) {
    return fromRow(
      question,
      scored[0].row,
      'Matched by question wording, not by a different skill.',
    );
  }

  const hits = (options.fullTextHits ?? [])
    .map((hit) => {
      const hitParsed = canonicalQuestion(hit.key);
      return { hit, hitParsed };
    })
    .filter(
      (item) =>
        item.hit.rank > 0 &&
        item.hit.answer.trim() &&
        item.hitParsed.canonical === parsed.canonical &&
        skillsCompatible(parsed.skill, item.hitParsed.skill),
    )
    .sort((a, b) => b.hit.rank - a.hit.rank);

  if (hits[0]) {
    const row = rows.find((item) => item.key === hits[0].hit.key) ?? {
      key: hits[0].hit.key,
      value: hits[0].hit.answer.trim(),
      canonical: hits[0].hitParsed.canonical,
      skill: hits[0].hitParsed.skill,
      verified: false,
    };
    const semanticNote = options.semanticAvailable
      ? 'pgvector is installed, but no embedding column is used. PostgreSQL full text supplied this hit.'
      : 'PostgreSQL full text matched this question. pgvector is not required for this result.';
    return fromRow(question, row, semanticNote);
  }

  if (parsed.kind === 'narrative') {
    return missing(
      question,
      options.semanticAvailable
        ? 'No stored answer. A draft can be generated from confirmed context only.'
        : 'No stored answer. pgvector is not installed, so retrieval stayed lexical. A draft can be generated from confirmed context only.',
      true,
    );
  }

  if (parsed.kind === 'identity') {
    const identity = matchIdentity(question, facts);
    if (identity) return identity;
  }

  const derivedLocation = deriveLocationFactAnswer(question, facts);
  if (derivedLocation) {
    return derivedLocation;
  }

  return missing(
    question,
    'No matching Candidate Memory fact. Nothing was invented.',
    false,
  );
}

const LOCATION_QUESTION_PATTERN =
  /\b(?:staying\s+in|currently\s+in|based\s+in|residing\s+in|living\s+in|are\s+you\s+in|willing\s+to\s+relocate\s+to|work\s+from\s+office\s+in|wfo\s+in|comfortable\s+commuting\s+to|commuting\s+to)\s+([^?.!]+)/i;

const IGNORED_REGION_TOKENS = new Set([
  'india',
  'maharashtra',
  'karnataka',
  'kerala',
  'tamil nadu',
  'telangana',
  'andhra pradesh',
  'gujarat',
  'rajasthan',
  'uttar pradesh',
  'madhya pradesh',
  'west bengal',
  'haryana',
  'punjab',
  'bihar',
  'odisha',
  'goa',
  'assam',
  'jharkhand',
  'chhattisgarh',
  'uttarakhand',
  'himachal pradesh',
  'ncr',
  'usa',
  'us',
  'united states',
  'uk',
  'united kingdom',
  'canada',
  'remote',
  'hybrid',
  'onsite',
  'office',
  'location',
  'city',
]);

const CITY_SYNONYMS: Record<string, string> = {
  bengaluru: 'bangalore',
  bangalore: 'bangalore',
  gurugram: 'gurgaon',
  gurgaon: 'gurgaon',
  bombay: 'mumbai',
  mumbai: 'mumbai',
  madras: 'chennai',
  chennai: 'chennai',
  calcutta: 'kolkata',
  kolkata: 'kolkata',
  cochin: 'kochi',
  kochi: 'kochi',
  trivandrum: 'thiruvananthapuram',
  thiruvananthapuram: 'thiruvananthapuram',
  poona: 'pune',
  pune: 'pune',
  'new delhi': 'delhi',
  delhi: 'delhi',
};

function normalizeCityToken(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\b(currently|right now|at present|full time|for this role|to work|daily|everyday|only)\b/gi, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || IGNORED_REGION_TOKENS.has(cleaned)) return '';
  return CITY_SYNONYMS[cleaned] ?? cleaned;
}

function parseCityList(fragment: string): string[] {
  const parts = fragment
    .split(/\s*(?:\/|,|\bor\b|\band\b|&)\s*/i)
    .map((part) => normalizeCityToken(part))
    .filter(Boolean);
  return [...new Set(parts)];
}

function deriveLocationFactAnswer(
  question: string,
  facts: CandidateFacts,
): ResolvedAnswer | null {
  const match = question.match(LOCATION_QUESTION_PATTERN);
  if (!match?.[1]) return null;

  const rawLocation = facts.location?.trim();
  if (!rawLocation || facts.factProvenance?.profileVerified !== true) {
    return null;
  }

  const questionCities = parseCityList(match[1]);
  if (!questionCities.length) return null;

  const currentCities = parseCityList(rawLocation);
  if (!currentCities.length) return null;

  const matched = currentCities.some((city) => questionCities.includes(city));
  if (matched) {
    return {
      question,
      answer: 'Yes',
      source: 'derived-from-fact',
      confidence: 0.9,
      verified: false,
      requiresReview: false,
      matchedFact: 'location',
      reason: `Derived from your current location: ${rawLocation}`,
      eligibleForDraft: false,
    };
  }

  return {
    question,
    answer: 'No',
    source: 'derived-from-fact',
    confidence: 0.65,
    verified: false,
    requiresReview: true,
    matchedFact: 'location',
    reason: `Derived from your current location: ${rawLocation} (requires review)`,
    eligibleForDraft: false,
  };
}

function matchIdentity(
  question: string,
  facts: CandidateFacts,
): ResolvedAnswer | null {
  const text = normalizeQuestionKey(question);
  const verified = facts.factProvenance?.profileVerified === true;
  const pairs: Array<[RegExp, string | null | undefined, string]> = [
    [/full name|^name$/, facts.fullName, 'fullName'],
    [/email/, facts.email, 'email'],
    [/phone|mobile/, facts.phone, 'phone'],
    [/linkedin/, facts.linkedinUrl, 'linkedinUrl'],
    [/github/, facts.githubUrl, 'githubUrl'],
    [/portfolio|personal website/, facts.portfolioUrl, 'portfolioUrl'],
    [/current company|current employer/, facts.currentCompany, 'currentCompany'],
    [/current title|designation|current role/, facts.currentDesignation, 'currentDesignation'],
    [/^location$|current location|city/, facts.location, 'location'],
  ];
  for (const [pattern, value, fact] of pairs) {
    if (!pattern.test(text) || !value?.trim()) continue;
    return factAnswer(
      question,
      value.trim(),
      fact,
      verified,
      verified
        ? 'Structured profile fact.'
        : 'Profile value is present but not marked confirmed.',
    );
  }
  return null;
}

export function resolveQuestionBatch(
  questions: string[],
  facts: CandidateFacts,
  options: {
    fullTextHits?: Record<string, FullTextHit[]>;
    semanticAvailable?: boolean;
  } = {},
): ResolvedAnswer[] {
  return questions.map((question) =>
    resolveAnswer(question, facts, {
      fullTextHits: options.fullTextHits?.[question] ?? [],
      semanticAvailable: options.semanticAvailable,
    }),
  );
}

const SENSITIVE_QUESTION_PATTERN =
  /\b(password|passcode|otp|one[\s-]?time[\s-]?password|cvv|aadhaar|aadhar|pan\s*(?:card|number|no)|passport\s*(?:number|no)|ssn|social\s*security|driving\s*licen[cs]e|voter\s*id|pin\s*code)\b/i;

export function isSensitiveScreeningEntry(
  question: string,
  answer: string,
): boolean {
  const q = question.trim();
  const a = answer.trim();
  if (!a) return false;
  if (SENSITIVE_QUESTION_PATTERN.test(q)) return true;
  // Indian PAN (ABCDE1234F)
  if (/^[A-Z]{5}\d{4}[A-Z]$/i.test(a)) return true;
  // Indian Aadhaar (12 digits with optional spaces/hyphens)
  if (/^\d{4}[\s-]?\d{4}[\s-]?\d{4}$/.test(a)) return true;
  // US SSN (123-45-6789)
  if (/^\d{3}-\d{2}-\d{4}$/.test(a)) return true;
  // OTP / verification code
  if (/\b(otp|verification\s*code|security\s*code|passcode|pin)\b/i.test(q) && /^\d{4,8}$/.test(a)) {
    return true;
  }
  return false;
}

export function upsertScreeningAnswer(
  bank: Record<string, string>,
  meta: Record<string, ScreeningAnswerMeta>,
  question: string,
  answer: string,
  options: {
    overwrite?: boolean;
    source?: ScreeningAnswerMeta['source'];
    context?: ScreeningAnswerContext;
  } = {},
): {
  bank: Record<string, string>;
  meta: Record<string, ScreeningAnswerMeta>;
  conflict?: { key: string; existing: string };
  key: string;
} {
  const nextBank = { ...bank };
  const nextMeta = { ...meta };
  const parsed = canonicalQuestion(question);
  const trimmed = answer.trim();
  const existingKey =
    Object.keys(nextBank).find(
      (key) => canonicalQuestion(key).canonical === parsed.canonical,
    ) ?? null;
  const storageKey = existingKey ?? normalizeQuestionKey(question);
  const existing = String(nextBank[storageKey] ?? '').trim();
  const wasVerified = nextMeta[storageKey]?.verified === true;
  const now = new Date().toISOString();

  if (existing && existing !== trimmed && wasVerified && !options.overwrite) {
    const prevEntry = nextMeta[storageKey];
    const prevAlts = prevEntry?.alternatives ?? [];
    const alreadyFlagged = prevAlts.some((alt) => alt.answer === trimmed);
    if (!alreadyFlagged) {
      nextMeta[storageKey] = {
        ...prevEntry,
        alternatives: [
          ...prevAlts,
          {
            answer: trimmed,
            source: options.source ?? 'user',
            capturedAt: options.context?.capturedAt ?? now,
            ...(options.context ? { context: options.context } : {}),
          },
        ],
      };
    }
    return {
      bank: nextBank,
      meta: nextMeta,
      key: storageKey,
      conflict: { key: storageKey, existing },
    };
  }

  nextBank[storageKey] = trimmed;
  nextMeta[storageKey] = {
    source: options.source ?? 'user',
    verified: true,
    updatedAt: now,
    ...(options.context ? { context: options.context } : {}),
  };
  return { bank: nextBank, meta: nextMeta, key: storageKey };
}
