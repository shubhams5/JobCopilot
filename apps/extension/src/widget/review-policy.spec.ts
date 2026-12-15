import assert from "node:assert/strict";
import test from "node:test";
import type { ApplyFieldAnswer, NormalizedField } from "../shared/types.ts";
import {
  ALREADY_FILLED_SKIP_MESSAGE,
  NO_SAVED_ANSWER_HINT,
  canFillReviewBatch,
  collectAnswersToRemember,
  isRememberChecked,
  resolveFillPlan,
  shouldShowRememberCheckbox,
} from "./review-policy.ts";

const sampleField: NormalizedField = {
  id: "step-0-field-0",
  selector: '.chatbot_Drawer .chatbot_SendMessageContainer div.textArea[contenteditable="true"]',
  type: "textarea",
  label: "How many years of experience do you have in React.Js?",
  required: true,
};

const emptyAnswer: ApplyFieldAnswer = {
  fieldId: "step-0-field-0",
  label: "How many years of experience do you have in React.Js?",
  value: "",
  source: "memory",
};

const filledAnswer: ApplyFieldAnswer = {
  ...emptyAnswer,
  value: "5",
  source: "user",
};

test("disables Fill approved fields when all batch answers are empty", () => {
  assert.equal(canFillReviewBatch([]), false);
  assert.equal(canFillReviewBatch([emptyAnswer]), false);
  assert.equal(canFillReviewBatch([{ value: "   " }]), false);
  assert.equal(canFillReviewBatch([filledAnswer]), true);
  assert.equal(canFillReviewBatch([emptyAnswer], true), true);
});

test("returns no-answers hint instead of misleading already-filled message when answers are empty", () => {
  const plan = resolveFillPlan({
    batch: [emptyAnswer],
    fields: [sampleField],
    fillScope: "unfilled",
    coverLetter: "",
    batchOffset: 0,
    isFieldEmpty: () => true,
  });

  assert.equal(plan.kind, "no-answers");
  assert.equal(plan.message, NO_SAVED_ANSWER_HINT);
  assert.equal(plan.payload.length, 0);
});

test("returns already-filled skip message only when non-empty answers target already-filled page fields", () => {
  const plan = resolveFillPlan({
    batch: [filledAnswer],
    fields: [sampleField],
    fillScope: "unfilled",
    coverLetter: "",
    batchOffset: 0,
    isFieldEmpty: () => false,
  });

  assert.equal(plan.kind, "already-filled");
  assert.equal(plan.message, ALREADY_FILLED_SKIP_MESSAGE);
  assert.equal(plan.payload.length, 0);

  const readyPlan = resolveFillPlan({
    batch: [filledAnswer],
    fields: [sampleField],
    fillScope: "unfilled",
    coverLetter: "",
    batchOffset: 0,
    isFieldEmpty: () => true,
  });
  assert.equal(readyPlan.kind, "ready");
  assert.equal(readyPlan.payload.length, 1);
  assert.equal(readyPlan.payload[0].value, "5");
});

test("remember checkbox appears for manually typed answers, defaults checked, and respects opt-out", () => {
  assert.equal(shouldShowRememberCheckbox(filledAnswer.fieldId, filledAnswer.value, {}), false);
  assert.equal(
    shouldShowRememberCheckbox(filledAnswer.fieldId, "", { [filledAnswer.fieldId]: true }),
    false,
  );
  assert.equal(
    shouldShowRememberCheckbox(filledAnswer.fieldId, filledAnswer.value, {
      [filledAnswer.fieldId]: true,
    }),
    true,
  );

  // Checked by default when not explicitly toggled off.
  assert.equal(isRememberChecked(filledAnswer.fieldId, {}), true);
  assert.deepEqual(
    collectAnswersToRemember([filledAnswer], { [filledAnswer.fieldId]: true }, {}),
    [
      {
        question: "How many years of experience do you have in React.Js?",
        answer: "5",
      },
    ],
  );

  // Unchecked skips saving to screening answers.
  assert.equal(isRememberChecked(filledAnswer.fieldId, { [filledAnswer.fieldId]: false }), false);
  assert.deepEqual(
    collectAnswersToRemember(
      [filledAnswer],
      { [filledAnswer.fieldId]: true },
      { [filledAnswer.fieldId]: false },
    ),
    [],
  );
});
