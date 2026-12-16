"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import {
  getErrorMessage,
  useCandidateMemory,
  useDeleteCandidateMemoryScreeningAnswer,
  useImportCandidateMemoryResume,
  useImportCandidateMemoryScreeningAnswers,
  usePatchCandidateMemory,
  useSaveCandidateMemoryScreeningAnswer,
  useVerifyCandidateFacts,
  type CandidateMemory,
  type ImportScreeningAnswersResult,
  type UpdateCandidateMemoryInput,
} from "./api";

const TABS = ["Profile", "Experience", "Skills", "Achievements", "Preferences", "Screening Answers", "Resume"] as const;
type MemoryTab = (typeof TABS)[number];

export default function CandidateMemoryEditor() {
  const candidateMemoryQuery = useCandidateMemory();
  const patchCandidateMemory = usePatchCandidateMemory();
  const importResume = useImportCandidateMemoryResume();
  const saveScreeningAnswer = useSaveCandidateMemoryScreeningAnswer();
  const importScreeningAnswers = useImportCandidateMemoryScreeningAnswers();
  const deleteScreeningAnswer = useDeleteCandidateMemoryScreeningAnswer();
  const verifyFacts = useVerifyCandidateFacts();
  const { toast } = useFeedback();

  const [activeTab, setActiveTab] = useState<MemoryTab>("Profile");
  const [draft, setDraft] = useState<CandidateMemory | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const [workHistoryText, setWorkHistoryText] = useState("[]");
  const [educationText, setEducationText] = useState("[]");
  const [achievementsText, setAchievementsText] = useState("[]");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const [screeningQuestion, setScreeningQuestion] = useState("");
  const [screeningAnswer, setScreeningAnswer] = useState("");
  const [importJsonText, setImportJsonText] = useState("");
  const [importResult, setImportResult] = useState<ImportScreeningAnswersResult | null>(null);
  const [selectedResumeFile, setSelectedResumeFile] = useState<File | null>(null);

  useEffect(() => {
    if (!candidateMemoryQuery.data || isDirty) {
      return;
    }

    setDraft(candidateMemoryQuery.data);
    setWorkHistoryText(prettyJson(candidateMemoryQuery.data.workHistory));
    setEducationText(prettyJson(candidateMemoryQuery.data.education));
    setAchievementsText(prettyJson(candidateMemoryQuery.data.achievements));
  }, [candidateMemoryQuery.data, isDirty]);

  useEffect(() => {
    if (!draft || !isDirty) {
      return;
    }

    const timer = setTimeout(async () => {
      setSaveState("saving");

      try {
        await patchCandidateMemory.mutateAsync(toPayload(draft));
        setIsDirty(false);
        setSaveState("saved");
      } catch (error) {
        setSaveState("error");
        toast({
          title: "Autosave failed",
          description: getErrorMessage(error, "Could not save Candidate Memory."),
          variant: "error",
        });
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [draft, isDirty, patchCandidateMemory, toast]);

  const screeningEntries = useMemo(() => Object.entries(draft?.screeningAnswers ?? {}), [draft?.screeningAnswers]);

  function updateDraft(updater: (current: CandidateMemory) => CandidateMemory) {
    setDraft((current) => {
      if (!current) {
        return current;
      }

      return updater(current);
    });
    setIsDirty(true);
    setSaveState("idle");
  }

  function updateTextField(field: keyof CandidateMemory, value: string) {
    updateDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function updateNumberField(field: keyof CandidateMemory, value: string) {
    updateDraft((current) => ({
      ...current,
      [field]: value.trim() ? Number(value) : null,
    }));
  }

  function updateBooleanField(field: keyof CandidateMemory, value: string) {
    updateDraft((current) => ({
      ...current,
      [field]: value === "true",
    }));
  }

  function updateListField(field: keyof CandidateMemory, value: string) {
    updateDraft((current) => ({
      ...current,
      [field]: value
        .split(/[\n,]+/)
        .map((entry) => entry.trim())
        .filter(Boolean),
    }));
  }

  function updateJsonField(field: "workHistory" | "education" | "achievements", value: string) {
    if (field === "workHistory") {
      setWorkHistoryText(value);
    }

    if (field === "education") {
      setEducationText(value);
    }

    if (field === "achievements") {
      setAchievementsText(value);
    }

    try {
      const parsed = JSON.parse(value) as unknown;
      if (!Array.isArray(parsed)) {
        setJsonError(`${field} must be a JSON array.`);
        return;
      }

      setJsonError(null);
      updateDraft((current) => ({
        ...current,
        [field]: parsed,
      }));
    } catch {
      setJsonError(`${field} must be valid JSON.`);
    }
  }

  async function handleImportResume() {
    try {
      const response = await importResume.mutateAsync({
        file: selectedResumeFile ?? undefined,
        resumeText: selectedResumeFile ? undefined : draft?.resumeText ?? undefined,
        resumeVersion: draft?.resumeVersion ?? undefined,
      });
      setDraft(response);
      setSelectedResumeFile(null);
      setIsDirty(false);
      setSaveState("saved");
      if (response.importStatus === "incomplete") {
        toast({
          title: "Resume saved (incomplete text extraction)",
          description: response.importWarning ?? "No extractable text found in the uploaded file.",
          variant: "error",
        });
      } else {
        toast({
          title: "Resume imported",
          description: "Empty profile fields were populated from the resume. Review and verify imported facts before use.",
          variant: "success",
        });
      }
    } catch (error) {
      toast({
        title: "Resume import failed",
        description: getErrorMessage(error, "Could not import resume into Candidate Memory."),
        variant: "error",
      });
    }
  }

  async function handleVerifySection(section: "profile" | "compensation" | "notice" | "experience" | "relocation" | "resume") {
    try {
      const updated = await verifyFacts.mutateAsync({ sections: [section] });
      setDraft(updated);
      toast({
        title: "Fact verified",
        description: `Marked ${section} facts as verified.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Verification failed",
        description: getErrorMessage(error, "Could not verify fact."),
        variant: "error",
      });
    }
  }

  async function handleVerifyScreeningKey(question: string) {
    try {
      const updated = await verifyFacts.mutateAsync({ screeningKeys: [question] });
      setDraft(updated);
      toast({
        title: "Screening answer verified",
        description: `Confirmed "${question}".`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Verification failed",
        description: getErrorMessage(error, "Could not verify screening answer."),
        variant: "error",
      });
    }
  }

  async function handleDeleteScreeningKey(question: string) {
    try {
      const updated = await deleteScreeningAnswer.mutateAsync(question);
      setDraft(updated);
      toast({
        title: "Screening answer deleted",
        description: `Removed "${question}".`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Delete failed",
        description: getErrorMessage(error, "Could not delete screening answer."),
        variant: "error",
      });
    }
  }

  async function handleImportScreeningAnswers() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importJsonText);
    } catch {
      toast({
        variant: "error",
        title: "Invalid JSON",
        description: 'Provide valid JSON like {"screeningAnswers":[{"question":"...","answer":"..."}]}.',
      });
      return;
    }

    const items =
      parsed && typeof parsed === "object" && "screeningAnswers" in parsed && Array.isArray((parsed as { screeningAnswers: unknown }).screeningAnswers)
        ? (parsed as { screeningAnswers: Array<{ question: string; answer: string }> }).screeningAnswers
        : null;

    if (!items) {
      toast({
        variant: "error",
        title: "Invalid payload",
        description: 'JSON must include a "screeningAnswers" array of { question, answer } objects.',
      });
      return;
    }

    try {
      const result = await importScreeningAnswers.mutateAsync({ screeningAnswers: items });
      setImportResult(result);
      const refreshed = await candidateMemoryQuery.refetch();
      if (refreshed.data) {
        setDraft(refreshed.data);
      }
      toast({
        variant: "success",
        title: "Screening answers imported",
        description: `Added ${result.added}, updated ${result.updated}, skipped ${result.skipped.length}.`,
      });
    } catch (error) {
      toast({
        variant: "error",
        title: "Could not import screening answers",
        description: getErrorMessage(error, "Please check the JSON format and try again."),
      });
    }
  }

  async function handleExportScreeningAnswers() {
    const payload = {
      screeningAnswers: screeningEntries.map(([question, answer]) => ({ question, answer })),
    };
    const serialized = JSON.stringify(payload, null, 2);
    setImportJsonText(serialized);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(serialized);
      }
      toast({
        variant: "success",
        title: "Exported screening answers",
        description: `Formatted ${payload.screeningAnswers.length} answer(s) as JSON and copied to clipboard.`,
      });
    } catch {
      toast({
        variant: "info",
        title: "Exported screening answers",
        description: `Formatted ${payload.screeningAnswers.length} answer(s) in the Import JSON box.`,
      });
    }
  }

  async function handleSaveScreeningAnswer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!screeningQuestion.trim() || !screeningAnswer.trim()) {
      toast({
        title: "Missing fields",
        description: "Enter both question and answer before saving.",
        variant: "error",
      });
      return;
    }

    try {
      const response = await saveScreeningAnswer.mutateAsync({
        question: screeningQuestion,
        answer: screeningAnswer,
        overwrite: true,
      });

      setDraft((current) =>
        current
          ? {
              ...current,
              screeningAnswers: response.screeningAnswers,
              screeningAnswerMeta: response.screeningAnswerMeta ?? current.screeningAnswerMeta,
            }
          : current,
      );
      setScreeningQuestion("");
      setScreeningAnswer("");
      toast({
        title: "Screening answer saved",
        description: "Verified reusable answer saved to Candidate Memory.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save screening answer",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  if (candidateMemoryQuery.isLoading || !draft) {
    return <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading candidate memory...</div>;
  }

  if (candidateMemoryQuery.error) {
    return <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load candidate memory.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">Candidate Memory</div>
          <div className="text-sm text-muted-foreground">Single source of truth used by AI flows and future application agent workflows.</div>
        </div>
        <div className="text-xs text-muted-foreground">
          {saveState === "saving" ? "Autosaving..." : null}
          {saveState === "saved" ? "Saved" : null}
          {saveState === "error" ? "Save failed" : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Button key={tab} type="button" variant={activeTab === tab ? "default" : "outline"} size="sm" onClick={() => setActiveTab(tab)}>
            {tab}
          </Button>
        ))}
      </div>

      {activeTab === "Profile" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
            <span className="font-medium text-muted-foreground">Verification status:</span>
            {(
              [
                ["profile", "Profile", draft.factProvenance?.profileVerified],
                ["experience", "Experience", draft.factProvenance?.experienceVerified],
                ["notice", "Notice Period", draft.factProvenance?.noticeVerified],
                ["compensation", "Compensation", draft.factProvenance?.compensationVerified],
              ] as const
            ).map(([section, label, isVerified]) => (
              <span key={section} className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1">
                <span>
                  {label}: {isVerified ? "Verified" : "Unverified"}
                </span>
                {!isVerified ? (
                  <Button type="button" size="sm" variant="outline" className="h-5 px-1.5 text-[11px]" onClick={() => void handleVerifySection(section)} disabled={verifyFacts.isPending}>
                    Verify
                  </Button>
                ) : null}
              </span>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
          <Field label="Full Name" id="cm-full-name" value={draft.fullName ?? ""} onChange={(value) => updateTextField("fullName", value)} />
          <Field label="Email" id="cm-email" type="email" value={draft.email ?? ""} onChange={(value) => updateTextField("email", value)} />
          <Field label="Phone" id="cm-phone" value={draft.phone ?? ""} onChange={(value) => updateTextField("phone", value)} />
          <Field label="Location" id="cm-location" value={draft.location ?? ""} onChange={(value) => updateTextField("location", value)} />
          <Field label="LinkedIn URL" id="cm-linkedin" value={draft.linkedinUrl ?? ""} onChange={(value) => updateTextField("linkedinUrl", value)} />
          <Field label="GitHub URL" id="cm-github" value={draft.githubUrl ?? ""} onChange={(value) => updateTextField("githubUrl", value)} />
          <Field label="Portfolio URL" id="cm-portfolio" value={draft.portfolioUrl ?? ""} onChange={(value) => updateTextField("portfolioUrl", value)} />
          <Field label="Date of Birth" id="cm-dob" type="date" value={draft.dateOfBirth ?? ""} onChange={(value) => updateTextField("dateOfBirth", value)} />
          <Field label="Current Company" id="cm-company" value={draft.currentCompany ?? ""} onChange={(value) => updateTextField("currentCompany", value)} />
          <Field label="Current Designation" id="cm-designation" value={draft.currentDesignation ?? ""} onChange={(value) => updateTextField("currentDesignation", value)} />
          <Field label="Total Experience (months)" id="cm-exp-months" type="number" value={draft.totalExperienceMonths != null ? String(draft.totalExperienceMonths) : ""} onChange={(value) => updateNumberField("totalExperienceMonths", value)} />
          <Field label="Notice Period (days)" id="cm-notice" type="number" value={draft.noticePeriodDays != null ? String(draft.noticePeriodDays) : ""} onChange={(value) => updateNumberField("noticePeriodDays", value)} />
          <Field label="Current CTC" id="cm-current-ctc" type="number" value={draft.currentCTC != null ? String(draft.currentCTC) : ""} onChange={(value) => updateNumberField("currentCTC", value)} />
          <Field label="Expected CTC" id="cm-expected-ctc" type="number" value={draft.expectedCTC != null ? String(draft.expectedCTC) : ""} onChange={(value) => updateNumberField("expectedCTC", value)} />
          <div className="md:col-span-2 grid gap-2">
            <Label htmlFor="cm-summary">Professional Summary</Label>
            <Textarea id="cm-summary" className="min-h-28" value={draft.professionalSummary ?? ""} onChange={(event) => updateTextField("professionalSummary", event.target.value)} />
          </div>
          </div>
        </div>
      ) : null}

      {activeTab === "Experience" ? (
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="cm-work-history">Work History JSON</Label>
            <Textarea id="cm-work-history" className="min-h-44 font-mono text-xs" value={workHistoryText} onChange={(event) => updateJsonField("workHistory", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cm-education">Education JSON</Label>
            <Textarea id="cm-education" className="min-h-36 font-mono text-xs" value={educationText} onChange={(event) => updateJsonField("education", event.target.value)} />
          </div>
          {jsonError ? <div className="text-xs text-destructive">{jsonError}</div> : null}
        </div>
      ) : null}

      {activeTab === "Skills" ? (
        <div className="grid gap-3 md:grid-cols-2">
          <SkillsField label="Backend Skills" id="cm-backend-skills" values={draft.backendSkills} onChange={(value) => updateListField("backendSkills", value)} />
          <SkillsField label="Frontend Skills" id="cm-frontend-skills" values={draft.frontendSkills} onChange={(value) => updateListField("frontendSkills", value)} />
          <SkillsField label="Database Skills" id="cm-database-skills" values={draft.databaseSkills} onChange={(value) => updateListField("databaseSkills", value)} />
          <SkillsField label="Cloud Skills" id="cm-cloud-skills" values={draft.cloudSkills} onChange={(value) => updateListField("cloudSkills", value)} />
          <SkillsField label="DevOps Skills" id="cm-devops-skills" values={draft.devopsSkills} onChange={(value) => updateListField("devopsSkills", value)} />
          <SkillsField label="AI Skills" id="cm-ai-skills" values={draft.aiSkills} onChange={(value) => updateListField("aiSkills", value)} />
          <div className="md:col-span-2">
            <SkillsField label="Soft Skills" id="cm-soft-skills" values={draft.softSkills} onChange={(value) => updateListField("softSkills", value)} />
          </div>
        </div>
      ) : null}

      {activeTab === "Achievements" ? (
        <div className="grid gap-2">
          <Label htmlFor="cm-achievements">Achievements JSON</Label>
          <Textarea id="cm-achievements" className="min-h-44 font-mono text-xs" value={achievementsText} onChange={(event) => updateJsonField("achievements", event.target.value)} />
          {jsonError ? <div className="text-xs text-destructive">{jsonError}</div> : null}
        </div>
      ) : null}

      {activeTab === "Preferences" ? (
        <div className="grid gap-3 md:grid-cols-2">
          <SkillsField label="Preferred Locations" id="cm-preferred-locations" values={draft.preferredLocations} onChange={(value) => updateListField("preferredLocations", value)} />
          <SkillsField label="Preferred Roles" id="cm-preferred-roles" values={draft.preferredRoles} onChange={(value) => updateListField("preferredRoles", value)} />

          <BooleanSelect label="Allow Remote" id="cm-allow-remote" value={draft.allowRemote} onChange={(value) => updateBooleanField("allowRemote", value)} />
          <BooleanSelect label="Allow Hybrid" id="cm-allow-hybrid" value={draft.allowHybrid} onChange={(value) => updateBooleanField("allowHybrid", value)} />
          <BooleanSelect label="Allow Relocation" id="cm-allow-relocation" value={draft.allowRelocation} onChange={(value) => updateBooleanField("allowRelocation", value)} />
          <BooleanSelect label="Auto Generate Cover Letter" id="cm-auto-cover-letter" value={draft.autoGenerateCoverLetter} onChange={(value) => updateBooleanField("autoGenerateCoverLetter", value)} />
          <BooleanSelect label="Auto Generate Recruiter Message" id="cm-auto-recruiter-message" value={draft.autoGenerateRecruiterMessage} onChange={(value) => updateBooleanField("autoGenerateRecruiterMessage", value)} />
        </div>
      ) : null}

      {activeTab === "Screening Answers" ? (
        <div className="grid gap-4">
          <form className="grid gap-2" onSubmit={handleSaveScreeningAnswer}>
            <Label htmlFor="cm-screening-question">Question</Label>
            <Input id="cm-screening-question" value={screeningQuestion} onChange={(event) => setScreeningQuestion(event.target.value)} placeholder="Notice Period" />
            <Label htmlFor="cm-screening-answer">Answer</Label>
            <Textarea id="cm-screening-answer" className="min-h-24" value={screeningAnswer} onChange={(event) => setScreeningAnswer(event.target.value)} placeholder="30 days" />
            <div>
              <Button type="submit" disabled={saveScreeningAnswer.isPending}>
                {saveScreeningAnswer.isPending ? "Saving..." : "Save Screening Answer"}
              </Button>
            </div>
          </form>

          <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3">
            <Label htmlFor="cm-screening-import-json">Import JSON</Label>
            <Textarea
              id="cm-screening-import-json"
              className="min-h-32 font-mono text-xs"
              value={importJsonText}
              onChange={(event) => setImportJsonText(event.target.value)}
              placeholder='{"screeningAnswers":[{"question":"Notice period in days","answer":"30"}]}'
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void handleImportScreeningAnswers()} disabled={importScreeningAnswers.isPending || !importJsonText.trim()}>
                {importScreeningAnswers.isPending ? "Importing..." : "Import"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleExportScreeningAnswers()}>
                Export JSON
              </Button>
            </div>
            {importResult ? (
              <div className="rounded-md border border-border bg-background p-2 text-xs">
                <div className="font-medium">
                  Added: {importResult.added} · Updated: {importResult.updated} · Skipped: {importResult.skipped.length}
                </div>
                {importResult.skipped.length > 0 ? (
                  <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                    {importResult.skipped.map((entry, idx) => (
                      <li key={`${entry.question}-${idx}`}>
                        {entry.question || "(empty question)"}: {entry.reason}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="grid gap-2">
            <div className="text-sm font-medium">Existing Answers</div>
            {screeningEntries.length === 0 ? <div className="text-sm text-muted-foreground">No answers stored yet.</div> : null}
            {screeningEntries.map(([question, answer]) => {
              const meta = draft.screeningAnswerMeta?.[question];
              const isVerified = meta?.verified === true;
              return (
                <div key={question} className="rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-muted-foreground">
                      {question} ·{" "}
                      <span className={isVerified ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                        {isVerified ? `Verified (${meta?.source ?? "user"})` : `Unverified (${meta?.source ?? "legacy"})`}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {!isVerified ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => void handleVerifyScreeningKey(question)} disabled={verifyFacts.isPending}>
                          Verify
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="destructive" onClick={() => void handleDeleteScreeningKey(question)} disabled={deleteScreeningAnswer.isPending}>
                        Delete
                      </Button>
                    </div>
                  </div>
                  <Textarea
                    className="mt-2 min-h-20"
                    value={answer}
                    onChange={(event) => {
                      const value = event.target.value;
                      updateDraft((current) => ({
                        ...current,
                        screeningAnswers: {
                          ...current.screeningAnswers,
                          [question]: value,
                        },
                      }));
                    }}
                  />
                  {meta?.context ? (
                    <div className="mt-2 text-xs text-muted-foreground">
                      Captured from {meta.context.jobTitle || "Job"}
                      {meta.context.company ? ` at ${meta.context.company}` : ""}
                      {meta.context.capturedAt ? ` · ${meta.context.capturedAt.slice(0, 10)}` : ""}
                      {meta.context.jobUrl ? (
                        <>
                          {" "}
                          ·{" "}
                          <a href={meta.context.jobUrl} target="_blank" rel="noreferrer" className="underline">
                            Job link
                          </a>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                  {meta?.alternatives?.length ? (
                    <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
                      <div className="font-medium text-amber-700 dark:text-amber-300">
                        Flagged alternative answer(s) for review (verified answer kept):
                      </div>
                      <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                        {meta.alternatives.map((alt, idx) => (
                          <li key={`${alt.answer}-${idx}`}>
                            <span className="font-medium text-foreground">{alt.answer}</span> ({alt.source}
                            {alt.context?.company ? ` · ${alt.context.company}` : ""}
                            {alt.capturedAt ? ` · ${alt.capturedAt.slice(0, 10)}` : ""})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {activeTab === "Resume" ? (
        <div className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="cm-resume-file">Upload Resume (.pdf or .txt)</Label>
              <Input
                id="cm-resume-file"
                type="file"
                accept=".pdf,.txt"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setSelectedResumeFile(file);
                }}
              />
            </div>
            <Field label="Resume Version" id="cm-resume-version" value={draft.resumeVersion ?? ""} onChange={(value) => updateTextField("resumeVersion", value)} />
          </div>
          {draft.resumeFileId ? (
            <div className="text-xs text-muted-foreground">
              Stored Resume File ID: <span className="font-mono">{draft.resumeFileId}</span> ·{" "}
              {draft.factProvenance?.resumeVerified ? "Verified" : "Unverified"}
              {!draft.factProvenance?.resumeVerified ? (
                <Button type="button" size="sm" variant="outline" className="ml-2 h-6 px-2 text-xs" onClick={() => void handleVerifySection("resume")} disabled={verifyFacts.isPending}>
                  Verify Resume
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="cm-resume-text">Resume Text</Label>
            <Textarea id="cm-resume-text" className="min-h-56" value={draft.resumeText ?? ""} onChange={(event) => updateTextField("resumeText", event.target.value)} />
          </div>
          <div>
            <Button type="button" variant="outline" onClick={() => void handleImportResume()} disabled={importResume.isPending}>
              {importResume.isPending ? "Importing..." : selectedResumeFile ? "Upload & Import Resume" : "Import Resume Text"}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Upload a text-based PDF or TXT file (or paste resume text). Import only fills empty fields, never overwrites manual facts, and marks imported data unverified until you confirm it.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, id, value, onChange, type = "text" }: { label: string; id: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function SkillsField({ label, id, values, onChange }: { label: string; id: string; values: string[]; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} className="min-h-24" value={values.join(", ")} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function BooleanSelect({ label, id, value, onChange }: { label: string; id: string; value: boolean; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={String(value)} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">Yes</SelectItem>
          <SelectItem value="false">No</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function prettyJson(value: unknown) {
  try {
    return JSON.stringify(value ?? [], null, 2);
  } catch {
    return "[]";
  }
}

function toPayload(candidate: CandidateMemory): UpdateCandidateMemoryInput {
  return {
    fullName: candidate.fullName?.trim() || null,
    email: candidate.email?.trim() || null,
    phone: candidate.phone?.trim() || null,
    linkedinUrl: candidate.linkedinUrl?.trim() || null,
    githubUrl: candidate.githubUrl?.trim() || null,
    portfolioUrl: candidate.portfolioUrl?.trim() || null,
    location: candidate.location?.trim() || null,
    dateOfBirth: candidate.dateOfBirth?.trim() || null,
    currentCompany: candidate.currentCompany?.trim() || null,
    currentDesignation: candidate.currentDesignation?.trim() || null,
    totalExperienceMonths: candidate.totalExperienceMonths ?? null,
    noticePeriodDays: candidate.noticePeriodDays ?? null,
    currentCTC: candidate.currentCTC ?? null,
    expectedCTC: candidate.expectedCTC ?? null,
    preferredLocations: candidate.preferredLocations,
    preferredRoles: candidate.preferredRoles,
    professionalSummary: candidate.professionalSummary?.trim() || null,
    backendSkills: candidate.backendSkills,
    frontendSkills: candidate.frontendSkills,
    databaseSkills: candidate.databaseSkills,
    cloudSkills: candidate.cloudSkills,
    devopsSkills: candidate.devopsSkills,
    aiSkills: candidate.aiSkills,
    softSkills: candidate.softSkills,
    workHistory: candidate.workHistory,
    education: candidate.education,
    achievements: candidate.achievements,
    resumeFileId: candidate.resumeFileId?.trim() || null,
    resumeText: candidate.resumeText?.trim() || null,
    resumeVersion: candidate.resumeVersion?.trim() || null,
    screeningAnswers: candidate.screeningAnswers,
    allowRemote: candidate.allowRemote,
    allowHybrid: candidate.allowHybrid,
    allowRelocation: candidate.allowRelocation,
    autoGenerateCoverLetter: candidate.autoGenerateCoverLetter,
    autoGenerateRecruiterMessage: candidate.autoGenerateRecruiterMessage,
  };
}
