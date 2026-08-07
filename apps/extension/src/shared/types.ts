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
};

export type ApplyFieldAnswer = {
  fieldId: string;
  label: string;
  value: string;
  source: 'memory' | 'ai' | 'user' | 'lexicon';
  confidence?: number;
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
};

export type MapFieldsResult = {
  answers: ApplyFieldAnswer[];
  aiSuggestions: ApplyAiSuggestion[];
  coverLetterRequired: boolean;
  coverLetter?: string | null;
};

export type AssistSessionView = {
  id: string;
  status: string;
  progress: ProgressStep[];
  answers: ApplyFieldAnswer[];
  aiSuggestions: ApplyAiSuggestion[];
  coverLetter?: string | null;
  resumePath?: string | null;
  itemId?: string;
  readyToFill?: boolean;
};

export type ExtensionMessage =
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; settings: ExtensionSettings }
  | { type: 'API_REQUEST'; path: string; method?: string; body?: unknown }
  | { type: 'PING' };

export type ExtensionResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string };
