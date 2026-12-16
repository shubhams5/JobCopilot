"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3001";
const API_SECRET = process.env.NEXT_PUBLIC_API_SECRET || "";
const API_SECRET_HEADER = "x-jobcopilot-secret";

export const APPLICATION_STATUSES = ["Applied", "HR", "Interview", "Offer", "Rejected"] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type Recruiter = {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  notes?: string;
};

export type Application = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  jobLink?: string;
  salaryMin?: number;
  salaryMax?: number;
  recruiter?: Recruiter | null;
  dueDate?: string | null;
  notes?: string;
};

export type CreateRecruiterInput = {
  name: string;
  email: string;
  company?: string;
  phone?: string;
  notes?: string;
};

export type CreateApplicationInput = {
  company: string;
  role: string;
  status: ApplicationStatus;
  jobLink?: string;
  salaryMin?: number;
  salaryMax?: number;
  recruiterId?: string;
  dueDate?: string | null;
  notes?: string;
  autoFollowup?: {
    templateId?: string;
    scheduledAt?: string;
    delayDays?: number;
    recipientEmail?: string;
    notes?: string;
  };
};

export type UpdateApplicationInput = Partial<CreateApplicationInput>;

export type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  description?: string;
};

export type CreateEmailTemplateInput = {
  name: string;
  subject: string;
  body: string;
  description?: string;
};

export type EmailPlaceholderInput = {
  company?: string;
  role?: string;
  name?: string;
};

export type EmailAttachmentInput = {
  filename: string;
  content: string;
  contentType?: string;
};

export type SendEmailTemplateInput = {
  to: string;
  applicationId?: string;
  subject?: string;
  body?: string;
  placeholders?: EmailPlaceholderInput;
  attachments?: EmailAttachmentInput[];
};

export type SentEmail = {
  id: string;
  recipientEmail: string;
  subject: string;
  body: string;
  messageId: string;
  status: string;
  sentAt: string;
  templateId?: string | null;
  templateName?: string | null;
  applicationId?: string | null;
  company?: string | null;
  role?: string | null;
  recruiterName?: string | null;
  followupId?: string | null;
  attachments: Array<{
    filename: string;
    contentType?: string;
    size: number;
  }>;
};

export type AiTone = "formal" | "casual";

export type GenerateAiEmailInput = {
  company: string;
  role: string;
  tone?: AiTone;
};

export type SummarizeJobInput = {
  description: string;
};

export type SuggestResumeInput = {
  resume: string;
  job: string;
};

export type AiHealth = {
  configuredProvider: "auto" | "ollama" | "openai";
  activeProvider: "ollama" | "openai" | null;
  available: boolean;
  model: string | null;
  message: string;
};

export type Followup = {
  id: string;
  applicationId: string;
  company: string;
  role: string;
  date: string;
  scheduledAt: string;
  status: string;
  recipientEmail?: string;
  templateId?: string | null;
  templateName?: string | null;
  notes?: string;
};

export type CreateFollowupInput = {
  applicationId: string;
  templateId?: string;
  scheduledAt: string;
  recipientEmail?: string;
  notes?: string;
};

export const RECRUITER_RESPONSE_TYPES = ["Email", "Phone", "LinkedIn", "In person", "Other"] as const;
export const RECRUITER_RESPONSE_OUTCOMES = ["Positive", "Interview scheduled", "Rejection", "Offer", "Negotiation", "Request for info", "Other"] as const;

export type RecruiterResponseType = (typeof RECRUITER_RESPONSE_TYPES)[number];
export type RecruiterResponseOutcome = (typeof RECRUITER_RESPONSE_OUTCOMES)[number];

export type RecruiterResponse = {
  id: string;
  applicationId: string;
  company: string;
  role: string;
  recruiterId?: string | null;
  recruiterName?: string | null;
  sentEmailId?: string | null;
  sentEmailSubject?: string | null;
  responseType: RecruiterResponseType;
  receivedAt: string;
  notes?: string | null;
  outcome: RecruiterResponseOutcome;
  createdAt: string;
  updatedAt: string;
};

export type CreateRecruiterResponseInput = {
  applicationId: string;
  recruiterId?: string;
  sentEmailId?: string;
  responseType: RecruiterResponseType;
  receivedAt: string;
  notes?: string;
  outcome: RecruiterResponseOutcome;
};

export type RecruiterResponseFilters = {
  applicationId?: string;
  outcome?: RecruiterResponseOutcome;
  limit?: number;
};

export const NEXT_ACTION_TYPES = ["Follow up", "Wait", "Prepare for interview", "Send thank-you email", "Archive rejection", "Negotiate offer"] as const;

export type NextActionType = (typeof NEXT_ACTION_TYPES)[number];

export type NextActionSignal = {
  source: string;
  detail: string;
};

export type NextActionSuggestion = {
  applicationId: string;
  company: string;
  role: string;
  action: NextActionType;
  explanation: string;
  priority: number;
  signals: NextActionSignal[];
};

export const APPLY_SESSION_SOURCES = ["linkedin", "naukri", "greenhouse", "lever", "workday", "ashby", "custom"] as const;
export const APPLY_RELEVANCE_MODES = ["fit_score", "search_only"] as const;
export const NAUKRI_APPLY_MODES = ["search", "recommended"] as const;
export const APPLY_SESSION_MODES = ["discovery", "direct"] as const;

export type ApplySessionSource = (typeof APPLY_SESSION_SOURCES)[number];
export type ApplyRelevanceMode = (typeof APPLY_RELEVANCE_MODES)[number];
export type NaukriApplyMode = (typeof NAUKRI_APPLY_MODES)[number];
export type ApplySessionMode = (typeof APPLY_SESSION_MODES)[number];
export type ApplySessionStatus = "Pending" | "Running" | "Paused" | "Completed" | "Failed" | "Cancelled";
export type ApplySessionItemStatus = "Queued" | "Skipped" | "Filling" | "Submitted" | "PausedForQuestions" | "AwaitingConfirmation" | "AwaitingReview" | "Failed";

export type ApplyFieldAnswer = {
  fieldId: string;
  label: string;
  value: string;
  source: "memory" | "ai" | "user" | "lexicon";
};

export type ApplySessionItem = {
  id: string;
  title: string;
  company: string;
  externalUrl: string;
  status: ApplySessionItemStatus;
  fitScore?: number | null;
  fields: Array<{
    field: string;
    selector: string;
    status: "filled" | "skipped" | "missing";
    reason?: string;
  }>;
  questions: Array<{
    prompt: string;
    answer?: string;
    status: "answered" | "unanswered";
  }>;
  formState?: {
    fields: Array<{
      id: string;
      label: string;
      type: string;
      required: boolean;
      selector: string;
    }>;
    coverLetterRequired: boolean;
    detectedAt: string;
  } | null;
  answers?: ApplyFieldAnswer[];
  aiSuggestions?: Array<{
    fieldId: string;
    label: string;
    value: string;
    rationale?: string;
  }>;
  progress?: {
    step: string;
    currentFieldId?: string;
    percent: number;
    message: string;
  } | null;
  browserLog?: Array<{ level: string; message: string; timestamp: string }>;
  resume?: {
    path: string;
    label: string;
    recommended: boolean;
    score?: number;
    rationale?: string;
  } | null;
  coverLetter?: string | null;
  screenshotPath?: string | null;
  notes?: string | null;
  jobLeadId?: string | null;
  applicationId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplySession = {
  id: string;
  source: ApplySessionSource;
  status: ApplySessionStatus;
  criteria: {
    mode?: ApplySessionMode;
    jobUrl?: string;
    jobTitle?: string;
    companyName?: string;
    jobDescription?: string;
    query?: string;
    queries?: string[];
    location?: string;
    limit: number;
    relevanceMode: ApplyRelevanceMode;
    minFitScore: number;
    naukriMode?: NaukriApplyMode;
    executionMode?: "playwright" | "extension";
    requireCoverLetter?: boolean;
    fitCriteria?: FitScoreCriteriaInput;
  };
  profile: {
    fullName: string;
    email: string;
    phone?: string;
    location?: string;
    linkedInUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    resumePath?: string;
    coverLetter?: string;
  };
  answerBank: Record<string, string>;
  resume?: {
    path: string;
    label: string;
    recommended: boolean;
    score?: number;
    rationale?: string;
  } | null;
  coverLetter?: string | null;
  autoFollowup?: {
    templateId?: string;
    delayDays?: number;
    recipientEmail?: string;
    notes?: string;
  } | null;
  stats: {
    discovered: number;
    skipped: number;
    applied: number;
    paused: number;
    failed: number;
  };
  logs: Array<{
    level: "info" | "warning" | "error";
    message: string;
    timestamp: string;
  }>;
  errorMessage?: string | null;
  items: ApplySessionItem[];
  createdAt: string;
  updatedAt: string;
};

export type CreateApplySessionInput = {
  source: ApplySessionSource;
  mode?: ApplySessionMode;
  jobUrl?: string;
  jobTitle?: string;
  companyName?: string;
  jobDescription?: string;
  query?: string;
  queries?: string[];
  location?: string;
  limit?: number;
  relevanceMode?: ApplyRelevanceMode;
  minFitScore?: number;
  naukriMode?: NaukriApplyMode;
  fitCriteria?: FitScoreCriteriaInput;
  resumePath?: string;
  requireCoverLetter?: boolean;
  coverLetter?: string;
  profile?: {
    fullName?: string;
    email?: string;
    phone?: string;
    location?: string;
    linkedInUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    resumePath?: string;
    coverLetter?: string;
  };
  answerBank?: Record<string, string>;
  autoFollowup?: {
    templateId?: string;
    delayDays?: number;
    recipientEmail?: string;
    notes?: string;
  };
};

export type ResumeApplySessionInput = {
  pausedItemResolution?: "submitted" | "skip";
  answerBank?: Record<string, string>;
};

export type ReviewApplySessionInput = {
  answers?: ApplyFieldAnswer[];
  coverLetter?: string;
  resumePath?: string;
};

export type CandidateMemoryRecord = Record<string, unknown>;

export type CandidateMemory = {
  id: string;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  location?: string | null;
  dateOfBirth?: string | null;
  currentCompany?: string | null;
  currentDesignation?: string | null;
  totalExperienceMonths?: number | null;
  noticePeriodDays?: number | null;
  currentCTC?: number | null;
  expectedCTC?: number | null;
  preferredLocations: string[];
  preferredRoles: string[];
  professionalSummary?: string | null;
  backendSkills: string[];
  frontendSkills: string[];
  databaseSkills: string[];
  cloudSkills: string[];
  devopsSkills: string[];
  aiSkills: string[];
  softSkills: string[];
  workHistory: CandidateMemoryRecord[];
  education: CandidateMemoryRecord[];
  achievements: CandidateMemoryRecord[];
  resumeFileId?: string | null;
  resumeText?: string | null;
  resumeVersion?: string | null;
  screeningAnswers: Record<string, string>;
  screeningAnswerMeta?: Record<
    string,
    {
      source: "user" | "seed" | "import" | "ai" | "naukri-manual";
      verified: boolean;
      updatedAt?: string;
      context?: {
        jobTitle?: string;
        company?: string;
        jobUrl?: string;
        capturedAt?: string;
      };
      alternatives?: Array<{
        answer: string;
        source: string;
        capturedAt: string;
        context?: {
          jobTitle?: string;
          company?: string;
          jobUrl?: string;
          capturedAt?: string;
        };
      }>;
    }
  >;
  factProvenance?: {
    seeded?: boolean;
    profileVerified?: boolean;
    compensationVerified?: boolean;
    noticeVerified?: boolean;
    experienceVerified?: boolean;
    relocationVerified?: boolean;
    resumeSource?: "user" | "import" | "bundled-default" | null;
    resumeVerified?: boolean;
  };
  importStatus?: "completed" | "incomplete";
  importWarning?: string | null;
  allowRemote: boolean;
  allowHybrid: boolean;
  allowRelocation: boolean;
  autoGenerateCoverLetter: boolean;
  autoGenerateRecruiterMessage: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type UpdateCandidateMemoryInput = Partial<Omit<CandidateMemory, "id" | "createdAt" | "updatedAt" | "screeningAnswerMeta" | "factProvenance" | "importStatus" | "importWarning">>;

export type ImportResumeInput = {
  file?: File;
  resumeText?: string;
  resumeVersion?: string;
};

export type SaveScreeningAnswerInput = {
  question: string;
  answer: string;
  overwrite?: boolean;
};

export type VerifyCandidateFactsInput = {
  sections?: Array<"profile" | "compensation" | "notice" | "experience" | "relocation" | "resume">;
  screeningKeys?: string[];
};

export const JOB_LEAD_SOURCES = ["linkedin", "indeed", "naukri", "greenhouse", "lever", "manual"] as const;
export const JOB_LEAD_STATUSES = ["Discovered", "Qualified", "Rejected", "Applied", "Ignored"] as const;

export type JobLeadSource = (typeof JOB_LEAD_SOURCES)[number];
export type JobLeadStatus = (typeof JOB_LEAD_STATUSES)[number];
export type FitScoreRecommendation = "Strong fit" | "Potential fit" | "Weak fit" | "Not recommended";

export type FitScoreBreakdownItem = {
  category: string;
  score: number;
  maxScore: number;
  matched: string[];
  missing: string[];
  note: string;
};

export type FitScore = {
  id: string;
  score: number;
  recommendation: FitScoreRecommendation;
  breakdown: FitScoreBreakdownItem[];
  criteria: {
    targetRoles: string[];
    requiredSkills: string[];
    preferredSkills: string[];
    excludedKeywords: string[];
    locations: string[];
    minimumSalary?: number;
  };
  createdAt: string;
};

export type JobLead = {
  id: string;
  source: JobLeadSource;
  externalId?: string;
  title: string;
  company: string;
  location?: string;
  description?: string;
  url: string;
  remote?: boolean;
  salaryMin?: number;
  salaryMax?: number;
  status: JobLeadStatus;
  metadata?: Record<string, string | number | boolean | null> | null;
  application?: Application | null;
  fitScores?: FitScore[];
  latestFitScore?: FitScore;
  createdAt: string;
  updatedAt: string;
};

export type CreateJobLeadInput = {
  source: JobLeadSource;
  externalId?: string;
  title: string;
  company: string;
  location?: string;
  description?: string;
  url: string;
  remote?: boolean;
  salaryMin?: number;
  salaryMax?: number;
};

export type JobLeadFilters = {
  source?: JobLeadSource;
  status?: JobLeadStatus;
  query?: string;
  sort?: "recent" | "score";
  limit?: number;
};

export type FitScoreCriteriaInput = {
  targetRoles?: string[];
  requiredSkills?: string[];
  preferredSkills?: string[];
  excludedKeywords?: string[];
  locations?: string[];
  minimumSalary?: number;
};

export type RankJobLeadsInput = FitScoreCriteriaInput & {
  useLlm?: boolean;
  topN?: number;
  limit?: number;
};

export type RankJobLeadsResult = {
  rankedCount: number;
  filteredOut: number;
  llmUsed: boolean;
  ranked: JobLead[];
};

export type DiscoverySourcesStatus = {
  imapConfigured: boolean;
  greenhouseBoards: string[];
  leverCompanies: string[];
  pollingEnabled: boolean;
  isPolling: boolean;
  lastRunAt: string | null;
};

export type FetchJobLeadsInput = {
  query?: string;
  location?: string;
  includeEmailAlerts?: boolean;
  greenhouseBoards?: string[];
  leverCompanies?: string[];
  limit?: number;
};

export type FetchJobLeadsResult = {
  triggeredAt: string;
  discovered: number;
  saved: number;
  emailAlerts: {
    configured: boolean;
    scanned: number;
    skippedAlreadyProcessed: number;
    processed: number;
    discovered: number;
    saved: number;
    errors: string[];
  };
  atsBoards: Array<{
    source: "greenhouse" | "lever";
    board: string;
    discovered: number;
    saved: number;
    errors: string[];
  }>;
  errors: string[];
};

export function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(API_SECRET ? { [API_SECRET_HEADER]: API_SECRET } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    let message = `Request failed: ${response.status}`;

    try {
      if (contentType.includes("application/json")) {
        const data = (await response.json()) as { message?: string | string[] };
        if (Array.isArray(data.message)) {
          message = data.message.join(", ");
        } else if (typeof data.message === "string") {
          message = data.message;
        }
      } else {
        const text = await response.text();
        if (text.trim().length > 0) {
          message = text;
        }
      }
    } catch {
      // Keep the status-based fallback if parsing fails.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export function useApplications(options?: { status?: ApplicationStatus; dueToday?: boolean }) {
  return useQuery({
    queryKey: ["applications", options?.status ?? "all", options?.dueToday ? "dueToday" : "allDates"],
    queryFn: async () => {
      const searchParams = new URLSearchParams();

      if (options?.status) {
        searchParams.set("status", options.status);
      }

      if (options?.dueToday) {
        searchParams.set("dueToday", "true");
      }

      const suffix = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
      return request<Application[]>(`/applications${suffix}`);
    },
  });
}

export function useJobLeads(filters: JobLeadFilters = {}) {
  return useQuery({
    queryKey: ["jobLeads", filters],
    queryFn: async () => {
      const searchParams = new URLSearchParams();

      if (filters.source) {
        searchParams.set("source", filters.source);
      }

      if (filters.status) {
        searchParams.set("status", filters.status);
      }

      if (filters.query?.trim()) {
        searchParams.set("query", filters.query.trim());
      }

      if (filters.sort) {
        searchParams.set("sort", filters.sort);
      }

      if (filters.limit) {
        searchParams.set("limit", String(filters.limit));
      }

      const suffix = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
      return request<JobLead[]>(`/job-leads${suffix}`);
    },
  });
}

export function useDiscoverySourcesStatus() {
  return useQuery({
    queryKey: ["discoverySourcesStatus"],
    queryFn: async () => request<DiscoverySourcesStatus>("/job-leads/sources/status"),
  });
}

export function useFetchJobLeadsNow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: FetchJobLeadsInput = {}) =>
      request<FetchJobLeadsResult>("/job-leads/fetch-now", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
      void queryClient.invalidateQueries({ queryKey: ["discoverySourcesStatus"] });
    },
  });
}

export function useRankJobLeads() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: RankJobLeadsInput) =>
      request<RankJobLeadsResult>("/job-leads/rank", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useCreateJobLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateJobLeadInput) =>
      request<JobLead>("/job-leads", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useDeleteJobLeads() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ids: string[]) =>
      request<{ deleted: number }>("/job-leads/bulk", {
        method: "DELETE",
        body: JSON.stringify({ ids }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useScoreJobLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: FitScoreCriteriaInput }) =>
      request<JobLead>(`/job-leads/${id}/score`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useUpdateJobLeadStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: JobLeadStatus }) =>
      request<JobLead>(`/job-leads/${id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useRecruiters() {
  return useQuery({
    queryKey: ["recruiters"],
    queryFn: async () => request<Recruiter[]>("/recruiters"),
  });
}

export function useFollowups() {
  return useQuery({
    queryKey: ["followups"],
    queryFn: async () => request<Followup[]>("/followups"),
  });
}

export function useCreateFollowup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateFollowupInput) =>
      request<Followup>("/followups", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["followups"] });
    },
  });
}

export function useCompleteFollowup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<Followup>(`/followups/${id}/complete`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["followups"] });
    },
  });
}

export function useCancelFollowup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<Followup>(`/followups/${id}/cancel`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["followups"] });
    },
  });
}

export function useSendFollowupNow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<Followup & { sent: true; messageId: string }>(`/followups/${id}/send-now`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["followups"] });
    },
  });
}

export function useRecruiterResponses(filters: RecruiterResponseFilters = {}) {
  const params = new URLSearchParams();
  if (filters.applicationId) {
    params.set("applicationId", filters.applicationId);
  }
  if (filters.outcome) {
    params.set("outcome", filters.outcome);
  }
  if (filters.limit) {
    params.set("limit", String(filters.limit));
  }

  const query = params.toString();

  return useQuery({
    queryKey: ["recruiterResponses", filters],
    queryFn: async () => request<RecruiterResponse[]>(`/recruiter-responses${query ? `?${query}` : ""}`),
  });
}

export function useCreateRecruiterResponse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateRecruiterResponseInput) =>
      request<RecruiterResponse>("/recruiter-responses", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recruiterResponses"] });
      void queryClient.invalidateQueries({ queryKey: ["nextActions"] });
    },
  });
}

export function useNextActions() {
  return useQuery({
    queryKey: ["nextActions"],
    queryFn: async () => request<NextActionSuggestion[]>("/next-actions"),
  });
}

export function useApplySessions() {
  return useQuery({
    queryKey: ["applySessions"],
    queryFn: async () => request<ApplySession[]>("/apply-sessions"),
    refetchInterval: (query) => {
      const sessions = query.state.data ?? [];
      return sessions.some((session) => session.status === "Pending" || session.status === "Running" || session.status === "Paused") ? 3000 : false;
    },
  });
}

export function useCreateApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateApplySessionInput) =>
      request<ApplySession>("/apply-sessions", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      void queryClient.invalidateQueries({ queryKey: ["nextActions"] });
    },
  });
}

export function useResumeApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload?: ResumeApplySessionInput }) =>
      request<ApplySession>(`/apply-sessions/${id}/resume`, {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useCancelApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<ApplySession>(`/apply-sessions/${id}/cancel`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
    },
  });
}

export function useReviewApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: ReviewApplySessionInput }) =>
      request<ApplySession>(`/apply-sessions/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
    },
  });
}

export function useSubmitApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<ApplySession>(`/apply-sessions/${id}/submit`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
    },
  });
}

export function useConfirmApplySessionItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, itemId, outcome }: { id: string; itemId: string; outcome: "applied" | "not_applied" }) =>
      request<ApplySession>(`/apply-sessions/${id}/items/${itemId}/confirm`, {
        method: "POST",
        body: JSON.stringify({ outcome }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      void queryClient.invalidateQueries({ queryKey: ["jobLeads"] });
      void queryClient.invalidateQueries({ queryKey: ["nextActions"] });
    },
  });
}

export function subscribeApplySessionEvents(
  id: string,
  onMessage: (data: string) => void,
): () => void {
  const controller = new AbortController();
  const url = `${API_BASE_URL}/apply-sessions/${id}/events`;

  void (async () => {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          ...(API_SECRET ? { [API_SECRET_HEADER]: API_SECRET } : {}),
        },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const dataLines = frame
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length > 0) {
            onMessage(dataLines.join("\n"));
          }
        }
      }
    } catch {
      // Stream aborted on unmount or closed by server.
    }
  })();

  return () => {
    controller.abort();
  };
}

export function useDeleteApplySession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<{ deleted: boolean; id: string }>(`/apply-sessions/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
    },
  });
}

export function useRemoveApplySessionItems() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, itemIds }: { id: string; itemIds: string[] }) =>
      request<{ deleted: number; sessionId: string }>(`/apply-sessions/${id}/items`, {
        method: "DELETE",
        body: JSON.stringify({ itemIds }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
    },
  });
}

export function useRemoveAllApplySessionItems() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<{ deleted: number; sessionId: string }>(`/apply-sessions/${id}/items/all`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applySessions"] });
    },
  });
}

export function useCandidateMemory() {
  return useQuery({
    queryKey: ["candidateMemory"],
    queryFn: async () => request<CandidateMemory>("/candidate-memory"),
  });
}

export function useUpdateCandidateMemory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateCandidateMemoryInput) =>
      request<CandidateMemory>("/candidate-memory", {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function usePatchCandidateMemory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateCandidateMemoryInput) =>
      request<CandidateMemory>("/candidate-memory", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function useImportCandidateMemoryResume() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: ImportResumeInput = {}) => {
      if (payload.file) {
        const formData = new FormData();
        formData.append("file", payload.file);
        if (payload.resumeVersion) {
          formData.append("resumeVersion", payload.resumeVersion);
        }
        return request<CandidateMemory>("/candidate-memory/import-resume", {
          method: "POST",
          body: formData,
        });
      }
      return request<CandidateMemory>("/candidate-memory/import-resume", {
        method: "POST",
        body: JSON.stringify({
          resumeText: payload.resumeText,
          resumeVersion: payload.resumeVersion,
        }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function useSaveCandidateMemoryScreeningAnswer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: SaveScreeningAnswerInput) =>
      request<{
        question: string;
        answer: string;
        conflict?: boolean;
        existingAnswer?: string;
        screeningAnswers: Record<string, string>;
        screeningAnswerMeta?: CandidateMemory["screeningAnswerMeta"];
      }>("/candidate-memory/screening-answer", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export type ImportScreeningAnswersResult = {
  added: number;
  updated: number;
  skipped: Array<{ question: string; reason: string }>;
};

export function useImportCandidateMemoryScreeningAnswers() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      screeningAnswers: Array<{ question: string; answer: string }>;
    }) =>
      request<ImportScreeningAnswersResult>(
        "/candidate-memory/screening-answers/import",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function useDeleteCandidateMemoryScreeningAnswer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (question: string) =>
      request<CandidateMemory>("/candidate-memory/screening-answer", {
        method: "DELETE",
        body: JSON.stringify({ question }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function useVerifyCandidateFacts() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: VerifyCandidateFactsInput) =>
      request<CandidateMemory>("/candidate-memory/verify", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidateMemory"] });
    },
  });
}

export function useEmailTemplates() {
  return useQuery({
    queryKey: ["emailTemplates"],
    queryFn: async () => request<EmailTemplate[]>("/email-templates"),
  });
}

export function useSentEmails() {
  return useQuery({
    queryKey: ["sentEmails"],
    queryFn: async () => request<SentEmail[]>("/sent-emails"),
  });
}

export function useCreateEmailTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateEmailTemplateInput) =>
      request<EmailTemplate>("/email-templates", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["emailTemplates"] });
    },
  });
}

export function useUpdateEmailTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: CreateEmailTemplateInput }) =>
      request<EmailTemplate>(`/email-templates/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["emailTemplates"] });
    },
  });
}

export function useDeleteEmailTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<{ deleted: true; id: string }>(`/email-templates/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["emailTemplates"] });
      void queryClient.invalidateQueries({ queryKey: ["followups"] });
    },
  });
}

export function useSendEmailTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: SendEmailTemplateInput }) =>
      request<{ sent: true; sentEmailId: string; to: string; subject: string; body: string; messageId: string }>(`/email-templates/${id}/send`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sentEmails"] });
    },
  });
}

export function useGenerateOutreachEmail() {
  return useMutation({
    mutationFn: async (payload: GenerateAiEmailInput) =>
      request<{ email: string }>("/ai/outreach", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useAiHealth() {
  return useQuery({
    queryKey: ["aiHealth"],
    queryFn: async () => request<AiHealth>("/ai/health"),
    staleTime: 15000,
  });
}

export function useGenerateFollowUpEmail() {
  return useMutation({
    mutationFn: async (payload: GenerateAiEmailInput) =>
      request<{ email: string }>("/ai/follow-up", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useSummarizeJob() {
  return useMutation({
    mutationFn: async (payload: SummarizeJobInput) =>
      request<{ summary: string }>("/ai/summarize-job", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useSuggestResume() {
  return useMutation({
    mutationFn: async (payload: SuggestResumeInput) =>
      request<{ suggestions: string }>("/ai/resume", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useCreateRecruiter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateRecruiterInput) =>
      request<Recruiter>("/recruiters", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recruiters"] });
    },
  });
}

export function useCreateApplication() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateApplicationInput) =>
      request<Application>("/applications", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useUpdateApplication() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: UpdateApplicationInput }) =>
      request<Application>(`/applications/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useDeleteApplication() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      request<{ deleted: true; id: string }>(`/applications/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}
