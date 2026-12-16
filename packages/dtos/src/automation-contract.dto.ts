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
  accept?: string;
  context?: string;
  frame?: 'main' | 'same-origin-iframe';
  currentValue?: string;
  isEmpty?: boolean;
};

export type AnswerResolutionSource =
  | 'verified_memory'
  | 'candidate_fact'
  | 'derived-from-fact'
  | 'ai_draft'
  | 'user';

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
  resolutionSource?: AnswerResolutionSource;
};

export type ApplyAiSuggestion = {
  fieldId: string;
  label: string;
  value: string;
  rationale?: string;
};

export type FieldFillStatus =
  | 'filled'
  | 'skipped'
  | 'failed'
  | 'requiresReview'
  | 'validationMismatch';

export type FileInputClassification =
  | 'resume'
  | 'cover_letter'
  | 'other_document'
  | 'unknown';

export type FormFieldFillResult = {
  id: string;
  label: string;
  type: NormalizedFieldType;
  attemptedValueSummary: string;
  status: FieldFillStatus;
  reason?: string;
  required?: boolean;
  fileClassification?: FileInputClassification;
};

export type FormFillSummary = {
  results: FormFieldFillResult[];
  filledCount: number;
  skippedCount: number;
  failedCount: number;
  requiresReviewCount: number;
  validationMismatchCount: number;
  missingRequiredFields: string[];
  progressPercent: number;
  success: boolean;
};

export type ApplySessionStatus =
  | 'Pending'
  | 'Running'
  | 'Paused'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';

export type ApplySessionItemStatus =
  | 'Queued'
  | 'Skipped'
  | 'Filling'
  | 'Submitted'
  | 'PausedForQuestions'
  | 'AwaitingConfirmation'
  | 'AwaitingReview'
  | 'Failed';

export type ApplyItemProgress = {
  step: string;
  currentFieldId?: string;
  percent: number;
  message: string;
};

export type ApplyResumeSelection = {
  resumeFileId?: string;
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
