"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import { getErrorMessage, useAiHealth, useApplications, useGenerateFollowUpEmail, useGenerateOutreachEmail, useSuggestResume, useSummarizeJob, type AiTone } from "./api";

const NO_APPLICATION = "__none__";

type EmailDraftType = "outreach" | "follow-up";

export default function AiAssistant() {
  const applicationsQuery = useApplications();
  const aiHealthQuery = useAiHealth();
  const generateOutreach = useGenerateOutreachEmail();
  const generateFollowUp = useGenerateFollowUpEmail();
  const summarizeJob = useSummarizeJob();
  const suggestResume = useSuggestResume();
  const { toast } = useFeedback();
  const applications = applicationsQuery.data ?? [];

  const [emailForm, setEmailForm] = useState({
    type: "outreach" as EmailDraftType,
    applicationId: NO_APPLICATION,
    company: "",
    role: "",
    tone: "formal" as AiTone,
  });
  const [jobDescription, setJobDescription] = useState("");
  const [resumeForm, setResumeForm] = useState({
    resume: "",
    job: "",
  });
  const [emailOutput, setEmailOutput] = useState("");
  const [summaryOutput, setSummaryOutput] = useState("");
  const [resumeOutput, setResumeOutput] = useState("");

  const selectedApplication = useMemo(() => applications.find((application) => application.id === emailForm.applicationId), [applications, emailForm.applicationId]);
  const aiHealth = aiHealthQuery.data;

  const effectiveCompany = emailForm.company || selectedApplication?.company || "";
  const effectiveRole = emailForm.role || selectedApplication?.role || "";
  const isGeneratingEmail = generateOutreach.isPending || generateFollowUp.isPending;

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: `${label} copied`,
        description: `The ${label.toLowerCase()} was copied to your clipboard.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: `Could not copy ${label.toLowerCase()}`,
        description: getErrorMessage(error, "Try selecting and copying it manually."),
        variant: "error",
      });
    }
  }

  async function handleGenerateEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!effectiveCompany || !effectiveRole) {
      toast({
        title: "Missing company or role",
        description: "Select an application or enter both company and role.",
        variant: "error",
      });
      return;
    }

    try {
      const response =
        emailForm.type === "outreach"
          ? await generateOutreach.mutateAsync({
              company: effectiveCompany,
              role: effectiveRole,
              tone: emailForm.tone,
            })
          : await generateFollowUp.mutateAsync({
              company: effectiveCompany,
              role: effectiveRole,
              tone: emailForm.tone,
            });

      setEmailOutput(response.email);
      toast({
        title: emailForm.type === "outreach" ? "Outreach drafted" : "Follow-up drafted",
        description: `${emailForm.tone === "casual" ? "Casual" : "Formal"} tone applied for ${effectiveCompany}.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not generate draft",
        description: getErrorMessage(error, "Check AI settings and try again."),
        variant: "error",
      });
    }
  }

  async function handleSummarizeJob(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const response = await summarizeJob.mutateAsync({ description: jobDescription });
      setSummaryOutput(response.summary);
      toast({
        title: "Job summarized",
        description: "The AI summary is ready.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not summarize job",
        description: getErrorMessage(error, "Check AI settings and try again."),
        variant: "error",
      });
    }
  }

  async function handleSuggestResume(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const response = await suggestResume.mutateAsync(resumeForm);
      setResumeOutput(response.suggestions);
      toast({
        title: "Resume suggestions ready",
        description: "The AI generated resume improvements.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not review resume",
        description: getErrorMessage(error, "Check AI settings and try again."),
        variant: "error",
      });
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <form className="grid gap-3 rounded-xl border border-border bg-background/50 p-4 xl:col-span-2" onSubmit={handleGenerateEmail}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium">AI Email Drafting</div>
            <div className="text-sm text-muted-foreground">Tone is applied to outreach and follow-up drafts.</div>
          </div>
          <div className="text-right text-xs">
            <div className={aiHealth?.available ? "font-medium text-emerald-600 dark:text-emerald-400" : "font-medium text-amber-600 dark:text-amber-400"}>{aiHealthQuery.isLoading ? "Checking AI provider..." : aiHealth?.available ? `Active: ${aiHealth.activeProvider}` : "AI unavailable"}</div>
            {aiHealth?.model ? <div className="text-muted-foreground">Model: {aiHealth.model}</div> : null}
          </div>
        </div>
        {aiHealth ? (
          <div className={aiHealth.available ? "rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-100" : "rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100"}>
            <div className="font-medium">
              Configured: {aiHealth.configuredProvider}
              {aiHealth.activeProvider ? ` | Active: ${aiHealth.activeProvider}` : ""}
            </div>
            <div className="mt-1 text-current/80">{aiHealth.message}</div>
          </div>
        ) : null}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="ai-draft-type">Draft Type</Label>
            <Select value={emailForm.type} onValueChange={(value) => setEmailForm((current) => ({ ...current, type: value as EmailDraftType }))}>
              <SelectTrigger id="ai-draft-type">
                <SelectValue placeholder="Select draft type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="outreach">Outreach</SelectItem>
                <SelectItem value="follow-up">Follow-up</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ai-draft-tone">Tone</Label>
            <Select value={emailForm.tone} onValueChange={(value) => setEmailForm((current) => ({ ...current, tone: value as AiTone }))}>
              <SelectTrigger id="ai-draft-tone">
                <SelectValue placeholder="Select tone" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="formal">Formal</SelectItem>
                <SelectItem value="casual">Casual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ai-draft-application">Application Context</Label>
            <Select value={emailForm.applicationId} onValueChange={(value) => setEmailForm((current) => ({ ...current, applicationId: value }))}>
              <SelectTrigger id="ai-draft-application">
                <SelectValue placeholder="Select application" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_APPLICATION}>No linked application</SelectItem>
                {applications.map((application) => (
                  <SelectItem key={application.id} value={application.id}>
                    {application.company} - {application.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="ai-draft-company">Company</Label>
            <Input id="ai-draft-company" placeholder={selectedApplication?.company ?? "Acme Corp"} value={emailForm.company} onChange={(event) => setEmailForm((current) => ({ ...current, company: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ai-draft-role">Role</Label>
            <Input id="ai-draft-role" placeholder={selectedApplication?.role ?? "Backend Engineer"} value={emailForm.role} onChange={(event) => setEmailForm((current) => ({ ...current, role: event.target.value }))} />
          </div>
        </div>
        {emailOutput ? (
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
            <div className="font-medium">Generated Draft</div>
            <div className="mt-1 whitespace-pre-wrap text-muted-foreground">{emailOutput}</div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={isGeneratingEmail}>
            {isGeneratingEmail ? "Generating..." : "Generate Draft"}
          </Button>
          {emailOutput ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void handleCopy(emailOutput, "Draft");
              }}
            >
              Copy Draft
            </Button>
          ) : null}
        </div>
      </form>

      <form className="grid h-full gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSummarizeJob}>
        <div>
          <div className="font-medium">Job Summary</div>
          <div className="text-sm text-muted-foreground">Paste a job description to get a compact summary and key skills.</div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ai-job-description">Job Description</Label>
          <Textarea id="ai-job-description" className="min-h-28" placeholder="Paste the job description here" value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} required />
        </div>
        {summaryOutput ? (
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
            <div className="font-medium">Summary</div>
            <div className="mt-1 whitespace-pre-wrap text-muted-foreground">{summaryOutput}</div>
          </div>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={summarizeJob.isPending}>
            {summarizeJob.isPending ? "Summarizing..." : "Summarize Job"}
          </Button>
          {summaryOutput ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void handleCopy(summaryOutput, "Summary");
              }}
            >
              Copy Summary
            </Button>
          ) : null}
        </div>
      </form>

      <form className="grid h-full gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSuggestResume}>
        <div>
          <div className="font-medium">Resume Fit Review</div>
          <div className="text-sm text-muted-foreground">Compare resume context against a target role. If Candidate Memory has resume text, this field can stay empty.</div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ai-resume-text">Resume</Label>
          <Textarea id="ai-resume-text" className="min-h-28" placeholder="Optional: paste resume text here" value={resumeForm.resume} onChange={(event) => setResumeForm((current) => ({ ...current, resume: event.target.value }))} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ai-resume-job">Target Job Description</Label>
          <Textarea id="ai-resume-job" className="min-h-28" placeholder="Paste the target job description here" value={resumeForm.job} onChange={(event) => setResumeForm((current) => ({ ...current, job: event.target.value }))} required />
        </div>
        {resumeOutput ? (
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
            <div className="font-medium">Suggestions</div>
            <div className="mt-1 whitespace-pre-wrap text-muted-foreground">{resumeOutput}</div>
          </div>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={suggestResume.isPending}>
            {suggestResume.isPending ? "Reviewing..." : "Review Resume"}
          </Button>
          {resumeOutput ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void handleCopy(resumeOutput, "Suggestions");
              }}
            >
              Copy Suggestions
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
