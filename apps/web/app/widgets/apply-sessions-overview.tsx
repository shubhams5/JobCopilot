"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import {
  APPLY_RELEVANCE_MODES,
  APPLY_SESSION_MODES,
  APPLY_SESSION_SOURCES,
  getApplySessionEventsUrl,
  getErrorMessage,
  NAUKRI_APPLY_MODES,
  type ApplyFieldAnswer,
  type ApplyRelevanceMode,
  type ApplySessionMode,
  type ApplySessionSource,
  type NaukriApplyMode,
  useApplySessions,
  useCancelApplySession,
  useCandidateMemory,
  useConfirmApplySessionItem,
  useCreateApplySession,
  useDeleteApplySession,
  useRemoveAllApplySessionItems,
  useRemoveApplySessionItems,
  usePatchCandidateMemory,
  useResumeApplySession,
  useReviewApplySession,
  useSubmitApplySession,
} from "./api";

function parseList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

function formatList(values?: string[] | null) {
  return (values ?? []).join("\n");
}

function parseAnswerBank(raw: string): Record<string, string> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }

  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, String(value)]));
  }

  return Object.fromEntries(
    trimmed
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.includes("=") ? "=" : ":";
        const [key, ...rest] = line.split(separator);
        return [key.trim(), rest.join(separator).trim()];
      })
      .filter(([key, value]) => key.length > 0 && value.length > 0),
  );
}

function formatAnswerBank(answerBank: Record<string, string>) {
  return Object.entries(answerBank)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function isDiscoverySource(source: ApplySessionSource) {
  return source === "linkedin" || source === "naukri";
}

type ReviewDraft = {
  answers: ApplyFieldAnswer[];
  coverLetter: string;
  resumePath: string;
};

const defaultForm = {
  source: "linkedin" as ApplySessionSource,
  mode: "discovery" as ApplySessionMode,
  jobUrl: "",
  jobTitle: "",
  companyName: "",
  jobDescription: "",
  requireCoverLetter: false,
  queries: "Backend Engineer",
  location: "Bengaluru",
  limit: "5",
  relevanceMode: "fit_score" as ApplyRelevanceMode,
  minFitScore: "70",
  naukriMode: "recommended" as NaukriApplyMode,
  fullName: "",
  email: "",
  phone: "",
  linkedInUrl: "",
  resumePath: "",
  coverLetter: "",
  answerBank: "notice period=30 days\nexpected ctc=25 LPA",
  targetRoles: "Backend Engineer",
  skills: "TypeScript, NestJS",
  preferredSkills: "PostgreSQL, Redis",
};

export default function ApplySessionsOverview() {
  const { toast, confirm } = useFeedback();
  const sessionsQuery = useApplySessions();
  const profileQuery = useCandidateMemory();
  const createSession = useCreateApplySession();
  const resumeSession = useResumeApplySession();
  const cancelSession = useCancelApplySession();
  const deleteSession = useDeleteApplySession();
  const removeSessionItems = useRemoveApplySessionItems();
  const removeAllSessionItems = useRemoveAllApplySessionItems();
  const reviewSession = useReviewApplySession();
  const submitSession = useSubmitApplySession();
  const confirmApplyItem = useConfirmApplySessionItem();
  const patchCandidateMemory = usePatchCandidateMemory();

  const [form, setForm] = useState(defaultForm);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [liveEvents, setLiveEvents] = useState<string[]>([]);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>({});
  const [selectedSessionItemIds, setSelectedSessionItemIds] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!profileQuery.data || profileLoaded) {
      return;
    }

    const profile = profileQuery.data;
    setForm((current) => ({
      ...current,
      source: current.source,
      queries: formatList(profile.preferredRoles) || current.queries,
      location: profile.location ?? profile.preferredLocations[0] ?? current.location,
      fullName: profile.fullName ?? current.fullName,
      email: profile.email ?? current.email,
      phone: profile.phone ?? current.phone,
      linkedInUrl: profile.linkedinUrl ?? current.linkedInUrl,
      resumePath: profile.resumeFileId ?? current.resumePath,
      answerBank: Object.keys(profile.screeningAnswers ?? {}).length > 0 ? formatAnswerBank(profile.screeningAnswers) : current.answerBank,
      targetRoles: profile.preferredRoles?.join(", ") ?? current.targetRoles,
      skills: formatList([...(profile.backendSkills ?? []), ...(profile.frontendSkills ?? []), ...(profile.databaseSkills ?? []), ...(profile.cloudSkills ?? []), ...(profile.devopsSkills ?? [])]) || current.skills,
      preferredSkills: formatList(profile.aiSkills ?? []) || current.preferredSkills,
    }));
    setProfileLoaded(true);
  }, [profileQuery.data, profileLoaded]);

  const sessions = sessionsQuery.data ?? [];
  const activeSessions = useMemo(() => sessions.filter((session) => ["Running", "Paused", "Pending"].includes(session.status)), [sessions]);
  const activeSession = activeSessions[0];
  const isDirectMode = form.mode === "direct";

  useEffect(() => {
    if (!activeSession) {
      setLiveEvents([]);
      return;
    }

    const source = new EventSource(getApplySessionEventsUrl(activeSession.id));

    source.onmessage = (event) => {
      setLiveEvents((current) => [...current.slice(-19), event.data]);
    };

    source.onerror = () => {
      source.close();
    };

    return () => {
      source.close();
    };
  }, [activeSession?.id]);

  useEffect(() => {
    setReviewDrafts((current) => {
      let next = current;
      for (const session of sessions) {
        const reviewItem = session.items.find((item) => item.status === "AwaitingReview");
        if (!reviewItem || next[session.id]) {
          continue;
        }
        if (next === current) {
          next = { ...current };
        }
        next[session.id] = {
          answers: (reviewItem.answers ?? []).map((answer) => ({ ...answer })),
          coverLetter: reviewItem.coverLetter ?? session.coverLetter ?? form.coverLetter ?? "",
          resumePath: reviewItem.resume?.path ?? session.resume?.path ?? form.resumePath ?? "",
        };
      }
      return next;
    });
  }, [sessions, form.coverLetter, form.resumePath]);

  function buildFitCriteria() {
    const skills = parseList(form.skills);
    const preferredSkills = parseList(form.preferredSkills);
    const targetRoles = parseList(form.targetRoles);

    if (form.relevanceMode !== "fit_score" && !skills.length && !preferredSkills.length) {
      return undefined;
    }

    return {
      targetRoles: targetRoles.length ? targetRoles : parseList(form.queries),
      requiredSkills: skills,
      preferredSkills,
      locations: form.location ? [form.location] : [],
    };
  }

  function handleSourceChange(value: ApplySessionSource) {
    setForm((current) => ({
      ...current,
      source: value,
      mode: isDiscoverySource(value) ? current.mode : "direct",
    }));
  }

  async function handleSaveProfile() {
    try {
      const queries = parseList(form.queries);
      const skills = parseList(form.skills);
      const preferredSkills = parseList(form.preferredSkills);

      await patchCandidateMemory.mutateAsync({
        fullName: form.fullName || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        location: form.location || undefined,
        linkedinUrl: form.linkedInUrl || undefined,
        resumeFileId: form.resumePath || undefined,
        screeningAnswers: parseAnswerBank(form.answerBank),
        preferredRoles: queries,
        preferredLocations: form.location ? [form.location] : undefined,
        backendSkills: skills,
        aiSkills: preferredSkills,
      });

      toast({
        title: "Profile saved",
        description: "Your details, skills, queries, and answer bank will be reused for future apply sessions.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save profile",
        description: getErrorMessage(error, "Check the profile fields and try again."),
        variant: "error",
      });
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const answerBank = parseAnswerBank(form.answerBank);
      const queries = parseList(form.queries);

      if (isDirectMode && !form.jobUrl.trim()) {
        toast({
          title: "Job URL required",
          description: "Direct mode needs a job application URL.",
          variant: "error",
        });
        return;
      }

      await createSession.mutateAsync({
        source: form.source,
        mode: form.mode,
        jobUrl: isDirectMode ? form.jobUrl.trim() : undefined,
        jobTitle: isDirectMode ? form.jobTitle.trim() || undefined : undefined,
        companyName: isDirectMode ? form.companyName.trim() || undefined : undefined,
        jobDescription: isDirectMode ? form.jobDescription.trim() || undefined : undefined,
        requireCoverLetter: isDirectMode ? form.requireCoverLetter : undefined,
        resumePath: form.resumePath || undefined,
        coverLetter: form.coverLetter || undefined,
        query: isDirectMode ? undefined : queries[0],
        queries: isDirectMode ? undefined : queries,
        location: isDirectMode ? undefined : form.location || undefined,
        limit: isDirectMode ? undefined : Number(form.limit) || 5,
        relevanceMode: isDirectMode ? "search_only" : form.relevanceMode,
        minFitScore: isDirectMode ? undefined : Number(form.minFitScore) || 70,
        naukriMode: !isDirectMode && form.source === "naukri" ? form.naukriMode : undefined,
        fitCriteria: isDirectMode ? undefined : buildFitCriteria(),
        profile: {
          fullName: form.fullName || undefined,
          email: form.email || undefined,
          phone: form.phone || undefined,
          linkedInUrl: form.linkedInUrl || undefined,
          resumePath: form.resumePath || undefined,
          coverLetter: form.coverLetter || undefined,
          location: form.location || undefined,
        },
        answerBank,
      });

      toast({
        title: "Apply session started",
        description: isDirectMode ? "JobCopilot is opening the job URL with the universal form engine. Review answers before submit when prompted." : `JobCopilot is opening ${form.source} and applying to matching jobs.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not start apply session",
        description: getErrorMessage(error, "Enable APPLY_SESSIONS_ENABLED and check your profile details."),
        variant: "error",
      });
    }
  }

  async function handleResume(id: string, resolution: "submitted" | "skip") {
    try {
      await resumeSession.mutateAsync({
        id,
        payload: { pausedItemResolution: resolution },
      });
      toast({
        title: resolution === "submitted" ? "Marked as submitted" : "Paused item skipped",
        description: "The apply session will continue with remaining jobs.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not resume session",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleSaveReview(id: string) {
    const draft = reviewDrafts[id];
    if (!draft) {
      return;
    }

    try {
      await reviewSession.mutateAsync({
        id,
        payload: {
          answers: draft.answers,
          coverLetter: draft.coverLetter || undefined,
          resumePath: draft.resumePath || undefined,
        },
      });
      toast({
        title: "Review saved",
        description: "Answers, cover letter, and resume path were updated for this application.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save review",
        description: getErrorMessage(error, "Check the answers and try again."),
        variant: "error",
      });
    }
  }

  async function handleSubmitApplication(id: string) {
    try {
      await submitSession.mutateAsync(id);
      toast({
        title: "Application submitted",
        description: "The reviewed application was submitted through the form engine.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not submit application",
        description: getErrorMessage(error, "Save the review first, then try again."),
        variant: "error",
      });
    }
  }

  async function handleConfirmApplyItem(id: string, itemId: string, outcome: "applied" | "not_applied") {
    try {
      await confirmApplyItem.mutateAsync({ id, itemId, outcome });
      toast({
        title: outcome === "applied" ? "Application tracked" : "Marked not applied",
        description: outcome === "applied" ? "The application was added to your tracker." : "No application record was created.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not confirm application outcome",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleCancel(id: string) {
    const approved = await confirm({
      title: "Cancel this apply session?",
      description: "This stops remaining session work. After cancellation, you can bulk-remove its job entries; existing Applications records remain unchanged.",
      confirmLabel: "Cancel session",
      variant: "destructive",
    });
    if (!approved) return;

    try {
      await cancelSession.mutateAsync(id);
      toast({
        title: "Apply session cancelled",
        description: "No further jobs will be processed in this session.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not cancel session",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleCancelActiveSessions() {
    if (!activeSessions.length) return;

    const approved = await confirm({
      title: `Cancel ${activeSessions.length} active session${activeSessions.length === 1 ? "" : "s"}?`,
      description: "This stops remaining work in each session. Applications already created stay in the Applications list.",
      confirmLabel: "Cancel sessions",
      variant: "destructive",
    });
    if (!approved) return;

    let cancelled = 0;
    let firstError: unknown;
    for (const session of activeSessions) {
      try {
        await cancelSession.mutateAsync(session.id);
        cancelled += 1;
      } catch (error) {
        firstError ??= error;
      }
    }

    if (firstError) {
      toast({
        title: `Cancelled ${cancelled} of ${activeSessions.length} sessions`,
        description: getErrorMessage(firstError, "Retry remaining sessions from their session cards."),
        variant: "error",
      });
      return;
    }

    toast({
      title: "Active sessions cancelled",
      description: "You can now bulk-delete their job entries.",
      variant: "success",
    });
  }

  async function handleDelete(id: string) {
    try {
      await deleteSession.mutateAsync(id);
      toast({
        title: "Apply session removed",
        description: "The session entry was deleted from your history.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not remove session",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  function toggleSessionItemSelection(sessionId: string, itemId: string) {
    setSelectedSessionItemIds((current) => {
      const selected = current[sessionId] ?? [];
      const next = selected.includes(itemId) ? selected.filter((id) => id !== itemId) : [...selected, itemId];
      return { ...current, [sessionId]: next };
    });
  }

  function toggleAllSessionItems(sessionId: string, itemIds: string[]) {
    setSelectedSessionItemIds((current) => {
      const selected = current[sessionId] ?? [];
      const allSelected = itemIds.every((id) => selected.includes(id));
      return {
        ...current,
        [sessionId]: allSelected ? selected.filter((id) => !itemIds.includes(id)) : [...new Set([...selected, ...itemIds])],
      };
    });
  }

  async function handleRemoveSessionItems(sessionId: string, itemIds: string[]) {
    if (!itemIds.length) return;

    const session = sessions.find((candidate) => candidate.id === sessionId);
    const cancelsExtensionSession = session?.criteria.executionMode === "extension" && ["Pending", "Running", "Paused"].includes(session.status);
    const approved = await confirm({
      title: `Remove ${itemIds.length} job entr${itemIds.length === 1 ? "y" : "ies"}?`,
      description: cancelsExtensionSession
        ? "This cancels the active extension session and removes the selected queued entries. Saved jobs and application tracker records remain unchanged."
        : "This removes entries from this apply session only. Saved jobs and application tracker records remain unchanged.",
      confirmLabel: "Remove entries",
      variant: "destructive",
    });
    if (!approved) return;

    try {
      const result = await removeSessionItems.mutateAsync({ id: sessionId, itemIds });
      setSelectedSessionItemIds((current) => ({ ...current, [sessionId]: [] }));
      toast({
        title: "Apply session jobs removed",
        description: `${result.deleted} job entr${result.deleted === 1 ? "y was" : "ies were"} removed.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not remove apply session jobs",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleRemoveAllSessionItems(sessionId: string) {
    const approved = await confirm({
      title: "Delete all jobs from this session?",
      description: "This removes only this session's job entries. Records in the Applications list remain unchanged.",
      confirmLabel: "Delete all jobs",
      variant: "destructive",
    });
    if (!approved) return;

    try {
      const result = await removeAllSessionItems.mutateAsync(sessionId);
      setSelectedSessionItemIds((current) => ({ ...current, [sessionId]: [] }));
      toast({
        title: "Session jobs deleted",
        description: `${result.deleted} job entr${result.deleted === 1 ? "y was" : "ies were"} deleted.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not delete session jobs",
        description: getErrorMessage(error, "Try again after the session stops."),
        variant: "error",
      });
    }
  }

  function updateReviewAnswer(sessionId: string, fieldId: string, patch: Partial<Pick<ApplyFieldAnswer, "label" | "value">>) {
    setReviewDrafts((current) => {
      const draft = current[sessionId];
      if (!draft) {
        return current;
      }

      return {
        ...current,
        [sessionId]: {
          ...draft,
          answers: draft.answers.map((answer) => (answer.fieldId === fieldId ? { ...answer, ...patch, source: "user" as const } : answer)),
        },
      };
    });
  }

  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSubmit}>
        <div>
          <div className="font-medium">Start Apply Session</div>
          <div className="text-sm text-muted-foreground">
            Discovery mode searches LinkedIn or Naukri. Direct mode opens Greenhouse, Lever, Workday, Ashby, or a custom job URL through the universal form engine, fills fields, then pauses for manual review before submit. Save your profile once so you do not re-enter details every run.
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="grid gap-2">
            <Label htmlFor="apply-source">Source</Label>
            <Select value={form.source} onValueChange={(value) => handleSourceChange(value as ApplySessionSource)}>
              <SelectTrigger id="apply-source">
                <SelectValue placeholder="Select source" />
              </SelectTrigger>
              <SelectContent>
                {APPLY_SESSION_SOURCES.map((source) => (
                  <SelectItem key={source} value={source}>
                    {source}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-mode">Mode</Label>
            <Select value={form.mode} onValueChange={(value) => setForm((current) => ({ ...current, mode: value as ApplySessionMode }))} disabled={!isDiscoverySource(form.source)}>
              <SelectTrigger id="apply-mode">
                <SelectValue placeholder="Select mode" />
              </SelectTrigger>
              <SelectContent>
                {APPLY_SESSION_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {mode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!isDirectMode ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="apply-relevance">Relevance</Label>
                <Select value={form.relevanceMode} onValueChange={(value) => setForm((current) => ({ ...current, relevanceMode: value as ApplyRelevanceMode }))}>
                  <SelectTrigger id="apply-relevance">
                    <SelectValue placeholder="Relevance mode" />
                  </SelectTrigger>
                  <SelectContent>
                    {APPLY_RELEVANCE_MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {mode === "fit_score" ? "Fit score gate" : "Search results only"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="text-xs text-muted-foreground">Filters which discovered jobs to queue — not which Naukri page to open. &quot;Search results only&quot; skips the fit-score cutoff; use Naukri Mode below to choose Recommended vs keyword search.</div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="apply-limit">Limit</Label>
                <Input id="apply-limit" value={form.limit} onChange={(event) => setForm((current) => ({ ...current, limit: event.target.value }))} inputMode="numeric" />
              </div>
            </>
          ) : (
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="apply-job-url">Job URL</Label>
              <Input id="apply-job-url" value={form.jobUrl} onChange={(event) => setForm((current) => ({ ...current, jobUrl: event.target.value }))} placeholder="https://boards.greenhouse.io/..." required />
            </div>
          )}
        </div>

        {!isDirectMode ? (
          <div className="grid gap-3 md:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="apply-min-fit">Min Fit Score</Label>
              <Input id="apply-min-fit" value={form.minFitScore} onChange={(event) => setForm((current) => ({ ...current, minFitScore: event.target.value }))} inputMode="numeric" disabled={form.relevanceMode !== "fit_score"} />
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="apply-job-title">Job Title</Label>
              <Input id="apply-job-title" value={form.jobTitle} onChange={(event) => setForm((current) => ({ ...current, jobTitle: event.target.value }))} placeholder="Backend Engineer" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="apply-company-name">Company Name</Label>
              <Input id="apply-company-name" value={form.companyName} onChange={(event) => setForm((current) => ({ ...current, companyName: event.target.value }))} placeholder="Acme" />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="apply-job-description">Job Description</Label>
              <Textarea id="apply-job-description" className="min-h-24" value={form.jobDescription} onChange={(event) => setForm((current) => ({ ...current, jobDescription: event.target.value }))} placeholder="Paste the JD for better field mapping and cover letter context." />
            </div>
            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input type="checkbox" checked={form.requireCoverLetter} onChange={(event) => setForm((current) => ({ ...current, requireCoverLetter: event.target.checked }))} />
              Require cover letter
            </label>
          </div>
        )}

        {!isDirectMode ? (
          <div className="grid gap-3 md:grid-cols-3">
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="apply-queries">Search Queries</Label>
              <Textarea
                id="apply-queries"
                className="min-h-20"
                value={form.queries}
                onChange={(event) => setForm((current) => ({ ...current, queries: event.target.value }))}
                placeholder={"Backend Engineer\nNode.js Developer"}
                disabled={form.source === "naukri" && form.naukriMode === "recommended"}
              />
              <div className="text-xs text-muted-foreground">One query per line, or comma-separated. Each query is searched and results are de-duplicated.</div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="apply-location">Location</Label>
              <Input id="apply-location" value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} placeholder="Bengaluru" />
              {form.source === "naukri" ? (
                <div className="mt-2 grid gap-2">
                  <Label htmlFor="apply-naukri-mode">Naukri Mode</Label>
                  <Select value={form.naukriMode} onValueChange={(value) => setForm((current) => ({ ...current, naukriMode: value as NaukriApplyMode }))}>
                    <SelectTrigger id="apply-naukri-mode">
                      <SelectValue placeholder="Naukri mode" />
                    </SelectTrigger>
                    <SelectContent>
                      {NAUKRI_APPLY_MODES.map((mode) => (
                        <SelectItem key={mode} value={mode}>
                          {mode === "recommended" ? "recommended (Recommended jobs page)" : "search (keyword search results)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="text-xs text-muted-foreground">
                    Where to discover jobs. <strong>recommended</strong> opens Recommended tabs; <strong>search</strong> runs your Search Queries on Naukri SRP.
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="apply-skills">Skills</Label>
            <Textarea id="apply-skills" className="min-h-20" value={form.skills} onChange={(event) => setForm((current) => ({ ...current, skills: event.target.value }))} placeholder={"TypeScript\nNestJS\nPostgreSQL"} />
            <div className="text-xs text-muted-foreground">Required skills for your profile and fit scoring. One per line or comma-separated.</div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-preferred-skills">Preferred Skills</Label>
            <Textarea id="apply-preferred-skills" className="min-h-20" value={form.preferredSkills} onChange={(event) => setForm((current) => ({ ...current, preferredSkills: event.target.value }))} placeholder={"Redis\nGraphQL"} />
            <div className="text-xs text-muted-foreground">Nice-to-have skills used when relevance mode is fit score.</div>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="apply-full-name">Full Name</Label>
            <Input id="apply-full-name" value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-email">Email</Label>
            <Input id="apply-email" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-phone">Phone</Label>
            <Input id="apply-phone" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="+919999999999" />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="apply-linkedin">LinkedIn URL</Label>
            <Input id="apply-linkedin" value={form.linkedInUrl} onChange={(event) => setForm((current) => ({ ...current, linkedInUrl: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-resume">Resume Path</Label>
            <Input id="apply-resume" value={form.resumePath} onChange={(event) => setForm((current) => ({ ...current, resumePath: event.target.value }))} placeholder="C:\\path\\to\\resume.pdf" />
          </div>
        </div>

        {!isDirectMode && form.relevanceMode === "fit_score" ? (
          <div className="grid gap-2">
            <Label htmlFor="apply-roles">Target Roles</Label>
            <Input id="apply-roles" value={form.targetRoles} onChange={(event) => setForm((current) => ({ ...current, targetRoles: event.target.value }))} />
          </div>
        ) : null}

        <div className="grid gap-2">
          <Label htmlFor="apply-cover">Cover Letter</Label>
          <Textarea id="apply-cover" className="min-h-20" value={form.coverLetter} onChange={(event) => setForm((current) => ({ ...current, coverLetter: event.target.value }))} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="apply-answers">Answer Bank</Label>
          <Textarea id="apply-answers" className="min-h-24 font-mono text-sm" value={form.answerBank} onChange={(event) => setForm((current) => ({ ...current, answerBank: event.target.value }))} placeholder={"notice period=30 days\nexpected ctc=25 LPA"} />
          <div className="text-xs text-muted-foreground">Use key=value lines or JSON. Unmatched screening questions pause the session before submit.</div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void handleSaveProfile()} disabled={patchCandidateMemory.isPending}>
            {patchCandidateMemory.isPending ? "Saving..." : "Save Profile"}
          </Button>
          <Button type="submit" disabled={createSession.isPending || Boolean(activeSession)}>
            {createSession.isPending ? "Starting..." : activeSession ? `Session ${activeSession.status}` : "Start Apply Session"}
          </Button>
          {activeSession ? (
            <Button type="button" variant="destructive" onClick={() => void handleCancelActiveSessions()} disabled={cancelSession.isPending}>
              {cancelSession.isPending ? "Cancelling..." : activeSessions.length === 1 ? "Cancel session" : "Cancel all sessions"}
            </Button>
          ) : null}
        </div>
      </form>

      {activeSession && liveEvents.length > 0 ? (
        <div className="rounded-xl border border-border bg-background/50 p-4">
          <div className="mb-2 font-medium">Live Progress</div>
          <pre className="max-h-48 overflow-auto rounded-lg bg-muted/30 p-3 font-mono text-xs text-muted-foreground">{liveEvents.join("\n")}</pre>
        </div>
      ) : null}

      {sessionsQuery.isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading apply sessions...</div>
      ) : sessionsQuery.error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load apply sessions.</div>
      ) : sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No apply sessions yet.</div>
      ) : (
        <ul className="grid min-w-0 gap-3">
          {sessions.map((session) => {
            const reviewItem = session.items.find((item) => item.status === "AwaitingReview");
            const draft = reviewDrafts[session.id];
            const isActiveSession = ["Pending", "Running", "Paused"].includes(session.status);
            const canSelectQueuedExtensionItems = isActiveSession && session.criteria.executionMode === "extension";
            const selectableItems = isActiveSession ? (canSelectQueuedExtensionItems ? session.items.filter((item) => item.status === "Queued") : []) : session.items;
            const selectableItemIds = selectableItems.map((item) => item.id);
            const selectedItemIds = (selectedSessionItemIds[session.id] ?? []).filter((id) => selectableItemIds.includes(id));

            return (
              <li key={session.id} className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="font-medium text-foreground">
                      {session.source} · {session.status}
                      {session.criteria.mode ? ` · ${session.criteria.mode}` : ""}
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      discovered {session.stats.discovered} · applied {session.stats.applied} · skipped {session.stats.skipped} · paused {session.stats.paused} · failed {session.stats.failed}
                    </div>
                    <div className="mt-1 min-w-0 break-all text-xs text-muted-foreground">
                      {session.criteria.relevanceMode}
                      {session.criteria.jobUrl ? ` · ${session.criteria.jobUrl}` : ""}
                      {session.criteria.queries?.length ? ` · ${session.criteria.queries.join(" | ")}` : session.criteria.query ? ` · ${session.criteria.query}` : ""}
                      {session.criteria.naukriMode ? ` · naukri:${session.criteria.naukriMode}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {session.status === "Paused" && session.items.some((item) => item.status === "PausedForQuestions") ? (
                      <>
                        <Button type="button" size="sm" onClick={() => void handleResume(session.id, "submitted")} disabled={resumeSession.isPending}>
                          Resume (mark submitted)
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => void handleResume(session.id, "skip")} disabled={resumeSession.isPending}>
                          Resume (skip)
                        </Button>
                      </>
                    ) : null}
                    {session.status === "Running" || session.status === "Paused" || session.status === "Pending" ? (
                      <Button type="button" size="sm" variant="destructive" onClick={() => void handleCancel(session.id)} disabled={cancelSession.isPending}>
                        Cancel session
                      </Button>
                    ) : null}
                    {!isActiveSession && (session.items.length > 0 || session.stats.discovered > 0) ? (
                      <Button type="button" size="sm" variant="destructive" onClick={() => void handleRemoveAllSessionItems(session.id)} disabled={removeAllSessionItems.isPending}>
                        {removeAllSessionItems.isPending ? "Deleting..." : "Delete all jobs"}
                      </Button>
                    ) : null}
                    {session.status !== "Running" && session.status !== "Pending" ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => void handleDelete(session.id)} disabled={deleteSession.isPending}>
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>

                {session.errorMessage ? <div className="mt-2 text-sm text-destructive">{session.errorMessage}</div> : null}

                {reviewItem && draft ? (
                  <div className="mt-3 grid gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                    <div className="font-medium text-sm">
                      Review before submit · {reviewItem.company} - {reviewItem.title}
                    </div>
                    <div className="grid gap-3">
                      {draft.answers.map((answer) => (
                        <div key={answer.fieldId} className="grid gap-2 md:grid-cols-2">
                          <div className="grid gap-1">
                            <Label htmlFor={`${session.id}-${answer.fieldId}-label`}>Field</Label>
                            <Input id={`${session.id}-${answer.fieldId}-label`} value={answer.label} onChange={(event) => updateReviewAnswer(session.id, answer.fieldId, { label: event.target.value })} />
                          </div>
                          <div className="grid gap-1">
                            <Label htmlFor={`${session.id}-${answer.fieldId}-value`}>Answer</Label>
                            <Input id={`${session.id}-${answer.fieldId}-value`} value={answer.value} onChange={(event) => updateReviewAnswer(session.id, answer.fieldId, { value: event.target.value })} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${session.id}-review-cover`}>Cover Letter</Label>
                      <Textarea
                        id={`${session.id}-review-cover`}
                        className="min-h-24"
                        value={draft.coverLetter}
                        onChange={(event) =>
                          setReviewDrafts((current) => ({
                            ...current,
                            [session.id]: { ...draft, coverLetter: event.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${session.id}-review-resume`}>Resume Path</Label>
                      <Input
                        id={`${session.id}-review-resume`}
                        value={draft.resumePath}
                        onChange={(event) =>
                          setReviewDrafts((current) => ({
                            ...current,
                            [session.id]: { ...draft, resumePath: event.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => void handleSaveReview(session.id)} disabled={reviewSession.isPending}>
                        {reviewSession.isPending ? "Saving..." : "Save Review"}
                      </Button>
                      <Button type="button" size="sm" onClick={() => void handleSubmitApplication(session.id)} disabled={submitSession.isPending}>
                        {submitSession.isPending ? "Submitting..." : "Submit Application"}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {session.items.length > 0 ? (
                  <div className="mt-3 grid gap-2">
                    {selectableItems.length > 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                          <input type="checkbox" className="size-4 accent-primary" checked={selectableItems.every((item) => selectedItemIds.includes(item.id))} onChange={() => toggleAllSessionItems(session.id, selectableItemIds)} aria-label={`Select all jobs in ${session.source} session`} />
                          Select all {selectableItems.length} jobs
                        </label>
                        <Button type="button" size="sm" variant="destructive" onClick={() => void handleRemoveSessionItems(session.id, selectedItemIds)} disabled={!selectedItemIds.length || removeSessionItems.isPending}>
                          {removeSessionItems.isPending ? "Deleting..." : `Delete selected (${selectedItemIds.length})`}
                        </Button>
                      </div>
                    ) : isActiveSession ? (
                      <div className="text-xs text-muted-foreground">{canSelectQueuedExtensionItems ? "No queued entries can be removed; in-progress entries are protected." : "Cancel this session to stop applications and unlock bulk removal of its entries."}</div>
                    ) : null}
                    <ul className="grid min-w-0 max-w-full gap-2">
                      {session.items.map((item) => (
                        <li key={item.id} className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border/70 bg-muted/10 px-3 py-2 text-sm">
                          {selectableItemIds.includes(item.id) ? (
                            <label className="mb-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
                              <input type="checkbox" className="size-4 accent-primary" checked={(selectedSessionItemIds[session.id] ?? []).includes(item.id)} onChange={() => toggleSessionItemSelection(session.id, item.id)} aria-label={`Select ${item.company} - ${item.title}`} />
                              Select job
                            </label>
                          ) : null}
                          <div className="break-words font-medium">
                            {item.company} - {item.title}
                          </div>
                          <div className="break-words text-xs text-muted-foreground">
                            {item.status}
                            {item.fitScore != null ? ` · fit ${item.fitScore}` : ""}
                            {item.notes ? ` · ${item.notes}` : ""}
                          </div>
                          {session.criteria.executionMode === "extension" && ["Pending", "Running", "Paused"].includes(session.status) && item.status === "Queued" ? (
                            <Button type="button" size="sm" variant="destructive" className="mt-2" onClick={() => void handleRemoveSessionItems(session.id, [item.id])} disabled={removeSessionItems.isPending}>
                              Remove job
                            </Button>
                          ) : null}
                          {item.status === "AwaitingConfirmation" ? (
                            <a className="mt-1 inline-block text-xs text-primary underline underline-offset-2" href={item.externalUrl} target="_blank" rel="noreferrer">
                              Open job to submit manually
                            </a>
                          ) : null}
                          {item.progress?.message ? <div className="mt-1 text-xs text-muted-foreground">{item.progress.message}</div> : null}
                          {item.status === "AwaitingConfirmation" ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button type="button" size="sm" onClick={() => void handleConfirmApplyItem(session.id, item.id, "applied")} disabled={confirmApplyItem.isPending}>
                                Confirm applied
                              </Button>
                              <Button type="button" size="sm" variant="outline" onClick={() => void handleConfirmApplyItem(session.id, item.id, "not_applied")} disabled={confirmApplyItem.isPending}>
                                Not applied
                              </Button>
                            </div>
                          ) : null}
                          {item.questions.some((question) => question.status === "unanswered") ? (
                            <div className="mt-1 text-xs text-amber-700 dark:text-amber-200">
                              Unanswered:{" "}
                              {item.questions
                                .filter((question) => question.status === "unanswered")
                                .map((question) => question.prompt)
                                .join("; ")}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
