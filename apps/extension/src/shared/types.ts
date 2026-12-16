export type JobSite =
  | 'linkedin'
  | 'naukri'
  | 'indeed'
  | 'greenhouse'
  | 'lever'
  | 'workday'
  | 'ashby'
  | 'company-careers'
  | 'unknown';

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
};

export type FieldFillStatus =
  | 'filled'
  | 'skipped'
  | 'failed'
  | 'requiresReview'
  | 'validationMismatch';

export type FormFieldFillResult = {
  id: string;
  label: string;
  type: NormalizedFieldType;
  attemptedValueSummary: string;
  status: FieldFillStatus;
  reason?: string;
  required?: boolean;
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
  resolutionSource?: 'verified_memory' | 'candidate_fact' | 'derived-from-fact' | 'ai_draft' | 'user';
};

export type ApplyAiSuggestion = {
  fieldId: string;
  label: string;
  value: string;
  rationale?: string;
  confidence?: number;
};

export type JobPageMeta = {
  site: JobSite;
  title: string;
  company: string;
  location?: string;
  description: string;
  url: string;
  sourceLabel: 'LinkedIn' | 'Naukri' | 'Company Portal';
};

export type ProgressStep = {
  id: string;
  label: string;
  status: 'pending' | 'done' | 'waiting' | 'error';
};

export type ExtensionSettings = {
  apiBaseUrl: string;
  extensionToken: string;
  apiSecret?: string;
  autoFillVerifiedNaukri?: boolean;
  saveTypedNaukriAnswers?: boolean;
};

export type WidgetLaunchMode = 'auto' | 'manual';
export type WidgetDock = 'none' | 'left' | 'right' | 'bottom-left' | 'bottom-right';

export type WidgetPrefs = {
  launchMode: WidgetLaunchMode;
  domainEnabled: Record<string, boolean>;
  position: { x: number; y: number } | null;
  minimized: boolean;
  dock: WidgetDock;
};

export type MapFieldsResult = {
  answers: ApplyFieldAnswer[];
  aiSuggestions: ApplyAiSuggestion[];
  coverLetterRequired: boolean;
  coverLetter?: string | null;
  resumePath?: string | null;
  resumeVersion?: string | null;
  resumeVerified?: boolean;
};

export type AssistSessionView = {
  id: string;
  status: string;
  progress: ProgressStep[];
  answers: ApplyFieldAnswer[];
  aiSuggestions: ApplyAiSuggestion[];
  coverLetter?: string | null;
  resumePath?: string | null;
  resumeVersion?: string | null;
  itemId?: string;
  readyToFill?: boolean;
};

export type ExtensionMessage =
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; settings: ExtensionSettings }
  | { type: 'GET_WIDGET_PREFS' }
  | { type: 'SAVE_WIDGET_PREFS'; prefs: Partial<WidgetPrefs> }
  | { type: 'ACTIVATE_WIDGET'; tabId?: number }
  | { type: 'SHOW_WIDGET' }
  | { type: 'HIDE_WIDGET' }
  | { type: 'JC_COMMAND'; command: 'assist-apply' | 'confirm-fill' }
  | { type: 'API_REQUEST'; path: string; method?: string; body?: unknown }
  | { type: 'PING' };

export type ExtensionResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string };
