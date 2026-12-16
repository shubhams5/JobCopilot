import type {
  ApplyFieldAnswer,
  JobPageMeta,
  NormalizedField,
} from "../shared/types";

/** Review / fill one page at a time so long Lever forms stay usable. */
export const REVIEW_BATCH_SIZE = 10;

export type FitInsight = {
  fitScore?: number;
  recommendation?: string;
  summary?: string;
  strengths?: string[];
  missingSkills?: string[];
};

import type { FillFailure } from "../form/detect-fill";

export type AssistStage = "review" | "fill" | "verify" | "done";

export type FillReport = {
  filled: string[];
  failed: FillFailure[];
  skippedFiles: string[];
};

export type StoredAssistContext = {
  sessionId: string;
  assistStep: number;
  filledFieldIds: string[];
  showTrack: boolean;
  job?: JobPageMeta;
  lastPageUrl?: string;
  fields?: NormalizedField[];
  reviewMode?: boolean;
};

export function assistContextKey(job: JobPageMeta) {
  return `jobcopilot:assist:${job.site}:${encodeURIComponent(job.company.trim().toLowerCase())}:${encodeURIComponent(job.title.trim().toLowerCase())}`;
}

export function hasSubmissionSuccessSignal(): boolean {
  if (/application-(submitted|success)|thank[-_]?you|confirmation/i.test(location.href)) {
    return true;
  }

  const successPattern =
    /application (was )?(submitted|sent|received)|successfully applied|thank you for applying|your application has been received/i;
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="alert"], [role="status"], [class*="success" i], [class*="confirmation" i]',
    ),
  ).some((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      rect.width > 0 &&
      rect.height > 0 &&
      successPattern.test(element.innerText || element.textContent || "")
    );
  });
}

export function confidenceFor(source: ApplyFieldAnswer["source"]): number {
  if (source === "memory" || source === "lexicon") return 0.92;
  if (source === "user") return 1;
  return 0.65;
}

export function isSkippableField(field: NormalizedField): boolean {
  return field.type === "file";
}

export function prioritizeFields(fields: NormalizedField[]): NormalizedField[] {
  const rank = (field: NormalizedField) => {
    if (/salary|ctc|compensation/i.test(field.label)) return 0;
    if (field.type === "radio" || /yes\s*\/\s*no/i.test(field.label)) return 1;
    if (/summary/i.test(field.label)) return 2;
    if (/cover\s*letter/i.test(field.label)) return 3;
    return 4;
  };
  return [...fields].sort((a, b) => rank(a) - rank(b));
}

export function iconUrl(file: string) {
  try {
    if (!browser?.runtime?.id) return "";
    const getURL = browser.runtime.getURL as (path: string) => string;
    return getURL(`/icons/${file}`);
  } catch {
    return "";
  }
}

/** Widget-only label cleanup — does not change detection. */
export function displayLabel(raw: string): string {
  let text = raw.replace(/\s+/g, " ").trim();
  text = text.replace(/^(optional|required)[:\s-]*/i, "");
  text = text.replace(/\s*\*\s*$/, "");
  if (text.length > 120) {
    text = `${text.slice(0, 117).trim()}…`;
  }
  return text || raw;
}

export function sourceLabel(answer: ApplyFieldAnswer): string {
  if (!answer.value?.trim()) return "Missing";
  if (
    answer.resolutionSource === "verified_memory" ||
    (answer.verified && answer.source !== "ai")
  ) {
    return "Verified";
  }
  if (answer.resolutionSource === "derived-from-fact") {
    return "Derived";
  }
  if (answer.source === "ai" || answer.resolutionSource === "ai_draft") {
    return "AI draft";
  }
  if (answer.source === "user" || answer.resolutionSource === "user") {
    return "You";
  }
  return "Candidate fact";
}

export function confidenceBand(confidence: number | undefined): {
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
