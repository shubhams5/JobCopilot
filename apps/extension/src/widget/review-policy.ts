import type { ApplyFieldAnswer, NormalizedField } from "../shared/types";
import type { AssistFillScope } from "../form/detect-fill";

export const NO_SAVED_ANSWER_HINT =
  "No saved answer for this question. Type it here, or add it under Screening Answers.";

export const ALREADY_FILLED_SKIP_MESSAGE =
  "Skipped fill: those fields are already filled (unfilled-only mode). Switch to Fill all to overwrite.";

export type FillPayloadRow = {
  fieldId: string;
  selector?: string;
  value: string;
};

export type FillPlanDebug = {
  fillScope: AssistFillScope;
  batchLength: number;
  afterNonEmptyCount: number;
  afterFillScopeCount: number;
  finalPayloadCount: number;
};

export type FillPlan =
  | { kind: "no-answers"; message: string; payload: []; debug: FillPlanDebug }
  | { kind: "already-filled"; message: string; payload: []; debug: FillPlanDebug }
  | { kind: "ready"; payload: FillPayloadRow[]; debug: FillPlanDebug };

export function canFillReviewBatch(
  batch: ReadonlyArray<Pick<ApplyFieldAnswer, "value">>,
  hasFillableCoverLetter = false,
): boolean {
  if (hasFillableCoverLetter) return true;
  return batch.some((answer) => answer.value.trim().length > 0);
}

export function resolveFillPlan(args: {
  batch: ReadonlyArray<ApplyFieldAnswer>;
  fields: ReadonlyArray<NormalizedField>;
  fillScope: AssistFillScope;
  coverLetter: string;
  batchOffset: number;
  isFieldEmpty: (field: NormalizedField) => boolean;
}): FillPlan {
  const { batch, fields, fillScope, coverLetter, batchOffset, isFieldEmpty } = args;

  const nonEmptyRows = batch
    .map((answer) => {
      const field = fields.find((f) => f.id === answer.fieldId);
      return {
        fieldId: answer.fieldId,
        selector: field?.selector,
        value: answer.value,
        field,
      };
    })
    .filter((row) => row.value.trim().length > 0);

  const coverField = fields.find((f) => /cover\s*letter/i.test(f.label + (f.name ?? "")));
  const hasCoverCandidate = Boolean(coverLetter.trim() && coverField && batchOffset === 0);

  if (nonEmptyRows.length === 0 && !hasCoverCandidate) {
    return {
      kind: "no-answers",
      message: NO_SAVED_ANSWER_HINT,
      payload: [],
      debug: {
        fillScope,
        batchLength: batch.length,
        afterNonEmptyCount: 0,
        afterFillScopeCount: 0,
        finalPayloadCount: 0,
      },
    };
  }

  const afterFillScopeRows = nonEmptyRows.filter((row) => {
    if (fillScope === "all" || !row.field) return true;
    return isFieldEmpty(row.field);
  });

  const payload: FillPayloadRow[] = afterFillScopeRows.map(({ fieldId, selector, value }) => ({
    fieldId,
    selector,
    value,
  }));

  if (hasCoverCandidate && coverField) {
    if (fillScope === "all" || isFieldEmpty(coverField)) {
      payload.push({
        fieldId: coverField.id,
        selector: coverField.selector,
        value: coverLetter,
      });
    }
  }

  const debug: FillPlanDebug = {
    fillScope,
    batchLength: batch.length,
    afterNonEmptyCount: nonEmptyRows.length,
    afterFillScopeCount: afterFillScopeRows.length,
    finalPayloadCount: payload.length,
  };

  if (payload.length === 0) {
    return {
      kind: "already-filled",
      message: ALREADY_FILLED_SKIP_MESSAGE,
      payload: [],
      debug,
    };
  }

  return { kind: "ready", payload, debug };
}

export function shouldShowRememberCheckbox(
  fieldId: string,
  value: string,
  manuallyTyped: Readonly<Record<string, boolean>>,
): boolean {
  return Boolean(manuallyTyped[fieldId] && value.trim().length > 0);
}

export function isRememberChecked(
  fieldId: string,
  rememberAnswers: Readonly<Record<string, boolean>>,
): boolean {
  return rememberAnswers[fieldId] ?? true;
}

export function collectAnswersToRemember(
  batch: ReadonlyArray<ApplyFieldAnswer>,
  manuallyTyped: Readonly<Record<string, boolean>>,
  rememberAnswers: Readonly<Record<string, boolean>>,
): Array<{ question: string; answer: string }> {
  const result: Array<{ question: string; answer: string }> = [];
  for (const answer of batch) {
    const trimmed = answer.value.trim();
    if (!trimmed) continue;
    if (!manuallyTyped[answer.fieldId]) continue;
    if (!isRememberChecked(answer.fieldId, rememberAnswers)) continue;
    if (/cover\s*letter|resume|curriculum/i.test(answer.label)) continue;
    result.push({ question: answer.label, answer: trimmed });
  }
  return result;
}
