import { Injectable } from '@nestjs/common';
import { Page } from 'playwright';
import { isExtensionOnlyApplicationHost } from '../../application-automation/extension-only-hosts';
import { ApplyFieldAnswer, NormalizedField } from './normalized-field';
import { ApplyProgressHub } from '../apply-progress.hub';

export type SubmitOutcomeStatus =
  | 'verified'
  | 'unverified'
  | 'navigation_only'
  | 'not_found'
  | 'blocked';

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
  }) {
    const answerByField = new Map(
      args.answers.map((answer) => [answer.fieldId, answer]),
    );
    const total = Math.max(args.fields.length, 1);
    let filled = 0;

    for (const field of args.fields) {
      const answer = answerByField.get(field.id);
      this.progressHub.emit(args.sessionId, {
        type: 'field',
        step: 'Filling',
        currentFieldId: field.id,
        percent: Math.round((filled / total) * 90),
        message: `Filling ${field.label}`,
      });

      if (field.type === 'file') {
        if (args.resumePath) {
          await args.page
            .locator(field.selector)
            .first()
            .setInputFiles(args.resumePath)
            .catch(() => undefined);
        }
        filled += 1;
        continue;
      }

      const isCover =
        /cover\s*letter|coverletter|message to hiring/i.test(field.label) ||
        /cover/i.test(field.name ?? '');
      const value = isCover
        ? args.coverLetter ?? answer?.value
        : answer?.value;

      if (value == null || value === '') {
        filled += 1;
        continue;
      }

      await this.fillControl(args.page, field, value);
      filled += 1;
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

        const clicked = await locator
          .click({ timeout: 5000 })
          .then(() => true)
          .catch(() => false);
        if (!clicked) {
          continue;
        }

        await page
          .waitForLoadState('networkidle', { timeout: 4000 })
          .catch(() => undefined);

        const afterUrl = page.url();
        const bodyText = await page
          .locator('body')
          .innerText({ timeout: 2000 })
          .catch(() => '');
        const alertText = await page
          .locator('[role="alert"], .error, .invalid-feedback')
          .allInnerTexts()
          .then((texts) => texts.join(' '))
          .catch(() => '');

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

    if (sawNavigationOnly) {
      return {
        status: 'navigation_only',
        reason:
          'Only navigation buttons (Next, Continue, Review, Save) were found; no final submit button was clicked',
      };
    }

    return {
      status: 'not_found',
      reason: 'Final submit button was not found or click failed',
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
  ) {
    const locator = page.locator(field.selector).first();
    if ((await locator.count()) === 0) {
      return;
    }

    switch (field.type) {
      case 'select':
        await locator.selectOption({ label: value }).catch(async () => {
          await locator.selectOption({ value }).catch(() => undefined);
        });
        break;
      case 'checkbox': {
        const checked = /^(true|yes|1|on)$/i.test(value);
        if (checked) {
          await locator.check({ force: true }).catch(() => undefined);
        } else {
          await locator.uncheck({ force: true }).catch(() => undefined);
        }
        break;
      }
      case 'radio':
        await page
          .locator(
            `input[type="radio"][value="${value.replace(/"/g, '\\"')}"], label:has-text("${value.replace(/"/g, '\\"')}")`,
          )
          .first()
          .click({ force: true })
          .catch(() => undefined);
        break;
      case 'textarea':
      case 'text':
      case 'email':
      case 'phone':
      case 'number':
      case 'date':
      case 'password':
      case 'unknown':
      default:
        await locator.fill(value).catch(() => undefined);
        break;
    }
  }
}
