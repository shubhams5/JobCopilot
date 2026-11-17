export type NormalizedFieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'file'
  | 'date'
  | 'number'
  | 'email'
  | 'phone'
  | 'password'
  | 'unknown';

export type NormalizedField = {
  id: string;
  name?: string;
  selector: string;
  type: NormalizedFieldType;
  label: string;
  required: boolean;
  options?: string[];
};

export type ApplyFieldAnswer = {
  fieldId: string;
  label: string;
  value: string;
  source: 'memory' | 'ai' | 'user' | 'lexicon';
  confidence?: number;
  verified?: boolean;
  requiresReview?: boolean;
  matchedFact?: string;
  reason?: string;
  resolutionSource?: 'verified_memory' | 'candidate_fact' | 'ai_draft' | 'user';
};

export type ApplyAiSuggestion = {
  fieldId: string;
  label: string;
  value: string;
  rationale?: string;
};

export type ApplyItemProgress = {
  step: string;
  currentFieldId?: string;
  percent: number;
  message: string;
};

export type ApplyResumeSelection = {
  path: string;
  label: string;
  recommended: boolean;
  score?: number;
  rationale?: string;
};

export type ApplyFormState = {
  fields: NormalizedField[];
  coverLetterRequired: boolean;
  detectedAt: string;
};
