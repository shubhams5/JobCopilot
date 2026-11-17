import { Injectable } from '@nestjs/common';
import { Page } from 'playwright';
import { isExtensionOnlyApplicationHost } from '../../application-automation/extension-only-hosts';
import { ApplyFieldAnswer, NormalizedField } from './normalized-field';
import { ApplyProgressHub } from '../apply-progress.hub';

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

  async submit(page: Page) {
    if (isExtensionOnlyApplicationHost(page.url())) {
      return false;
    }
    const selectors = [
      'button[type="submit"]',
      'input[type="submit"]',
      'button:has-text("Submit")',
      'button:has-text("Submit application")',
      'button:has-text("Send application")',
      'button:has-text("Apply")',
      'button:has-text("Apply now")',
      'button:has-text("Continue")',
      'button:has-text("Next")',
      'button:has-text("Review")',
      'div[role="button"]:has-text("Apply")',
      'div[role="button"]:has-text("Submit")',
    ];

    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      const clicked = await locator
        .click({ timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (clicked) {
        return true;
      }
    }

    return false;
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
