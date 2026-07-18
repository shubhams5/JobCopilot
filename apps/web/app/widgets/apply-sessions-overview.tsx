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
  APPLY_SESSION_SOURCES,
  getErrorMessage,
  NAUKRI_APPLY_MODES,
  type ApplyRelevanceMode,
  type ApplySessionSource,
  type NaukriApplyMode,
  useApplySessions,
  useCancelApplySession,
  useCandidateProfile,
  useCreateApplySession,
  useResumeApplySession,
  useUpsertCandidateProfile,
} from "./api";

function parseAnswerBank(raw: string): Record<string, string> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }

  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, String(value)]),
    );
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

const defaultForm = {
  source: "linkedin" as ApplySessionSource,
  query: "Backend Engineer",
  location: "Bengaluru",
  limit: "5",
  relevanceMode: "search_only" as ApplyRelevanceMode,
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
  requiredSkills: "TypeScript, NestJS",
};

export default function ApplySessionsOverview() {
  const { toast } = useFeedback();
  const sessionsQuery = useApplySessions();
  const profileQuery = useCandidateProfile();
  const createSession = useCreateApplySession();
  const resumeSession = useResumeApplySession();
  const cancelSession = useCancelApplySession();
  const upsertProfile = useUpsertCandidateProfile();

  const [form, setForm] = useState(defaultForm);
  const [profileLoaded, setProfileLoaded] = useState(false);

  useEffect(() => {
    if (!profileQuery.data || profileLoaded) {
      return;
    }

    const profile = profileQuery.data;
    setForm((current) => ({
      ...current,
      source: profile.defaultSource ?? current.source,
      query: profile.defaultQuery ?? current.query,
      location: profile.defaultLocation ?? profile.location ?? current.location,
      limit: profile.defaultLimit != null ? String(profile.defaultLimit) : current.limit,
      relevanceMode: profile.defaultRelevanceMode ?? current.relevanceMode,
      minFitScore: profile.defaultMinFitScore != null ? String(profile.defaultMinFitScore) : current.minFitScore,
      naukriMode: profile.defaultNaukriMode ?? current.naukriMode,
      fullName: profile.fullName ?? current.fullName,
      email: profile.email ?? current.email,
      phone: profile.phone ?? current.phone,
      linkedInUrl: profile.linkedInUrl ?? current.linkedInUrl,
      resumePath: profile.resumePath ?? current.resumePath,
      coverLetter: profile.coverLetter ?? current.coverLetter,
      answerBank:
        Object.keys(profile.answerBank ?? {}).length > 0
          ? formatAnswerBank(profile.answerBank)
          : current.answerBank,
      targetRoles: profile.defaultFitCriteria?.targetRoles?.join(", ") ?? current.targetRoles,
      requiredSkills: profile.defaultFitCriteria?.requiredSkills?.join(", ") ?? current.requiredSkills,
    }));
    setProfileLoaded(true);
  }, [profileQuery.data, profileLoaded]);

  const sessions = sessionsQuery.data ?? [];
  const activeSession = useMemo(
    () => sessions.find((session) => session.status === "Running" || session.status === "Paused" || session.status === "Pending"),
    [sessions],
  );

  function buildFitCriteria() {
    if (form.relevanceMode !== "fit_score") {
      return undefined;
    }

    return {
      targetRoles: form.targetRoles
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      requiredSkills: form.requiredSkills
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      locations: form.location ? [form.location] : [],
    };
  }

  async function handleSaveProfile() {
    try {
      await upsertProfile.mutateAsync({
        fullName: form.fullName || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        location: form.location || undefined,
        linkedInUrl: form.linkedInUrl || undefined,
        resumePath: form.resumePath || undefined,
        coverLetter: form.coverLetter || undefined,
        answerBank: parseAnswerBank(form.answerBank),
        defaultSource: form.source,
        defaultQuery: form.query || undefined,
        defaultLocation: form.location || undefined,
        defaultLimit: Number(form.limit) || undefined,
        defaultRelevanceMode: form.relevanceMode,
        defaultMinFitScore: Number(form.minFitScore) || undefined,
        defaultNaukriMode: form.source === "naukri" ? form.naukriMode : undefined,
        defaultFitCriteria: buildFitCriteria(),
      });

      toast({
        title: "Profile saved",
        description: "Your details and answer bank will be reused for future apply sessions.",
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
      await createSession.mutateAsync({
        source: form.source,
        query: form.query || undefined,
        location: form.location || undefined,
        limit: Number(form.limit) || 5,
        relevanceMode: form.relevanceMode,
        minFitScore: Number(form.minFitScore) || 70,
        naukriMode: form.source === "naukri" ? form.naukriMode : undefined,
        fitCriteria: buildFitCriteria(),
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
        description: `JobCopilot is opening ${form.source} and applying to matching jobs.`,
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

  async function handleCancel(id: string) {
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

  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSubmit}>
        <div>
          <div className="font-medium">Start Apply Session</div>
          <div className="text-sm text-muted-foreground">
            Opens LinkedIn or Naukri from the app, applies to relevant jobs, pauses only when screening questions need answers, and saves applications here. Save your profile once so you do not re-enter details every run.
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="grid gap-2">
            <Label htmlFor="apply-source">Source</Label>
            <Select value={form.source} onValueChange={(value) => setForm((current) => ({ ...current, source: value as ApplySessionSource }))}>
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
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-limit">Limit</Label>
            <Input id="apply-limit" value={form.limit} onChange={(event) => setForm((current) => ({ ...current, limit: event.target.value }))} inputMode="numeric" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-min-fit">Min Fit Score</Label>
            <Input id="apply-min-fit" value={form.minFitScore} onChange={(event) => setForm((current) => ({ ...current, minFitScore: event.target.value }))} inputMode="numeric" disabled={form.relevanceMode !== "fit_score"} />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="apply-query">Search Query</Label>
            <Input id="apply-query" value={form.query} onChange={(event) => setForm((current) => ({ ...current, query: event.target.value }))} placeholder="Backend Engineer" disabled={form.source === "naukri" && form.naukriMode === "recommended"} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="apply-location">Location</Label>
            <Input id="apply-location" value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} placeholder="Bengaluru" />
          </div>
          {form.source === "naukri" ? (
            <div className="grid gap-2">
              <Label htmlFor="apply-naukri-mode">Naukri Mode</Label>
              <Select value={form.naukriMode} onValueChange={(value) => setForm((current) => ({ ...current, naukriMode: value as NaukriApplyMode }))}>
                <SelectTrigger id="apply-naukri-mode">
                  <SelectValue placeholder="Naukri mode" />
                </SelectTrigger>
                <SelectContent>
                  {NAUKRI_APPLY_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {mode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div />
          )}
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

        {form.relevanceMode === "fit_score" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="apply-roles">Target Roles</Label>
              <Input id="apply-roles" value={form.targetRoles} onChange={(event) => setForm((current) => ({ ...current, targetRoles: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="apply-skills">Required Skills</Label>
              <Input id="apply-skills" value={form.requiredSkills} onChange={(event) => setForm((current) => ({ ...current, requiredSkills: event.target.value }))} />
            </div>
          </div>
        ) : null}

        <div className="grid gap-2">
          <Label htmlFor="apply-cover">Cover Letter</Label>
          <Textarea id="apply-cover" className="min-h-20" value={form.coverLetter} onChange={(event) => setForm((current) => ({ ...current, coverLetter: event.target.value }))} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="apply-answers">Answer Bank</Label>
          <Textarea
            id="apply-answers"
            className="min-h-24 font-mono text-sm"
            value={form.answerBank}
            onChange={(event) => setForm((current) => ({ ...current, answerBank: event.target.value }))}
            placeholder={"notice period=30 days\nexpected ctc=25 LPA"}
          />
          <div className="text-xs text-muted-foreground">Use key=value lines or JSON. Unmatched screening questions pause the session before submit.</div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void handleSaveProfile()} disabled={upsertProfile.isPending}>
            {upsertProfile.isPending ? "Saving..." : "Save Profile"}
          </Button>
          <Button type="submit" disabled={createSession.isPending || Boolean(activeSession)}>
            {createSession.isPending ? "Starting..." : activeSession ? `Session ${activeSession.status}` : "Start Apply Session"}
          </Button>
        </div>
      </form>

      {sessionsQuery.isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading apply sessions...</div>
      ) : sessionsQuery.error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load apply sessions.</div>
      ) : sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No apply sessions yet.</div>
      ) : (
        <ul className="grid gap-3">
          {sessions.map((session) => (
            <li key={session.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
              <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="font-medium text-foreground">
                    {session.source} · {session.status}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    discovered {session.stats.discovered} · applied {session.stats.applied} · skipped {session.stats.skipped} · paused {session.stats.paused} · failed {session.stats.failed}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {session.criteria.relevanceMode}
                    {session.criteria.query ? ` · ${session.criteria.query}` : ""}
                    {session.criteria.naukriMode ? ` · naukri:${session.criteria.naukriMode}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {session.status === "Paused" ? (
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
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </div>

              {session.errorMessage ? <div className="mt-2 text-sm text-destructive">{session.errorMessage}</div> : null}

              {session.items.length > 0 ? (
                <ul className="mt-3 grid gap-2">
                  {session.items.map((item) => (
                    <li key={item.id} className="rounded-lg border border-border/70 bg-muted/10 px-3 py-2 text-sm">
                      <div className="font-medium">
                        {item.company} - {item.title}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.status}
                        {item.fitScore != null ? ` · fit ${item.fitScore}` : ""}
                        {item.notes ? ` · ${item.notes}` : ""}
                      </div>
                      {item.questions.some((question) => question.status === "unanswered") ? (
                        <div className="mt-1 text-xs text-amber-700 dark:text-amber-200">
                          Unanswered: {item.questions.filter((question) => question.status === "unanswered").map((question) => question.prompt).join("; ")}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
