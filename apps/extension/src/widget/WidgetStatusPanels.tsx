import type { ProgressStep } from "../shared/types";
import type { AssistFillScope } from "../form/detect-fill";
import type { AssistStage, FillReport, FitInsight } from "./widget-helpers";

export function ProgressList({ steps }: { steps: ProgressStep[] }) {
  return (
    <ul className="jc-progress">
      {steps.map((step) => (
        <li key={step.id} data-status={step.status}>
          {step.status === "done"
            ? "✓"
            : step.status === "waiting"
              ? "…"
              : step.status === "error"
                ? "!"
                : "○"}{" "}
          {step.label}
        </li>
      ))}
    </ul>
  );
}

export function StatusSummary({
  lines,
  waiting,
}: {
  lines: string[];
  waiting?: string | null;
}) {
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

export function StageStrip({ stage }: { stage: AssistStage }) {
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
        <span
          key={id}
          className={
            index === activeIndex
              ? "jc-stage is-active"
              : index < activeIndex
                ? "jc-stage is-done"
                : "jc-stage"
          }
        >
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

export function FitScoreCard({ insight }: { insight: FitInsight }) {
  const score = insight.fitScore;
  const strengths = insight.strengths?.filter(Boolean) ?? [];
  const missing = insight.missingSkills?.filter(Boolean) ?? [];
  if (
    score == null &&
    !insight.recommendation &&
    !strengths.length &&
    !missing.length
  ) {
    return null;
  }
  return (
    <div className="jc-fit-card" role="status">
      {score != null ? <p className="jc-fit-score">{score}% MATCH</p> : null}
      {insight.recommendation ? (
        <p className="jc-fit-rec">{insight.recommendation}</p>
      ) : null}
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

export function FillScopeSelector({
  fillScope,
  busy,
  onChange,
}: {
  fillScope: AssistFillScope;
  busy: boolean;
  onChange: (scope: AssistFillScope) => void;
}) {
  return (
    <div className="jc-scope" role="group" aria-label="Assist fill scope">
      <span className="jc-scope-label">Assist target</span>
      <div className="jc-scope-toggles">
        <button
          type="button"
          className={
            fillScope === "unfilled" ? "jc-scope-btn is-active" : "jc-scope-btn"
          }
          disabled={busy}
          aria-pressed={fillScope === "unfilled"}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onChange("unfilled");
          }}
        >
          Unfilled only
        </button>
        <button
          type="button"
          className={
            fillScope === "all" ? "jc-scope-btn is-active" : "jc-scope-btn"
          }
          disabled={busy}
          aria-pressed={fillScope === "all"}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onChange("all");
          }}
        >
          Fill all
        </button>
      </div>
      <p className="jc-scope-hint">
        {fillScope === "unfilled"
          ? "Skip fields already populated"
          : "Overwrite existing values"}
      </p>
      {fillScope === "all" ? (
        <p className="jc-scope-warn">
          Existing values on the page may be overwritten.
        </p>
      ) : null}
    </div>
  );
}

export function FillReportSummary({
  report,
  unknownAnswerCount,
}: {
  report: FillReport;
  unknownAnswerCount: number;
}) {
  return (
    <div className="jc-status-summary" aria-live="polite">
      <p className="jc-status-line is-done">Filled {report.filled.length}</p>
      <p className="jc-status-line">
        {report.skippedFiles.length
          ? `Skipped uploads (${report.skippedFiles.length}): ${report.skippedFiles.join(", ")} — upload manually.`
          : "No file uploads skipped."}
      </p>
      <p className="jc-status-line">
        {report.failed.length
          ? `Failed (${report.failed.length}): ${report.failed.map((item) => `${item.label} (${item.reason})`).join(", ")}`
          : "No failed fields"}
      </p>
      <p className="jc-status-line">
        {unknownAnswerCount} unknown answers left for you.
      </p>
    </div>
  );
}
