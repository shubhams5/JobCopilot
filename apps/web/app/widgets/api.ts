"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const API_BASE_URL = "http://localhost:3001";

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
  recruiterId?: string;
  notes?: string;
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

export function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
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

export function useApplications(status?: ApplicationStatus) {
  return useQuery({
    queryKey: ["applications", status ?? "all"],
    queryFn: async () => {
      const searchParams = new URLSearchParams();

      if (status) {
        searchParams.set("status", status);
      }

      const suffix = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
      return request<Application[]>(`/applications${suffix}`);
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
