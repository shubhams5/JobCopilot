import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { apiRequest } from "../shared/api-client";
import type { ApplyFieldAnswer, AssistSessionView, JobPageMeta, MapFieldsResult, NormalizedField, ProgressStep, WidgetDock } from "../shared/types";
import {
  clampPosition,
  didDragExceedThreshold,
  dockPosition,
  getWidgetPrefs,
  nearestDock,
  saveWidgetPrefs,
} from "../shared/widget-prefs";
import { detectFormFieldsWithRetry, fillFormFields, auditEmptyRequiredFields, filterFieldsByFillScope, inaccessibleFrameCount, isFieldEmptyOnPage, watchFormChanges, type AssistFillScope } from "../form/detect-fill";
import { extractJobPageMeta, mapSiteToApplySource } from "../sites/detect";
import { dispatchKeyboardCommand, type CommandHandlerState } from "./command-dispatcher";

type Props = {
  job: JobPageMeta;
  onUserHide?: () => void | Promise<void>;
};

/** Review / fill one page at a time so long Lever forms stay usable. */
const REVIEW_BATCH_SIZE = 10;

type FitInsight = {
  fitScore?: number;
  recommendation?: string;
  summary?: string;
  strengths?: string[];
  missingSkills?: string[];
};

type AssistStage = "review" | "fill" | "verify" | "done";

type StoredAssistContext = {
  sessionId: string;
  assistStep: number;
  filledFieldIds: string[];
  showTrack: boolean;
  job?: JobPageMeta;
  lastPageUrl?: string;
  fields?: NormalizedField[];
  reviewMode?: boolean;
};

function assistContextKey(job: JobPageMeta) {
  return `jobcopilot:assist:${job.site}:${encodeURIComponent(job.company.trim().toLowerCase())}:${encodeURIComponent(job.title.trim().toLowerCase())}`;
}

function hasSubmissionSuccessSignal(): boolean {
  if (/application-(submitted|success)|thank[-_]?you|confirmation/i.test(location.href)) {
    return true;
  }

  const successPattern = /application (was )?(submitted|sent|received)|successfully applied|thank you for applying|your application has been received/i;
  return Array.from(document.querySelectorAll<HTMLElement>('[role="alert"], [role="status"], [class*="success" i], [class*="confirmation" i]')).some((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0 && successPattern.test(element.innerText || element.textContent || "");
  });
}

function confidenceFor(source: ApplyFieldAnswer["source"]): number {
  if (source === "memory" || source === "lexicon") return 0.92;
  if (source === "user") return 1;
  return 0.65;
}

function isSkippableField(field: NormalizedField): boolean {
  return field.type === "file";
}

function prioritizeFields(fields: NormalizedField[]): NormalizedField[] {
  const rank = (field: NormalizedField) => {
    if (/salary|ctc|compensation/i.test(field.label)) return 0;
    if (field.type === "radio" || /yes\s*\/\s*no/i.test(field.label)) return 1;
    if (/summary/i.test(field.label)) return 2;
    if (/cover\s*letter/i.test(field.label)) return 3;
    return 4;
  };
  return [...fields].sort((a, b) => rank(a) - rank(b));
}

function iconUrl(file: string) {
  try {
    if (!browser?.runtime?.id) return "";
    const getURL = browser.runtime.getURL as (path: string) => string;
    return getURL(`/icons/${file}`);
  } catch {
    return "";
  }
}

/** Widget-only label cleanup — does not change detection. */
function displayLabel(raw: string): string {
  let text = raw.replace(/\s+/g, " ").trim();
  text = text.replace(/^(optional|required)[:\s-]*/i, "");
  text = text.replace(/\s*\*\s*$/, "");
  // Soft-truncate extreme DOM soup while keeping a readable start.
  if (text.length > 120) {
    text = `${text.slice(0, 117).trim()}…`;
  }
  return text || raw;
}

function sourceLabel(answer: ApplyFieldAnswer): string {
  if (!answer.value?.trim()) return "Missing";
  if (answer.resolutionSource === "verified_memory" || (answer.verified && answer.source !== "ai")) return "Verified";
  if (answer.source === "ai" || answer.resolutionSource === "ai_draft") return "AI draft";
  if (answer.source === "user" || answer.resolutionSource === "user") return "You";
  return "Candidate fact";
}

function confidenceBand(confidence: number | undefined): {
  percent: number;
  label: string;
  tone: "high" | "good" | "review";
} {
  const percent = Math.round((confidence ?? 0.5) * 100);
  if (percent >= 90) {
    return { percent, label: "High confidence", tone: "high" };
  }
  if (percent >= 70) {
    return { percent, label: "Good confidence", tone: "good" };
  }
  return { percent, label: "Review carefully", tone: "review" };
}

function ProgressList({ steps }: { steps: ProgressStep[] }) {
  return (
    <ul className="jc-progress">
      {steps.map((step) => (
        <li key={step.id} data-status={step.status}>
          {step.status === "done" ? "✓" : step.status === "waiting" ? "…" : step.status === "error" ? "!" : "○"} {step.label}
        </li>
      ))}
    </ul>
  );
}

function StatusSummary({ lines, waiting }: { lines: string[]; waiting?: string | null }) {
  if (!lines.length && !waiting) return null;
  return (
    <div className="jc-status-summary" aria-live="polite">
      {lines.map((line) => (
        <p key={line} className="jc-status-line is-done">
          ✓ {line}
        </p>
      ))}
      {waiting ? <p className="jc-status-line is-waiting">● {waiting}</p> : null}
    </div>
  );
}

function StageStrip({ stage }: { stage: AssistStage }) {
  const stages: AssistStage[] = ["review", "fill", "verify", "done"];
  const labels: Record<AssistStage, string> = {
    review: "Review",
    fill: "Fill",
    verify: "Verify",
    done: "Done",
  };
  const activeIndex = stages.indexOf(stage);
  return (
    <nav className="jc-stages" aria-label="Assist progress">
      {stages.map((id, index) => (
        <span key={id} className={index === activeIndex ? "jc-stage is-active" : index < activeIndex ? "jc-stage is-done" : "jc-stage"}>
          {labels[id]}
          {index < stages.length - 1 ? (
            <span className="jc-stage-sep" aria-hidden="true">
              →
            </span>
          ) : null}
        </span>
      ))}
    </nav>
  );
}

function FitScoreCard({ insight }: { insight: FitInsight }) {
  const score = insight.fitScore;
  const strengths = insight.strengths?.filter(Boolean) ?? [];
  const missing = insight.missingSkills?.filter(Boolean) ?? [];
  if (score == null && !insight.recommendation && !strengths.length && !missing.length) {
    return null;
  }
  return (
    <div className="jc-fit-card" role="status">
      {score != null ? <p className="jc-fit-score">{score}% MATCH</p> : null}
      {insight.recommendation ? <p className="jc-fit-rec">{insight.recommendation}</p> : null}
      {strengths.length ? (
        <p className="jc-fit-skills">
          {strengths.slice(0, 6).map((skill) => (
            <span key={skill} className="jc-fit-chip is-ok">
              ✓ {skill}
            </span>
          ))}
        </p>
      ) : null}
      {missing.length ? (
        <p className="jc-fit-skills">
          {missing.slice(0, 4).map((skill) => (
            <span key={skill} className="jc-fit-chip is-warn">
              ⚠ {skill}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

export function JobCopilotWidget({ job: initialJob, onUserHide }: Props) {
  const [job, setJob] = useState(initialJob);
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [dock, setDock] = useState<WidgetDock>("bottom-left");
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [prefsReady, setPrefsReady] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    dragged: boolean;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [fields, setFields] = useState<NormalizedField[]>([]);
  const [answers, setAnswers] = useState<ApplyFieldAnswer[]>([]);
  const [coverLetter, setCoverLetter] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [batchOffset, setBatchOffset] = useState(0);
  const [filledFieldIds, setFilledFieldIds] = useState<string[]>([]);
  const [fillScope, setFillScope] = useState<AssistFillScope>("unfilled");
  const [showTrack, setShowTrack] = useState(false);
  const [manualConfirmationAvailable, setManualConfirmationAvailable] = useState(false);
  const [fitInsight, setFitInsight] = useState<FitInsight | null>(null);
  const [resumeVersion, setResumeVersion] = useState<string | null>(null);
  const [formChanged, setFormChanged] = useState(false);
  const [fillAllArmed, setFillAllArmed] = useState(false);
  const [manualFrames, setManualFrames] = useState(0);
  const [fillReport, setFillReport] = useState<{ filled: string[]; failed: string[]; skippedFiles: string[] } | null>(null);
  const [assistActive, setAssistActive] = useState(false);
  const [assistStep, setAssistStep] = useState(0);
  const [restoringAssist, setRestoringAssist] = useState(true);
  const [activeStorageKey, setActiveStorageKey] = useState<string | null>(null);
  const storageKey = assistContextKey(job);
  const logo = useMemo(() => iconUrl("icon-48.png"), []);

  useEffect(() => {
    let cancelled = false;
    setRestoringAssist(true);
    setSessionId(null);
    setAssistStep(0);
    setFilledFieldIds([]);
    setShowTrack(false);
    setManualConfirmationAvailable(false);
    setAnswers([]);
    setCoverLetter("");
    setAssistActive(false);
    setActiveStorageKey(null);

    void (async () => {
      try {
        const stored = await browser.storage.local.get(storageKey);
        let contextKey = storageKey;
        let context = stored[storageKey] as StoredAssistContext | undefined;
        if (!context?.sessionId && document.referrer) {
          const allStored = await browser.storage.local.get(null);
          const matches = Object.entries(allStored).filter(([key, value]) => key.startsWith("jobcopilot:assist:") && (value as StoredAssistContext | undefined)?.sessionId && (value as StoredAssistContext).lastPageUrl === document.referrer);
          if (matches.length === 1) {
            [contextKey, context] = matches[0] as [string, StoredAssistContext];
          }
        }
        if (!context?.sessionId) return;

        const session = await apiRequest<AssistSessionView>(`/extension/assist-sessions/${context.sessionId}`);
        if (cancelled) return;

        const samePage = context.lastPageUrl === location.href;
        setActiveStorageKey(contextKey);
        setSessionId(context.sessionId);
        setAssistStep(context.assistStep ?? 0);
        setFilledFieldIds(context.filledFieldIds ?? []);
        setShowTrack(context.showTrack ?? false);
        setFields(samePage ? (context.fields ?? []) : []);
        setAnswers(samePage ? (session.answers ?? []) : []);
        setReviewMode(samePage && Boolean(context.reviewMode));
        setCoverLetter(session.coverLetter ?? "");
        setSteps(session.progress ?? []);
        setAssistActive(true);
      } catch {
        if (!cancelled) {
          setError("Could not restore the saved application assist session.");
        }
      } finally {
        if (!cancelled) setRestoringAssist(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  useEffect(() => watchFormChanges(() => setFormChanged(true)), []);
  useEffect(() => setFillAllArmed(false), [fillScope]);

  useEffect(() => {
    let cancelled = false;
    void getWidgetPrefs().then((prefs) => {
      if (cancelled) return;
      setMinimized(prefs.minimized);
      setDock(prefs.dock);
      setOpen(!prefs.minimized);
      const size = { width: prefs.minimized ? 56 : 380, height: prefs.minimized ? 56 : 420 };
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const docked = dockPosition(prefs.dock, size, viewport);
      const next = prefs.position
        ? clampPosition(prefs.position.x, prefs.position.y, size, viewport)
        : docked ?? clampPosition(16, viewport.height - size.height - 16, size, viewport);
      setPosition(next);
      setPrefsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onCommand = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string }>).detail;
      if (detail?.type === "EXPAND") {
        setMinimized(false);
        setOpen(true);
        void saveWidgetPrefs({ minimized: false });
        return;
      }
      if (detail?.type === "SHOW") {
        setMinimized(false);
        setOpen(false);
        void saveWidgetPrefs({ minimized: true });
        return;
      }
      if (detail?.type === "MINIMIZE") {
        setOpen(false);
        setMinimized(true);
        void saveWidgetPrefs({ minimized: true });
      }
    };
    window.addEventListener("jobcopilot:widget-command", onCommand);
    return () => window.removeEventListener("jobcopilot:widget-command", onCommand);
  }, []);

  const measureSize = useCallback(() => {
    const node = rootRef.current;
    if (!node) {
      return { width: minimized ? 56 : 380, height: minimized ? 56 : 420 };
    }
    const rect = node.getBoundingClientRect();
    return {
      width: Math.max(rect.width, minimized ? 52 : 280),
      height: Math.max(rect.height, minimized ? 52 : 120),
    };
  }, [minimized]);

  const persistChrome = useCallback(
    async (next: { position?: { x: number; y: number }; minimized?: boolean; dock?: WidgetDock }) => {
      if (next.position) setPosition(next.position);
      if (next.minimized != null) setMinimized(next.minimized);
      if (next.dock) setDock(next.dock);
      await saveWidgetPrefs({
        position: next.position,
        minimized: next.minimized,
        dock: next.dock,
      });
    },
    [],
  );

  useEffect(() => {
    if (!prefsReady || !position) return;
    const onResize = () => {
      const size = measureSize();
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const docked = dock !== "none" ? dockPosition(dock, size, viewport) : null;
      const next = clampPosition((docked ?? position).x, (docked ?? position).y, size, viewport);
      setPosition(next);
      void saveWidgetPrefs({ position: next });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [prefsReady, position, dock, measureSize]);

  const onDragPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const size = measureSize();
    const current =
      position ??
      clampPosition(16, window.innerHeight - size.height - 16, size, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: current.x,
      originY: current.y,
      dragged: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onDragPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!didDragExceedThreshold({ x: drag.startX, y: drag.startY }, { x: event.clientX, y: event.clientY })) {
      return;
    }
    drag.dragged = true;
    const size = measureSize();
    const next = clampPosition(
      drag.originX + (event.clientX - drag.startX),
      drag.originY + (event.clientY - drag.startY),
      size,
      { width: window.innerWidth, height: window.innerHeight },
    );
    setPosition(next);
    setDock("none");
  };

  const onDragPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // already released
    }
    if (!drag.dragged || !position) return;
    const size = measureSize();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const nextDock = nearestDock(position, size, viewport);
    const docked = nextDock === "none" ? position : dockPosition(nextDock, size, viewport) ?? position;
    void persistChrome({ position: docked, dock: nextDock });
  };

  const hideWidget = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void onUserHide?.();
  };

  const minimizeWidget = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    void persistChrome({ minimized: true });
  };

  const mappableFields = useMemo(() => fields.filter((field) => !isSkippableField(field)), [fields]);

  const answeredIds = useMemo(() => new Set(answers.map((answer) => answer.fieldId)), [answers]);

  const unansweredFields = useMemo(() => mappableFields.filter((field) => !answeredIds.has(field.id)), [mappableFields, answeredIds]);

  const currentBatch = useMemo(() => answers.slice(batchOffset, batchOffset + REVIEW_BATCH_SIZE), [answers, batchOffset]);

  const remainingAfterBatch = Math.max(0, answers.length - (batchOffset + currentBatch.length));
  const hasMoreToMap = unansweredFields.length > 0;
  const hasMoreToFill = remainingAfterBatch > 0 || answers.some((answer, index) => index >= batchOffset + currentBatch.length && !filledFieldIds.includes(answer.fieldId));

  const needsReviewCount = useMemo(
    () =>
      answers.filter((answer) => {
        if (!answer.value?.trim() || answer.requiresReview || answer.source === "ai") return true;
        const pct = Math.round((answer.confidence ?? 0.5) * 100);
        return pct < 70;
      }).length,
    [answers],
  );
  const questionCount = useMemo(
    () => fields.filter((field) => field.type === "radio" || field.type === "select" || /\?|experience|notice|ctc|salary|relocat/i.test(field.label)).length,
    [fields],
  );

  const assistStage: AssistStage = useMemo(() => {
    const byId = new Map(steps.map((s) => [s.id, s]));
    if (byId.get("submit")?.status === "waiting" || byId.get("audit")?.status === "done") {
      if (!hasMoreToFill && !hasMoreToMap && filledFieldIds.length > 0) {
        return "done";
      }
    }
    if (byId.get("audit")?.status === "waiting" || byId.get("fill")?.status === "done") {
      return "verify";
    }
    if (byId.get("fill")?.status === "pending" || byId.get("fill")?.status === "done") {
      return "fill";
    }
    if (reviewMode) return "review";
    return "review";
  }, [steps, reviewMode, hasMoreToFill, hasMoreToMap, filledFieldIds.length]);

  const statusLines = useMemo(() => {
    const lines: string[] = [];
    const byId = new Map(steps.map((s) => [s.id, s]));
    if (byId.get("detect")?.status === "done") {
      lines.push(mappableFields.length ? `Form detected · ${mappableFields.length} fields` : "Form detected");
    }
    if (byId.get("map")?.status === "done" && answers.length) {
      const aiCount = answers.filter((a) => a.source === "ai").length;
      lines.push(`${answers.length}/${mappableFields.length || answers.length} fields mapped`);
      if (aiCount > 0) {
        lines.push(`${aiCount} AI suggestion${aiCount === 1 ? "" : "s"} ready`);
      }
    }
    if (byId.get("fill")?.status === "done") {
      lines.push(`Filled ${filledFieldIds.length} field${filledFieldIds.length === 1 ? "" : "s"}`);
    }
    return lines;
  }, [steps, mappableFields.length, answers, filledFieldIds.length]);

  const statusWaiting = useMemo(() => {
    if (busy) return null;
    const byId = new Map(steps.map((s) => [s.id, s]));
    if (reviewMode && byId.get("review")?.status === "waiting") {
      return "Waiting for your review";
    }
    if (byId.get("audit")?.status === "waiting") {
      return "Verify empty required fields";
    }
    if (byId.get("submit")?.status === "waiting") {
      return "Submit on the site yourself";
    }
    return null;
  }, [steps, reviewMode, busy]);

  const refreshJob = useCallback(() => {
    const latest = extractJobPageMeta();
    if (latest) {
      setJob(latest);
      return latest;
    }
    return job;
  }, [job]);

  const updateStep = useCallback((id: string, status: ProgressStep["status"], label?: string) => {
    setSteps((current) => {
      const existing = current.find((s) => s.id === id);
      if (!existing) {
        return [...current, { id, label: label || id, status }];
      }
      return current.map((s) => (s.id === id ? { ...s, status, label: label || s.label } : s));
    });
  }, []);

  const run = useCallback(async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setError(null);
    setResult(null);
    try {
      const message = await fn();
      setResult(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, []);

  const analyze = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("analyze", async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        summary?: string;
        strengths?: string[];
        missingSkills?: string[];
      }>("/extension/analyze", {
        body: {
          jobTitle: current.title,
          companyName: current.company,
          jobDescription: current.description || `${current.title} at ${current.company}`,
          source: current.sourceLabel,
        },
      });
      setFitInsight({
        fitScore: data.fitScore,
        recommendation: data.recommendation,
        summary: data.summary,
        strengths: data.strengths,
        missingSkills: data.missingSkills,
      });
      return `Analyzed · Fit ${data.fitScore ?? "—"}`;
    });
  };

  const fitScore = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("fit", async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        missingSkills?: string[];
        strengths?: string[];
      }>("/extension/fit-score", {
        body: {
          jobTitle: current.title,
          companyName: current.company,
          jobDescription: current.description || `${current.title} at ${current.company}`,
          source: current.sourceLabel,
        },
      });
      setFitInsight({
        fitScore: data.fitScore,
        recommendation: data.recommendation,
        strengths: data.strengths,
        missingSkills: data.missingSkills,
      });
      return `Fit score ${data.fitScore ?? "—"}`;
    });
  };

  const summarize = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("summary", async () => {
      const data = await apiRequest<{ summary: string }>("/extension/summarize", {
        body: {
          description: current.description || `${current.title} at ${current.company}`,
        },
      });
      return data.summary;
    });
  };

  const saveJob = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("save", async () => {
      const data = await apiRequest<{ id: string }>("/extension/save-job", {
        body: {
          title: current.title,
          company: current.company,
          url: current.url,
          location: current.location,
          description: current.description,
          site: current.site,
        },
      });
      return `Saved job lead ${data.id}`;
    });
  };

  const recordApplication = async (current: JobPageMeta) => {
    const contextKey = activeStorageKey ?? assistContextKey(current);
    const stored = await browser.storage.local.get(contextKey);
    const context = stored[contextKey] as StoredAssistContext | undefined;
    const confirmedJob = context?.job ?? current;
    const data = await apiRequest<{ id: string }>("/extension/track", {
      body: {
        company: confirmedJob.company,
        role: confirmedJob.title,
        jobLink: confirmedJob.url,
        status: "Applied",
        notes: "Application submission confirmed from JobCopilot extension",
        portal: confirmedJob.site,
        resumeVersion: resumeVersion ?? undefined,
        appliedOn: new Date().toISOString().slice(0, 10),
      },
    });
    await browser.storage.local.remove(contextKey);
    setShowTrack(false);
    setManualConfirmationAvailable(false);
    setSessionId(null);
    setActiveStorageKey(null);
    setAssistActive(false);
    return `Application tracked (${data.id})`;
  };

  const verifySubmission = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("verify", async () => {
      if (!hasSubmissionSuccessSignal()) {
        setManualConfirmationAvailable(true);
        return "No submission confirmation detected. Confirm manually only if you submitted successfully.";
      }
      return recordApplication(current);
    });
  };

  const confirmSubmissionManually = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("track", () => recordApplication(current));
  };

  const assistApply = (event: Pick<MouseEvent, "preventDefault" | "stopPropagation">) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run("assist", async () => {
      const currentStorageKey = activeStorageKey ?? assistContextKey(current);
      const stored = await browser.storage.local.get(currentStorageKey);
      const storedContext = stored[currentStorageKey] as StoredAssistContext | undefined;
      let activeSessionId = sessionId ?? storedContext?.sessionId ?? null;
      const isNewSession = !activeSessionId;
      const pageStep = isNewSession ? 0 : Math.max(assistStep, storedContext?.assistStep ?? 0) + 1;

      setAssistActive(true);
      setReviewMode(false);
      setBatchOffset(0);
      setAnswers([]);
      setFields([]);
      if (isNewSession) {
        setFilledFieldIds([]);
        setShowTrack(false);
        setManualConfirmationAvailable(false);
        setSteps([
          { id: "session", label: "Assist session started", status: "pending" },
          { id: "detect", label: "Detect application form", status: "pending" },
          {
            id: "map",
            label: "Map answers from Candidate Memory / AI",
            status: "pending",
          },
          { id: "review", label: "Waiting for review…", status: "waiting" },
        ]);
      }

      if (!activeSessionId) {
        const session = await apiRequest<AssistSessionView>("/extension/assist-sessions", {
          body: {
            source: mapSiteToApplySource(current.site),
            jobUrl: current.url,
            jobTitle: current.title,
            companyName: current.company,
            jobDescription: current.description,
          },
        });
        activeSessionId = session.id;
      }

      setSessionId(activeSessionId);
      setActiveStorageKey(currentStorageKey);
      setAssistStep(pageStep);
      await browser.storage.local.set({
        [currentStorageKey]: {
          sessionId: activeSessionId,
          assistStep: pageStep,
          filledFieldIds: isNewSession ? [] : (storedContext?.filledFieldIds ?? filledFieldIds),
          showTrack: isNewSession ? false : (storedContext?.showTrack ?? showTrack),
          job: storedContext?.job ?? current,
          lastPageUrl: location.href,
          fields: [],
          reviewMode: false,
        } satisfies StoredAssistContext,
      });
      updateStep("session", "done", "Assist session started");

      updateStep("detect", "pending", "Detecting form fields…");
      const detectStarted = Date.now();
      const detected = await detectFormFieldsWithRetry(6, 200);
      console.log(`[ApplyAssist] form detection: ${Date.now() - detectStarted}ms (fields=${detected.length})`);
      const scoped = filterFieldsByFillScope(detected, fillScope).map((field) => ({ ...field, id: `step-${pageStep}-${field.id}` }));
      setFields(scoped);
      await browser.storage.local.set({
        [currentStorageKey]: {
          ...storedContext,
          sessionId: activeSessionId,
          assistStep: pageStep,
          filledFieldIds: isNewSession ? [] : (storedContext?.filledFieldIds ?? filledFieldIds),
          showTrack: isNewSession ? false : (storedContext?.showTrack ?? showTrack),
          job: storedContext?.job ?? current,
          lastPageUrl: location.href,
          fields: scoped,
          reviewMode: false,
        } satisfies StoredAssistContext,
      });
      updateStep("detect", scoped.length || detected.length ? "done" : "error", fillScope === "unfilled" ? `Detected ${detected.length} fields · ${scoped.length} still empty` : `Detected ${detected.length} fields (fill all)`);
      if (!detected.length) {
        throw new Error("No application form fields detected. Open the apply form, then click Assist Apply again. JobCopilot never clicks Apply/Submit.");
      }
      if (!scoped.length) {
        throw new Error("All detected fields already look filled. Switch to “Fill all” if you want to overwrite site autofill.");
      }

      const mappable = prioritizeFields(scoped.filter((field) => !isSkippableField(field)));
      if (!mappable.length) {
        throw new Error(fillScope === "unfilled" ? "No empty mappable fields left (resume/file/cover skipped). Try Fill all, or Map remaining after opening more questions." : "No mappable fields found.");
      }
      updateStep("map", "pending", `Mapping all ${mappable.length} fields…`);
      const mapStarted = Date.now();
      const mapped = await apiRequest<MapFieldsResult>(`/extension/assist-sessions/${activeSessionId}/fields`, { body: { fields: mappable } });
      console.log(`[ApplyAssist] field mapping (API): ${Date.now() - mapStarted}ms (answers=${mapped.answers.length})`);

      const withConfidence: ApplyFieldAnswer[] = mapped.answers.map((a) => ({
        ...a,
        confidence: a.confidence ?? confidenceFor(a.source),
      }));
      setAnswers(withConfidence);
      setResumeVersion(mapped.resumeVersion ?? null);
      setManualFrames(inaccessibleFrameCount());
      setFormChanged(false);
      setCoverLetter(mapped.coverLetter ?? "");
      setBatchOffset(0);
      await browser.storage.local.set({
        [currentStorageKey]: {
          sessionId: activeSessionId,
          assistStep: pageStep,
          filledFieldIds: isNewSession ? [] : (storedContext?.filledFieldIds ?? filledFieldIds),
          showTrack: isNewSession ? false : (storedContext?.showTrack ?? showTrack),
          job: storedContext?.job ?? current,
          lastPageUrl: location.href,
          fields: scoped,
          reviewMode: true,
        } satisfies StoredAssistContext,
      });
      updateStep("map", "done", `Mapped ${withConfidence.length} of ${mappable.length} fields`);
      updateStep("review", "waiting", "Waiting for review…");
      setReviewMode(true);
      return `Mapped ${withConfidence.length} answers. Review, then fill — nothing is submitted.`;
    });
  };

  const mapNextBatch = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void run("map-next", async () => {
      if (!sessionId) throw new Error("No assist session");
      const nextFields = prioritizeFields(unansweredFields.filter((field) => fillScope === "all" || isFieldEmptyOnPage(field)));
      if (!nextFields.length) {
        throw new Error(fillScope === "unfilled" ? "No remaining empty fields to map. Switch to Fill all to overwrite autofilled fields." : "No remaining fields to map.");
      }

      updateStep("map", "pending", `Mapping ${nextFields.length} remaining fields…`);
      const mapStarted = Date.now();
      const mapped = await apiRequest<MapFieldsResult>("/extension/map-fields", {
        body: { fields: nextFields },
      });
      console.log(`[ApplyAssist] remap: ${Date.now() - mapStarted}ms (fields=${nextFields.length})`);

      const incoming: ApplyFieldAnswer[] = mapped.answers.map((a) => ({
        ...a,
        confidence: a.confidence ?? confidenceFor(a.source),
      }));

      let mergedAnswers: ApplyFieldAnswer[] = [];
      setAnswers((current) => {
        const byId = new Map(current.map((row) => [row.fieldId, row]));
        for (const row of incoming) {
          byId.set(row.fieldId, row);
        }
        mergedAnswers = Array.from(byId.values());
        return mergedAnswers;
      });

      const firstNew = mergedAnswers.findIndex((row) => incoming.some((item) => item.fieldId === row.fieldId));
      setBatchOffset(firstNew >= 0 ? firstNew : Math.max(0, mergedAnswers.length - REVIEW_BATCH_SIZE));

      if (mapped.coverLetter) {
        setCoverLetter(mapped.coverLetter);
      }

      updateStep("map", "done", `Mapped +${incoming.length} · ${mergedAnswers.length} total answers`);
      updateStep("review", "waiting", "Waiting for review…");
      setReviewMode(true);
      return `Mapped ${incoming.length} more answers. Review, then fill.`;
    });
  };

  const confirmFill = (event: Pick<MouseEvent, "preventDefault" | "stopPropagation">) => {
    event.preventDefault();
    event.stopPropagation();
    void run("fill", async () => {
      if (!sessionId) throw new Error("No assist session");
      const batch = answers.slice(batchOffset, batchOffset + REVIEW_BATCH_SIZE);
      if (!batch.length) {
        throw new Error("No answers to fill.");
      }

      if (fillScope === "all" && !fillAllArmed) {
        setFillAllArmed(true);
        return "Fill all overwrites existing values. Click Fill again to confirm.";
      }
      setFillAllArmed(false);

      updateStep("review", "done", "Review confirmed");
      updateStep("fill", "pending", `Filling ${batch.length} fields…`);

      const confirmed = await apiRequest<{ conflicts?: Array<{ question: string; existing: string }> }>(`/extension/assist-sessions/${sessionId}/confirm-fill`, {
        body: {
          answers: batch.filter((answer) => answer.value.trim()),
          coverLetter: coverLetter || undefined,
          overwriteConflicts: fillAllArmed,
        },
      });

      const coverField = fields.find((f) => /cover\s*letter/i.test(f.label + (f.name ?? "")));
      const payload = batch
        .map((a) => {
          const field = fields.find((f) => f.id === a.fieldId);
          return {
            fieldId: a.fieldId,
            selector: field?.selector,
            value: a.value,
            field,
          };
        })
        .filter((row) => row.value.trim())
        .filter((row) => {
          if (fillScope === "all" || !row.field) return true;
          return isFieldEmptyOnPage(row.field);
        })
        .map(({ fieldId, selector, value }) => ({ fieldId, selector, value }));

      if (coverLetter && coverField && batchOffset === 0) {
        if (fillScope === "all" || isFieldEmptyOnPage(coverField)) {
          payload.push({
            fieldId: coverField.id,
            selector: coverField.selector,
            value: coverLetter,
          });
        }
      }

      if (!payload.length) {
        updateStep("fill", "done", "Nothing to fill — fields already have values on the page");
        return "Skipped fill: those fields are already filled (unfilled-only mode). Switch to Fill all to overwrite.";
      }

      const fillStarted = Date.now();
      const { filled, filledFieldIds: successfulFieldIds, skippedFiles, failed, stats } = await fillFormFields(payload, fields);
      const detectedFileLabels = fields.filter((field) => field.type === "file").map((field) => field.label);
      const allSkippedFiles = [...new Set([...skippedFiles, ...detectedFileLabels])];
      setFillReport({ filled, failed, skippedFiles: allSkippedFiles });
      console.log(`[ApplyAssist] browser filling: ${Date.now() - fillStarted}ms (filled=${filled.length} text=${stats.text} location=${stats.location} fallbackChars=${stats.fallbackChars})`);
      const currentStorageKey = activeStorageKey ?? storageKey;
      const stored = await browser.storage.local.get(currentStorageKey);
      const storedContext = stored[currentStorageKey] as StoredAssistContext | undefined;
      const nextFilledFieldIds = [...new Set([...(storedContext?.filledFieldIds ?? filledFieldIds), ...successfulFieldIds])];
      setFilledFieldIds(nextFilledFieldIds);
      setShowTrack(true);
      await browser.storage.local.set({
        [currentStorageKey]: {
          sessionId,
          assistStep,
          filledFieldIds: nextFilledFieldIds,
          showTrack: true,
          job: storedContext?.job ?? job,
          lastPageUrl: location.href,
          fields,
          reviewMode: true,
        } satisfies StoredAssistContext,
      });

      updateStep("fill", failed.length ? "error" : "done", `Filled ${filled.length} fields` + (failed.length ? ` · ${failed.length} did not stick` : "") + (allSkippedFiles.length ? ` · manual upload required (${allSkippedFiles.length})` : ""));
      if (allSkippedFiles.length) {
        updateStep("resume", "waiting", `Manual upload required: ${allSkippedFiles.slice(0, 3).join(", ")}`);
      } else {
        updateStep("resume", "done", "No file uploads detected on this step");
      }

      const emptyRequired = auditEmptyRequiredFields(fields);
      if (emptyRequired.length) {
        updateStep(
          "audit",
          "waiting",
          `Still empty on page: ${emptyRequired
            .slice(0, 6)
            .map((item) => item.label)
            .join(" · ")}${emptyRequired.length > 6 ? "…" : ""}`,
        );
      } else {
        updateStep("audit", "done", "No empty required fields detected");
      }

      const moreAnswers = answers.length > batchOffset + REVIEW_BATCH_SIZE;
      const moreUnmapped = mappableFields.filter((field) => !answers.some((a) => a.fieldId === field.id) && !batch.some((a) => a.fieldId === field.id)).length > 0;

      if (moreAnswers || moreUnmapped) {
        updateStep("next", "waiting", moreUnmapped ? "More fields on this step — Map remaining, or Assist next step after opening the next accordion/modal" : "More answers left — Next fields, or Assist next step for a new form page");
      } else {
        updateStep("submit", "waiting", "Never auto-submit — click Apply on the site yourself (or Assist next step if another form page opens)");
      }

      const auditLine = emptyRequired.length ? `\nStill empty required: ${emptyRequired.map((item) => item.label).join(", ")}` : "\nNo empty required fields detected.";
      const failLine = failed.length ? `\nDid not stick: ${failed.join(", ")}` : "";

      const conflictLine = confirmed.conflicts?.length ? `\nStored answer conflicts (page still uses your review): ${confirmed.conflicts.map((item) => item.question).join(", ")}` : "";
      return moreAnswers || moreUnmapped ? `Filled ${filled.length} fields. Continue with Next fields${moreUnmapped ? " or Map remaining" : ""}.${failLine}${auditLine}${conflictLine}` : `Filled ${filled.length} fields. Submit the form yourself when ready.${failLine}${auditLine}${conflictLine}`;
    });
  };

  const commandHandlersRef = useRef<CommandHandlerState>({
    busy,
    restoringAssist,
    reviewMode,
    openPanel: () => {
      setMinimized(false);
      setOpen(true);
    },
    assistApply,
    confirmFill,
  });

  commandHandlersRef.current = {
    busy,
    restoringAssist,
    reviewMode,
    openPanel: () => {
      setMinimized(false);
      setOpen(true);
    },
    assistApply,
    confirmFill,
  };

  useEffect(() => {
    const onRuntimeMessage = (message: unknown) => {
      if (!message || typeof message !== "object") {
        return;
      }
      const typed = message as { type?: string; command?: string };
      if (typed.type !== "JC_COMMAND" || typeof typed.command !== "string") {
        return;
      }
      dispatchKeyboardCommand(typed.command, commandHandlersRef.current);
    };
    browser.runtime.onMessage.addListener(onRuntimeMessage);
    return () => {
      browser.runtime.onMessage.removeListener(onRuntimeMessage);
    };
  }, []);

  const fillNextBatch = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const nextOffset = batchOffset + REVIEW_BATCH_SIZE;
    if (nextOffset >= answers.length) {
      if (unansweredFields.length > 0) {
        mapNextBatch(event);
        return;
      }
      setResult("All mapped answers have been reviewed. Submit on the site yourself.");
      return;
    }
    setBatchOffset(nextOffset);
    updateStep("review", "waiting", `Reviewing fields ${nextOffset + 1}–${Math.min(nextOffset + REVIEW_BATCH_SIZE, answers.length)}`);
    setResult(`Showing next ${Math.min(REVIEW_BATCH_SIZE, answers.length - nextOffset)} answers. Review, then fill.`);
  };

  const coverHasContent = coverLetter.trim().length > 0;
  const showSecondaryGrid = !reviewMode;

  const rootStyle =
    position != null
      ? ({
          left: `${position.x}px`,
          top: `${position.y}px`,
          right: "auto",
          bottom: "auto",
        } as const)
      : undefined;

  return (
    <div
      ref={rootRef}
      className={open ? "jc-root is-expanded" : "jc-root is-minimized"}
      data-jobcopilot-widget="true"
      data-dock={dock}
      style={rootStyle}
    >
      {open ? (
        <div className="jc-panel">
          <div
            className="jc-drag-handle"
            role="separator"
            aria-label="Drag JobCopilot"
            title="Drag to move"
            onPointerDown={onDragPointerDown}
            onPointerMove={onDragPointerMove}
            onPointerUp={onDragPointerUp}
            onPointerCancel={onDragPointerUp}
          >
            <span className="jc-drag-grip" aria-hidden="true" />
            <span className="jc-drag-label">Drag</span>
          </div>
          <header className="jc-header">
            <div className="jc-brand">
              {logo ? <img className="jc-logo" src={logo} alt="" width={32} height={32} /> : null}
              <div className="jc-brand-text">
                <p className="jc-eyebrow">JobCopilot</p>
                {reviewMode ? (
                  <h2 className="jc-panel-title">Review before fill</h2>
                ) : assistActive && mappableFields.length > 0 ? (
                  <h2 className="jc-panel-title">Application detected</h2>
                ) : (
                  <h2 className="jc-job-title" title={job.title}>
                    {job.title}
                  </h2>
                )}
                <p className="jc-sub">
                  {job.company} · {job.site}
                  {fields.length ? ` · ${fields.length} fields` : ""}
                  {questionCount ? ` · ${questionCount} questions` : ""}
                </p>
              </div>
            </div>
            <div className="jc-chrome-actions">
              <button type="button" className="jc-icon-btn" aria-label="Minimize JobCopilot" title="Minimize" onClick={minimizeWidget}>
                –
              </button>
              <button
                type="button"
                className="jc-icon-btn"
                aria-label="Hide JobCopilot to launcher"
                title="Hide to launcher (keeps assist session)"
                onClick={hideWidget}
              >
                ×
              </button>
            </div>
          </header>

          {assistActive || reviewMode ? <StageStrip stage={assistStage} /> : null}

          <button type="button" className={reviewMode ? "jc-cta jc-cta-rescan" : "jc-cta"} disabled={!!busy || restoringAssist} onClick={assistApply} title={reviewMode ? "Re-scan the open form (next accordion / Easy Apply step / modal)" : undefined}>
            {filledFieldIds.length > 0 ? "✨ Assist next step" : "✨ Assist Apply"}
          </button>

          {showSecondaryGrid ? (
            <div className="jc-actions" role="group" aria-label="Job tools">
              <button type="button" className="jc-secondary-btn" disabled={!!busy} onClick={analyze}>
                Analyze
              </button>
              <button type="button" className="jc-secondary-btn" disabled={!!busy} onClick={fitScore}>
                Fit Score
              </button>
              <button type="button" className="jc-secondary-btn" disabled={!!busy} onClick={summarize}>
                Summary
              </button>
              <button type="button" className="jc-secondary-btn" disabled={!!busy} onClick={saveJob}>
                Save Job
              </button>
            </div>
          ) : null}

          {showTrack ? (
            <div className="jc-track-actions">
              <button type="button" className="jc-track-btn" disabled={!!busy} onClick={verifySubmission}>
                Check submission
              </button>
              {manualConfirmationAvailable ? (
                <button type="button" className="jc-track-btn" disabled={!!busy} onClick={confirmSubmissionManually}>
                  I submitted successfully
                </button>
              ) : null}
            </div>
          ) : null}

          {fitInsight ? <FitScoreCard insight={fitInsight} /> : null}

          {assistActive || reviewMode ? (
            <div className="jc-scope" role="group" aria-label="Assist fill scope">
              <span className="jc-scope-label">Assist target</span>
              <div className="jc-scope-toggles">
                <button
                  type="button"
                  className={fillScope === "unfilled" ? "jc-scope-btn is-active" : "jc-scope-btn"}
                  disabled={!!busy}
                  aria-pressed={fillScope === "unfilled"}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setFillScope("unfilled");
                  }}
                >
                  Unfilled only
                </button>
                <button
                  type="button"
                  className={fillScope === "all" ? "jc-scope-btn is-active" : "jc-scope-btn"}
                  disabled={!!busy}
                  aria-pressed={fillScope === "all"}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setFillScope("all");
                  }}
                >
                  Fill all
                </button>
              </div>
              <p className="jc-scope-hint">{fillScope === "unfilled" ? "Skip fields already populated" : "Overwrite existing values"}</p>
              {fillScope === "all" ? <p className="jc-scope-warn">Existing values on the page may be overwritten.</p> : null}
            </div>
          ) : null}

          {statusLines.length || statusWaiting ? <StatusSummary lines={statusLines} waiting={statusWaiting} /> : null}

          {steps.length > 0 ? (
            <details className="jc-activity">
              <summary>Activity</summary>
              <ProgressList steps={steps} />
            </details>
          ) : null}

          {formChanged ? <p className="jc-scope-warn">New questions appeared. Click Assist again to map them.</p> : null}
          {manualFrames ? <p className="jc-scope-warn">{manualFrames} cross-origin frame(s) cannot be read. Fill those manually.</p> : null}
          {fillReport ? (
            <div className="jc-status-summary" aria-live="polite">
              <p className="jc-status-line is-done">Filled {fillReport.filled.length}</p>
              <p className="jc-status-line">
                {fillReport.skippedFiles.length
                  ? `Skipped uploads (${fillReport.skippedFiles.length}): ${fillReport.skippedFiles.join(", ")} — upload manually.`
                  : "No file uploads skipped."}
              </p>
              <p className="jc-status-line">{fillReport.failed.length ? `Failed ${fillReport.failed.join(", ")}` : "No failed fields"}</p>
              <p className="jc-status-line">{answers.filter((answer) => !answer.value.trim()).length} unknown answers left for you.</p>
            </div>
          ) : null}

          {reviewMode ? (
            <div className="jc-review">
              <p className="jc-trust-title">🛡 Review required</p>
              <p className="jc-hint">
                Review AI suggestions before filling.
                <br />
                JobCopilot never submits applications.
              </p>
              <p className="jc-batch-meta">
                {mappableFields.length} fields detected · {answers.length} ready
                {needsReviewCount > 0 ? ` · ${needsReviewCount} need review` : ""}
                {unansweredFields.length ? ` · ${unansweredFields.length} unmapped` : ""}
                <br />
                Showing {currentBatch.length} of {answers.length}
                {fillScope === "unfilled" ? " · unfilled only" : " · fill all"}
              </p>
              {currentBatch.map((answer) => {
                const globalIndex = answers.findIndex((row) => row.fieldId === answer.fieldId);
                const band = confidenceBand(answer.confidence);
                return (
                  <label key={answer.fieldId} className="jc-field">
                    <span className="jc-field-label">{displayLabel(answer.label)}</span>
                    <span className="jc-field-meta">
                      <span className={`jc-source is-${sourceLabel(answer).toLowerCase().replace(/\s+/g, "-")}`}>{sourceLabel(answer)}</span>
                      {answer.source === "ai" || band.tone === "review" ? (
                        <span className={`jc-confidence is-${band.tone}`}>
                          {band.percent}% · {band.label}
                        </span>
                      ) : (
                        <span className={`jc-confidence is-${band.tone}`}>{band.percent}%</span>
                      )}
                      {filledFieldIds.includes(answer.fieldId) ? <span className="jc-filled-tag">filled</span> : null}
                    </span>
                    {answer.reason ? <span className="jc-field-reason">{answer.reason}</span> : null}
                    <input
                      value={answer.value}
                      aria-label={displayLabel(answer.label)}
                      onChange={(event) => {
                        const value = event.target.value;
                        setAnswers((current) => current.map((row, i) => (i === globalIndex ? { ...row, value, source: "user", confidence: 1, verified: true, requiresReview: false, resolutionSource: "user" } : row)));
                      }}
                    />
                  </label>
                );
              })}
              {batchOffset === 0 ? (
                <label className="jc-field jc-cover">
                  <span className="jc-field-label">
                    Cover Letter
                    {coverHasContent ? <span className="jc-cover-state"> ✓ Generated</span> : <span className="jc-cover-state is-optional"> · Optional</span>}
                  </span>
                  <textarea rows={4} value={coverLetter} aria-label="Cover letter" placeholder="Cover letter will appear here when generated during Assist." onChange={(event) => setCoverLetter(event.target.value)} />
                </label>
              ) : null}
              <div className="jc-fill-actions">
                <button type="button" className="jc-primary" disabled={!!busy || currentBatch.length === 0} onClick={confirmFill}>
                  ✓ Fill {currentBatch.length} approved fields
                </button>
                {hasMoreToFill || remainingAfterBatch > 0 ? (
                  <button type="button" className="jc-secondary" disabled={!!busy} onClick={fillNextBatch}>
                    Next fields
                    {remainingAfterBatch > 0 ? ` (${remainingAfterBatch} left)` : ""}
                  </button>
                ) : null}
                {hasMoreToMap ? (
                  <button type="button" className="jc-secondary" disabled={!!busy} onClick={mapNextBatch}>
                    Map remaining ({unansweredFields.length})
                  </button>
                ) : null}
              </div>
              <p className="jc-safety" role="note">
                🛡 JobCopilot never submits applications
              </p>
            </div>
          ) : null}

          {busy ? <p className="jc-status">Working: {busy}…</p> : null}
          {error ? <p className="jc-error">{error}</p> : null}
          {result && !reviewMode ? (
            <pre className="jc-result">{result}</pre>
          ) : result && reviewMode ? (
            <details className="jc-activity jc-activity-result">
              <summary>Latest message</summary>
              <pre className="jc-result">{result}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {!open ? (
        <button
          type="button"
          className="jc-fab"
          title="Open JobCopilot"
          aria-label="Open JobCopilot"
          onPointerDown={onDragPointerDown}
          onPointerMove={onDragPointerMove}
          onPointerUp={(event) => {
            const dragged = dragRef.current?.dragged === true;
            onDragPointerUp(event);
            if (!dragged) {
              refreshJob();
              setOpen(true);
              void persistChrome({ minimized: false });
            }
          }}
          onPointerCancel={onDragPointerUp}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              refreshJob();
              setOpen(true);
              void persistChrome({ minimized: false });
            }
          }}
        >
          {logo ? <img src={logo} alt="" width={28} height={28} /> : "JC"}
        </button>
      ) : null}
    </div>
  );
}
