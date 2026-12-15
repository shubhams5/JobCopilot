import { basename } from 'node:path';
import { Injectable } from '@nestjs/common';
import { Page } from 'playwright';
import { isExtensionOnlyApplicationHost } from '../../application-automation/extension-only-hosts';
import {
  ApplyFieldAnswer,
  FileInputClassification,
  FormFieldFillResult,
  FormFillSummary,
  NormalizedField,
} from './normalized-field';
import { ApplyProgressHub } from '../apply-progress.hub';

export type SubmitOutcomeStatus =
  | 'verified'
  | 'unverified'
  | 'navigation_only'
  | 'not_found'
  | 'blocked'
  | 'failed';

export type SubmitEvidence = {
  type: 'confirmation_text' | 'confirmation_id' | 'url_transition';
  detail: string;
};

export type SubmitResult = {
  status: SubmitOutcomeStatus;
  clickedButtonText?: string;
  evidence?: SubmitEvidence;
  confirmationId?: string;
  reason?: string;
};

const NAVIGATION_BUTTON_PATTERN =
  /\b(next|continue|review|save|save\s*&\s*continue|save\s+and\s+continue|proceed|back|previous|cancel|skip)\b/i;

const FINAL_SUBMIT_BUTTON_PATTERN =
  /\b(submit(\s+my)?(\s+application)?|send\s+application|complete\s+application|confirm\s+and\s+submit|finish\s+application|apply\s+now)\b/i;

const EXACT_SUBMIT_LABEL_PATTERN = /^(submit|apply)$/i;

const CONFIRMATION_TEXT_PATTERNS: RegExp[] = [
  /thank\s+you\s+for\s+applying/i,
  /your\s+application\s+(has\s+been\s+)?(submitted|received|sent|completed)/i,
  /application\s+(has\s+been\s+)?(submitted|received|sent|completed)/i,
  /we(?:'ve|\s+have)\s+received\s+your\s+application/i,
  /successfully\s+applied/i,
  /your\s+application\s+is\s+confirmed/i,
  /you\s+have\s+applied/i,
];

const CONFIRMATION_ID_PATTERNS: RegExp[] = [
  /confirmation\s*(?:#|id|number|code)\s*[:#-]?\s*([a-z0-9][a-z0-9-]{3,})/i,
  /application\s*(?:#|id|number|reference|ref)\s*[:#-]?\s*([a-z0-9][a-z0-9-]{3,})/i,
  /reference\s*(?:#|id|number|code)\s*[:#-]?\s*([a-z0-9][a-z0-9-]{3,})/i,
];

const CONFIRMATION_URL_PATTERN =
  /(thank[-_]?you|confirmation|confirmed|submitted|applied|application[-_]?complete|success)/i;

const NON_SUCCESS_URL_PATTERN =
  /(login|signin|sign-in|authwall|error|404|500|captcha|challenge)/i;

const SUBMISSION_ERROR_PATTERN =
  /\b(something\s+went\s+wrong|submission\s+failed|could\s+not\s+submit|unable\s+to\s+submit|please\s+fix\s+(the\s+)?errors?|required\s+field|this\s+field\s+is\s+required|invalid\s+input)\b/i;

export function classifyActionButtonText(
  text: string,
  isSubmitType: boolean,
): 'final_submit' | 'navigation' | 'other' {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (NAVIGATION_BUTTON_PATTERN.test(normalized)) {
    return 'navigation';
  }
  if (
    FINAL_SUBMIT_BUTTON_PATTERN.test(normalized) ||
    EXACT_SUBMIT_LABEL_PATTERN.test(normalized)
  ) {
    return 'final_submit';
  }
  if (isSubmitType && normalized.length === 0) {
    return 'final_submit';
  }
  return 'other';
}

export function detectSubmissionEvidence(args: {
  beforeUrl: string;
  afterUrl: string;
  bodyText: string;
  alertText?: string;
}): { evidence?: SubmitEvidence; confirmationId?: string; hasError?: boolean } {
  const alertText = (args.alertText ?? '').trim();
  if (alertText && SUBMISSION_ERROR_PATTERN.test(alertText)) {
    return { hasError: true };
  }

  const bodyText = args.bodyText ?? '';
  if (SUBMISSION_ERROR_PATTERN.test(bodyText)) {
    const hasExplicitConfirmation = CONFIRMATION_TEXT_PATTERNS.some((pattern) =>
      pattern.test(bodyText),
    );
    if (!hasExplicitConfirmation) {
      return { hasError: true };
    }
  }

  for (const pattern of CONFIRMATION_ID_PATTERNS) {
    const match = bodyText.match(pattern);
    if (match?.[1]) {
      return {
        confirmationId: match[1],
        evidence: {
          type: 'confirmation_id',
          detail: `Detected confirmation reference ${match[1]}`,
        },
      };
    }
  }

  for (const pattern of CONFIRMATION_TEXT_PATTERNS) {
    const match = bodyText.match(pattern);
    if (match?.[0]) {
      return {
        evidence: {
          type: 'confirmation_text',
          detail: `Detected confirmation message: "${match[0]}"`,
        },
      };
    }
  }

  if (
    args.afterUrl &&
    args.afterUrl !== args.beforeUrl &&
    CONFIRMATION_URL_PATTERN.test(args.afterUrl) &&
    !NON_SUCCESS_URL_PATTERN.test(args.afterUrl)
  ) {
    return {
      evidence: {
        type: 'url_transition',
        detail: `Navigated to confirmation URL: ${args.afterUrl}`,
      },
    };
  }

  return {};
}

const BLOCKED_PASSWORD_PATTERN = /\b(password|passcode|pin)\b/i;
const BLOCKED_OTP_PATTERN =
  /\b(otp|one[- ]time[- ]pass(word|code)?|verification\s*code|security\s*code|2fa|mfa|auth\s*code)\b/i;
const BLOCKED_CAPTCHA_PATTERN =
  /\b(captcha|recaptcha|hcaptcha|turnstile|human\s*verification)\b/i;
const VOLUNTARY_DISCLOSURE_PATTERN =
  /\b(gender|sex|pronouns|ethnicity|race|hispanic|latino|disability|disabled|veteran|military\s*status|eeo|equal\s*employment|lgbtq|sexual\s*orientation)\b/i;

export function classifyFileInput(
  field: Pick<NormalizedField, 'id' | 'name' | 'label' | 'accept' | 'context'>,
): FileInputClassification {
  const primary = [field.label, field.name, field.id].filter(Boolean).join(' ');
  const combined = [primary, field.context ?? ''].filter(Boolean).join(' ');

  const looksLikeCoverLetter =
    /\b(cover\s*letter|coverletter|motivation\s*letter)\b/i.test(primary) ||
    (/\b(cover\s*letter|coverletter|motivation\s*letter)\b/i.test(combined) &&
      !/\b(resume|curriculum\s*vitae|cv)\b/i.test(primary));
  const looksLikeResume = /\b(resume|curriculum\s*vitae|cv)\b/i.test(primary);

  if (looksLikeCoverLetter && !looksLikeResume) {
    return 'cover_letter';
  }
  if (looksLikeResume && !looksLikeCoverLetter) {
    return 'resume';
  }

  if (
    /\b(portfolio|transcript|certificate|certification|id\s*proof|passport|photo|avatar|headshot|writing\s*sample|work\s*sample|references|payslip|salary\s*slip|offer\s*letter|pan\s*card|aadhaar)\b/i.test(
      primary,
    ) ||
    (field.accept && /^image\//i.test(field.accept.trim()))
  ) {
    return 'other_document';
  }

  if (
    /\b(resume|curriculum\s*vitae|cv)\b/i.test(combined) &&
    !/\b(cover\s*letter|coverletter|portfolio|transcript|certificate|photo)\b/i.test(
      combined,
    )
  ) {
    return 'resume';
  }

  return 'unknown';
}

export function detectBlockedFieldReason(
  field: Pick<NormalizedField, 'type' | 'label' | 'name' | 'id'>,
): string | null {
  const text = [field.label, field.name, field.id].filter(Boolean).join(' ');
  if (field.type === 'password' || BLOCKED_PASSWORD_PATTERN.test(text)) {
    return 'Blocked sensitive field (password)';
  }
  if (BLOCKED_OTP_PATTERN.test(text)) {
    return 'Blocked sensitive field (OTP / verification code)';
  }
  if (BLOCKED_CAPTCHA_PATTERN.test(text)) {
    return 'Blocked sensitive field (CAPTCHA)';
  }
  return null;
}

export function isVoluntaryDisclosureField(
  field: Pick<NormalizedField, 'label' | 'name' | 'id' | 'context'>,
): boolean {
  const text = [field.label, field.name, field.id].filter(Boolean).join(' ');
  return VOLUNTARY_DISCLOSURE_PATTERN.test(text);
}

export function summarizeValueSafely(
  field: Pick<NormalizedField, 'type' | 'label' | 'name' | 'id'>,
  value?: string | null,
): string {
  if (detectBlockedFieldReason(field)) {
    return '[redacted]';
  }
  if (value == null || value === '') {
    return '[empty]';
  }
  if (field.type === 'file') {
    return `file:${basename(value)}`;
  }
  if (field.type === 'email' || field.type === 'phone') {
    return '[redacted contact]';
  }
  if (isVoluntaryDisclosureField(field)) {
    return '[redacted disclosure]';
  }
  if (
    field.type === 'checkbox' ||
    field.type === 'radio' ||
    field.type === 'select'
  ) {
    const trimmed = value.trim();
    return trimmed.length <= 24 ? trimmed : `[option, ${trimmed.length} chars]`;
  }
  return `[text, ${value.trim().length} chars]`;
}

function hasExplicitUserAnswer(answer?: ApplyFieldAnswer): boolean {
  if (!answer || !answer.value.trim()) {
    return false;
  }
  return (
    answer.verified === true ||
    answer.source === 'user' ||
    answer.resolutionSource === 'user' ||
    answer.resolutionSource === 'verified_memory'
  );
}

function normalizeForComparison(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

@Injectable()
export class FormFillerService {
  constructor(private readonly progressHub: ApplyProgressHub) {}

  async fill(args: {
    sessionId: string;
    page: Page;
    fields: NormalizedField[];
    answers: ApplyFieldAnswer[];
    resumePath?: string;
    coverLetter?: string;
    coverLetterPath?: string;
  }): Promise<FormFillSummary> {
    const answerByField = new Map(
      args.answers.map((answer) => [answer.fieldId, answer]),
    );
    const results: FormFieldFillResult[] = [];
    const total = Math.max(args.fields.length, 1);
    let filledCount = 0;

    for (const field of args.fields) {
      const answer = answerByField.get(field.id);
      const result = await this.fillSingleField(args, field, answer);
      results.push(result);
      if (result.status === 'filled') {
        filledCount += 1;
      }

      this.progressHub.emit(args.sessionId, {
        type: 'field',
        step: 'Filling',
        currentFieldId: field.id,
        percent: Math.round((filledCount / total) * 90),
        message: `${field.label}: ${result.status}`,
      });
    }

    const skippedCount = results.filter((r) => r.status === 'skipped').length;
    const failedCount = results.filter((r) => r.status === 'failed').length;
    const requiresReviewCount = results.filter(
      (r) => r.status === 'requiresReview',
    ).length;
    const validationMismatchCount = results.filter(
      (r) => r.status === 'validationMismatch',
    ).length;
    const missingRequiredFields = results
      .filter((r) => r.required && r.status !== 'filled')
      .map((r) => r.label);
    const progressPercent =
      args.fields.length === 0
        ? 100
        : Math.round((filledCount / args.fields.length) * 100);
    const success =
      missingRequiredFields.length === 0 &&
      failedCount === 0 &&
      validationMismatchCount === 0;

    return {
      results,
      filledCount,
      skippedCount,
      failedCount,
      requiresReviewCount,
      validationMismatchCount,
      missingRequiredFields,
      progressPercent,
      success,
    };
  }

  private async fillSingleField(
    args: {
      page: Page;
      resumePath?: string;
      coverLetter?: string;
      coverLetterPath?: string;
    },
    field: NormalizedField,
    answer?: ApplyFieldAnswer,
  ): Promise<FormFieldFillResult> {
    const blockedReason = detectBlockedFieldReason(field);
    if (blockedReason) {
      return {
        id: field.id,
        label: field.label,
        type: field.type,
        attemptedValueSummary: '[redacted]',
        status: 'skipped',
        reason: blockedReason,
        required: field.required,
      };
    }

    if (isVoluntaryDisclosureField(field) && !hasExplicitUserAnswer(answer)) {
      return {
        id: field.id,
        label: field.label,
        type: field.type,
        attemptedValueSummary: '[redacted disclosure]',
        status: 'requiresReview',
        reason:
          'Voluntary disclosure field is not auto-filled without an explicit user answer',
        required: field.required,
      };
    }

    if (field.type === 'file') {
      return this.fillFileField(args, field);
    }

    const isCover =
      /cover\s*letter|coverletter|message to hiring/i.test(field.label) ||
      /cover/i.test(field.name ?? '');
    const value = isCover
      ? (args.coverLetter ?? answer?.value)
      : answer?.value;

    if (value == null || value.trim() === '') {
      return {
        id: field.id,
        label: field.label,
        type: field.type,
        attemptedValueSummary: '[empty]',
        status: field.required ? 'requiresReview' : 'skipped',
        reason: field.required
          ? 'Required field has no answer'
          : 'No answer provided for optional field',
        required: field.required,
      };
    }

    return this.fillControl(args.page, field, value);
  }

  private async fillFileField(
    args: {
      page: Page;
      resumePath?: string;
      coverLetterPath?: string;
    },
    field: NormalizedField,
  ): Promise<FormFieldFillResult> {
    const classification = classifyFileInput(field);
    const base: Pick<
      FormFieldFillResult,
      'id' | 'label' | 'type' | 'required' | 'fileClassification'
    > = {
      id: field.id,
      label: field.label,
      type: field.type,
      required: field.required,
      fileClassification: classification,
    };

    if (classification === 'unknown' || classification === 'other_document') {
      return {
        ...base,
        attemptedValueSummary: '[none]',
        status: 'requiresReview',
        reason:
          classification === 'other_document'
            ? 'Non-resume document upload requires manual selection'
            : 'File input classification is uncertain; manual review required',
      };
    }

    const filePath =
      classification === 'resume' ? args.resumePath : args.coverLetterPath;
    if (!filePath) {
      return {
        ...base,
        attemptedValueSummary: '[none]',
        status:
          classification === 'cover_letter' || field.required
            ? 'requiresReview'
            : 'skipped',
        reason:
          classification === 'cover_letter'
            ? 'No cover letter file available; upload manually'
            : 'No resume file available for upload',
      };
    }

    const summary = summarizeValueSafely(field, filePath);
    try {
      const locator = args.page.locator(field.selector).first();
      if ((await locator.count()) === 0) {
        return {
          ...base,
          attemptedValueSummary: summary,
          status: 'failed',
          reason: 'File input element was not found on the page',
        };
      }
      await locator.setInputFiles(filePath);
      const attachedCount = await locator.evaluate(
        (el) => (el as HTMLInputElement).files?.length ?? 0,
      );
      if (attachedCount < 1) {
        return {
          ...base,
          attemptedValueSummary: summary,
          status: 'validationMismatch',
          reason: 'File input remained empty after setInputFiles',
        };
      }
      return {
        ...base,
        attemptedValueSummary: summary,
        status: 'filled',
      };
    } catch (error) {
      return {
        ...base,
        attemptedValueSummary: summary,
        status: 'failed',
        reason: error instanceof Error ? error.message : 'File upload failed',
      };
    }
  }

  async advanceStep(
    page: Page,
  ): Promise<{ advanced: boolean; clickedButtonText?: string }> {
    const selectors = [
      'button',
      'input[type="button"]',
      'input[type="submit"]',
      'div[role="button"]',
      'a[role="button"]',
    ];

    for (const selector of selectors) {
      const candidates = page.locator(selector);
      const count = await candidates.count().catch(() => 0);
      for (let i = 0; i < count; i += 1) {
        const locator = candidates.nth(i);
        const visible = await locator.isVisible().catch(() => false);
        if (!visible) {
          continue;
        }
        const disabled = await locator.isDisabled().catch(() => false);
        if (disabled) {
          continue;
        }
        const label = await this.readButtonLabel(locator);
        if (classifyActionButtonText(label, false) !== 'navigation') {
          continue;
        }
        const clicked = await locator
          .click({ timeout: 5000 })
          .then(() => true)
          .catch(() => false);
        if (clicked) {
          return { advanced: true, clickedButtonText: label };
        }
      }
    }

    return { advanced: false };
  }

  async submit(page: Page): Promise<SubmitResult> {
    if (isExtensionOnlyApplicationHost(page.url())) {
      return {
        status: 'blocked',
        reason: 'Host requires manual submission via Chrome extension',
      };
    }

    const beforeUrl = page.url();
    const selectors = [
      'button[type="submit"]',
      'input[type="submit"]',
      'button',
      'div[role="button"]',
      'a[role="button"]',
    ];

    let sawNavigationOnly = false;
    let lastClickError: string | null = null;
    let lastClickButtonText: string | undefined;

    for (const selector of selectors) {
      const isSubmitType =
        selector === 'button[type="submit"]' ||
        selector === 'input[type="submit"]';
      const candidates = page.locator(selector);
      const count = await candidates.count().catch(() => 0);

      for (let i = 0; i < count; i += 1) {
        const locator = candidates.nth(i);
        const visible = await locator.isVisible().catch(() => false);
        if (!visible) {
          continue;
        }
        const disabled = await locator.isDisabled().catch(() => false);
        if (disabled) {
          continue;
        }

        const label = await this.readButtonLabel(locator);
        const classification = classifyActionButtonText(label, isSubmitType);

        if (classification === 'navigation') {
          sawNavigationOnly = true;
          continue;
        }
        if (classification !== 'final_submit') {
          continue;
        }

        try {
          await locator.click({ timeout: 5000 });
        } catch (error) {
          lastClickError =
            error instanceof Error ? error.message : 'Unknown click error';
          lastClickButtonText = label || undefined;
          continue;
        }

        await page
          .waitForLoadState('networkidle', { timeout: 4000 })
          .catch(() => undefined);

        let afterUrl: string;
        let bodyText: string;
        let alertText: string;
        try {
          afterUrl = page.url();
          bodyText = await page.locator('body').innerText({ timeout: 2000 });
          alertText = (
            await page
              .locator('[role="alert"], .error, .invalid-feedback')
              .allInnerTexts()
          ).join(' ');
        } catch (error) {
          const readError =
            error instanceof Error ? error.message : 'Unknown page read error';
          return {
            status: 'unverified',
            clickedButtonText: label || undefined,
            reason: `Submit button was clicked, but reading the post-submit page failed: ${readError}`,
          };
        }

        const detection = detectSubmissionEvidence({
          beforeUrl,
          afterUrl,
          bodyText,
          alertText,
        });

        if (detection.hasError) {
          return {
            status: 'unverified',
            clickedButtonText: label || undefined,
            reason:
              'Submit button was clicked, but the page reported validation or submission errors',
          };
        }

        if (detection.evidence) {
          return {
            status: 'verified',
            clickedButtonText: label || undefined,
            evidence: detection.evidence,
            confirmationId: detection.confirmationId,
          };
        }

        return {
          status: 'unverified',
          clickedButtonText: label || undefined,
          reason:
            'Submit button was clicked, but no verifiable confirmation message, ID, or confirmation URL was detected',
        };
      }
    }

    if (lastClickError) {
      return {
        status: 'failed',
        clickedButtonText: lastClickButtonText,
        reason: `Submit click failed: ${lastClickError}`,
      };
    }

    if (sawNavigationOnly) {
      return {
        status: 'navigation_only',
        reason:
          'Only navigation buttons (Next, Continue, Review, Save) were found; no final submit button was clicked',
      };
    }

    return {
      status: 'not_found',
      reason: 'Final submit button was not found',
    };
  }

  private async readButtonLabel(
    locator: ReturnType<Page['locator']>,
  ): Promise<string> {
    const innerText = await locator.innerText().catch(() => '');
    if (innerText.trim()) {
      return innerText.trim();
    }
    const valueAttr = await locator.getAttribute('value').catch(() => null);
    if (valueAttr?.trim()) {
      return valueAttr.trim();
    }
    const ariaLabel = await locator
      .getAttribute('aria-label')
      .catch(() => null);
    return ariaLabel?.trim() ?? '';
  }

  private async fillControl(
    page: Page,
    field: NormalizedField,
    value: string,
  ): Promise<FormFieldFillResult> {
    const summary = summarizeValueSafely(field, value);
    const base = {
      id: field.id,
      label: field.label,
      type: field.type,
      attemptedValueSummary: summary,
      required: field.required,
    };

    try {
      const locator = page.locator(field.selector).first();
      if ((await locator.count()) === 0) {
        return {
          ...base,
          status: 'failed',
          reason: 'Form control was not found on the page',
        };
      }

      switch (field.type) {
        case 'select': {
          let selected = false;
          try {
            await locator.selectOption({ label: value });
            selected = true;
          } catch {
            try {
              await locator.selectOption({ value });
              selected = true;
            } catch (selectError) {
              return {
                ...base,
                status: 'failed',
                reason:
                  selectError instanceof Error
                    ? selectError.message
                    : 'Could not select matching dropdown option',
              };
            }
          }
          if (!selected) {
            return {
              ...base,
              status: 'failed',
              reason: 'Dropdown selection did not succeed',
            };
          }
          const actual = await locator.evaluate((el) => {
            const selectEl = el as HTMLSelectElement;
            const option = selectEl.options[selectEl.selectedIndex];
            return {
              value: selectEl.value ?? '',
              label: option?.textContent?.trim() ?? '',
            };
          });
          const expectedNorm = normalizeForComparison(value);
          if (
            normalizeForComparison(actual.value) !== expectedNorm &&
            normalizeForComparison(actual.label) !== expectedNorm
          ) {
            return {
              ...base,
              status: 'validationMismatch',
              reason: 'Selected dropdown option did not match attempted value',
            };
          }
          return { ...base, status: 'filled' };
        }

        case 'checkbox': {
          const expectedChecked = /^(true|yes|1|on)$/i.test(value.trim());
          if (expectedChecked) {
            await locator.check({ force: true });
          } else {
            await locator.uncheck({ force: true });
          }
          const actualChecked = await locator.isChecked();
          if (actualChecked !== expectedChecked) {
            return {
              ...base,
              status: 'validationMismatch',
              reason: 'Checkbox state did not match attempted value',
            };
          }
          return { ...base, status: 'filled' };
        }

        case 'radio': {
          const escaped = value.replace(/"/g, '\\"');
          const radioLocator = page
            .locator(
              `input[type="radio"][value="${escaped}"], label:has-text("${escaped}")`,
            )
            .first();
          if ((await radioLocator.count()) === 0) {
            return {
              ...base,
              status: 'failed',
              reason: 'Matching radio option was not found',
            };
          }
          await radioLocator.click({ force: true });
          const directRadio = page
            .locator(`input[type="radio"][value="${escaped}"]`)
            .first();
          const checked =
            (await directRadio.count()) > 0
              ? await directRadio.isChecked()
              : await radioLocator.isChecked().catch(() => false);
          if (!checked) {
            return {
              ...base,
              status: 'validationMismatch',
              reason: 'Radio option was not selected after click',
            };
          }
          return { ...base, status: 'filled' };
        }

        case 'textarea':
        case 'text':
        case 'email':
        case 'phone':
        case 'number':
        case 'date':
        case 'unknown':
        default: {
          await locator.fill(value);
          const actualValue = await locator.inputValue();
          if (
            normalizeForComparison(actualValue) !==
            normalizeForComparison(value)
          ) {
            return {
              ...base,
              status: 'validationMismatch',
              reason: 'Field value did not match after fill',
            };
          }
          return { ...base, status: 'filled' };
        }
      }
    } catch (error) {
      return {
        ...base,
        status: 'failed',
        reason: error instanceof Error ? error.message : 'Field fill failed',
      };
    }
  }
}
