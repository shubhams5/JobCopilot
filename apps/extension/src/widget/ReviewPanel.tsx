import type { MouseEvent } from "react";
import type { ApplyFieldAnswer } from "../shared/types";
import type { AssistFillScope } from "../form/detect-fill";
import {
  confidenceBand,
  displayLabel,
  sourceLabel,
} from "./widget-helpers";
import {
  NO_SAVED_ANSWER_HINT,
  canFillReviewBatch,
  isRememberChecked,
  shouldShowRememberCheckbox,
} from "./review-policy";

type ReviewPanelProps = {
  mappableCount: number;
  answers: ApplyFieldAnswer[];
  currentBatch: ApplyFieldAnswer[];
  needsReviewCount: number;
  unansweredCount: number;
  filledFieldIds: string[];
  manuallyTyped: Record<string, boolean>;
  rememberAnswers: Record<string, boolean>;
  fillScope: AssistFillScope;
  batchOffset: number;
  coverLetter: string;
  coverHasContent: boolean;
  busy: boolean;
  hasMoreToFill: boolean;
  remainingAfterBatch: number;
  hasMoreToMap: boolean;
  onUpdateAnswer: (fieldId: string, value: string) => void;
  onToggleRemember: (fieldId: string, checked: boolean) => void;
  onChangeCoverLetter: (value: string) => void;
  onConfirmFill: (event: MouseEvent<HTMLButtonElement>) => void;
  onFillNextBatch: (event: MouseEvent<HTMLButtonElement>) => void;
  onMapNextBatch: (event: MouseEvent<HTMLButtonElement>) => void;
};

export function ReviewPanel({
  mappableCount,
  answers,
  currentBatch,
  needsReviewCount,
  unansweredCount,
  filledFieldIds,
  manuallyTyped,
  rememberAnswers,
  fillScope,
  batchOffset,
  coverLetter,
  coverHasContent,
  busy,
  hasMoreToFill,
  remainingAfterBatch,
  hasMoreToMap,
  onUpdateAnswer,
  onToggleRemember,
  onChangeCoverLetter,
  onConfirmFill,
  onFillNextBatch,
  onMapNextBatch,
}: ReviewPanelProps) {
  const canFill = canFillReviewBatch(currentBatch, batchOffset === 0 && coverHasContent);
  const fillableCount = currentBatch.filter((answer) => answer.value.trim().length > 0).length;
  return (
    <div className="jc-review">
      <p className="jc-trust-title">🛡 Review required</p>
      <p className="jc-hint">
        Review AI suggestions before filling.
        <br />
        JobCopilot never submits applications.
      </p>
      <p className="jc-batch-meta">
        {mappableCount} fields detected · {answers.length} ready
        {needsReviewCount > 0 ? ` · ${needsReviewCount} need review` : ""}
        {unansweredCount ? ` · ${unansweredCount} unmapped` : ""}
        <br />
        Showing {currentBatch.length} of {answers.length}
        {fillScope === "unfilled" ? " · unfilled only" : " · fill all"}
      </p>
      {currentBatch.map((answer) => {
        const band = confidenceBand(answer.confidence);
        const isEmpty = !answer.value.trim();
        const showRemember = shouldShowRememberCheckbox(answer.fieldId, answer.value, manuallyTyped);
        return (
          <div key={answer.fieldId} className="jc-field">
            <label className="jc-field-inner">
              <span className="jc-field-label">{displayLabel(answer.label)}</span>
              <span className="jc-field-meta">
                <span
                  className={`jc-source is-${sourceLabel(answer).toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {sourceLabel(answer)}
                </span>
                {answer.source === "ai" || band.tone === "review" ? (
                  <span className={`jc-confidence is-${band.tone}`}>
                    {band.percent}% · {band.label}
                  </span>
                ) : (
                  <span className={`jc-confidence is-${band.tone}`}>
                    {band.percent}%
                  </span>
                )}
                {filledFieldIds.includes(answer.fieldId) ? (
                  <span className="jc-filled-tag">filled</span>
                ) : null}
              </span>
              {isEmpty ? (
                <span className="jc-field-reason">{NO_SAVED_ANSWER_HINT}</span>
              ) : answer.reason ? (
                <span className="jc-field-reason">{answer.reason}</span>
              ) : null}
              <input
                value={answer.value}
                aria-label={displayLabel(answer.label)}
                onChange={(event) =>
                  onUpdateAnswer(answer.fieldId, event.target.value)
                }
              />
            </label>
            {showRemember ? (
              <label className="jc-remember">
                <input
                  type="checkbox"
                  checked={isRememberChecked(answer.fieldId, rememberAnswers)}
                  onChange={(event) =>
                    onToggleRemember(answer.fieldId, event.target.checked)
                  }
                />
                <span>Remember this answer</span>
              </label>
            ) : null}
          </div>
        );
      })}
      {batchOffset === 0 ? (
        <label className="jc-field jc-cover">
          <span className="jc-field-label">
            Cover Letter
            {coverHasContent ? (
              <span className="jc-cover-state"> ✓ Generated</span>
            ) : (
              <span className="jc-cover-state is-optional"> · Optional</span>
            )}
          </span>
          <textarea
            rows={4}
            value={coverLetter}
            aria-label="Cover letter"
            placeholder="Cover letter will appear here when generated during Assist."
            onChange={(event) => onChangeCoverLetter(event.target.value)}
          />
        </label>
      ) : null}
      <div className="jc-fill-actions">
        <button
          type="button"
          className="jc-primary"
          disabled={busy || !canFill}
          onClick={onConfirmFill}
        >
          ✓ Fill {fillableCount} approved fields
        </button>
        {hasMoreToFill || remainingAfterBatch > 0 ? (
          <button
            type="button"
            className="jc-secondary"
            disabled={busy}
            onClick={onFillNextBatch}
          >
            Next fields
            {remainingAfterBatch > 0 ? ` (${remainingAfterBatch} left)` : ""}
          </button>
        ) : null}
        {hasMoreToMap ? (
          <button
            type="button"
            className="jc-secondary"
            disabled={busy}
            onClick={onMapNextBatch}
          >
            Map remaining ({unansweredCount})
          </button>
        ) : null}
      </div>
      <p className="jc-safety" role="note">
        🛡 JobCopilot never submits applications
      </p>
    </div>
  );
}
