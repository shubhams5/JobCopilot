import { Injectable } from '@nestjs/common';
import { Page } from 'playwright';
import {
  AtsPlatform,
  getAtsPlatformAdapter,
} from './ats-platform-adapters';
import {
  NormalizedField,
  NormalizedFieldType,
} from './normalized-field';

export type RawDetectedControl = {
  index: number;
  idAttr?: string;
  name?: string;
  selector: string;
  inputType: string;
  label: string;
  required: boolean;
  options?: string[];
  accept?: string;
  context?: string;
  validationMessage?: string;
};

export type PlatformFormDetection = {
  platform: AtsPlatform;
  fields: NormalizedField[];
  multiStep: boolean;
  requiresManualReview: boolean;
  reason?: string;
};

/**
 * Deduplicates duplicate element IDs and normalizes raw controls into
 * the shared NormalizedField contract.
 */
export function normalizeDetectedControls(
  raw: RawDetectedControl[],
): NormalizedField[] {
  const seenIds = new Map<string, number>();

  return raw.map((item, index) => {
    const baseId = (item.idAttr || item.name || `field_${index}`).trim();
    const count = (seenIds.get(baseId) ?? 0) + 1;
    seenIds.set(baseId, count);
    const id = count === 1 ? baseId : `${baseId}__${count}`;

    const contextParts = [
      item.context?.trim(),
      item.validationMessage?.trim()
        ? `Validation: ${item.validationMessage.trim()}`
        : '',
    ].filter(Boolean);

    return {
      id,
      name: item.name,
      selector: item.selector,
      type: mapInputType(item.inputType),
      label: sanitizeLabel(item.label),
      required: item.required,
      options: item.options?.length ? [...new Set(item.options)] : undefined,
      accept: item.accept,
      context: contextParts.length
        ? contextParts.join(' | ').slice(0, 240)
        : undefined,
    };
  });
}

@Injectable()
export class FormDetectorService {
  async detectWithPlatform(page: Page): Promise<PlatformFormDetection> {
    const adapter = getAtsPlatformAdapter(page.url());
    const fields = await this.detectInRoot(page, adapter.rootSelectors);

    const ambiguous = fields.length === 0;
    const requiresManualReview = adapter.requiresManualReview || ambiguous;
    const reason = adapter.requiresManualReview
      ? 'Unsupported ATS platform; manual review required before filling or submitting.'
      : ambiguous
        ? 'No visible application form controls detected; manual review required.'
        : undefined;

    return {
      platform: adapter.platform,
      fields,
      multiStep: adapter.multiStep,
      requiresManualReview,
      reason,
    };
  }

  async detect(page: Page): Promise<NormalizedField[]> {
    const adapter = getAtsPlatformAdapter(page.url());
    return this.detectInRoot(page, adapter.rootSelectors);
  }

  private async detectInRoot(
    page: Page,
    rootSelectors: string[],
  ): Promise<NormalizedField[]> {
    const raw = await page.evaluate((selectors: string[]) => {
      let root: Element = document.body;
      for (const candidate of selectors) {
        const match = document.querySelector(candidate);
        if (match) {
          root = match;
          break;
        }
      }

      const isJobCopilotUi = (el: Element) =>
        Boolean(
          el.closest(
            '#jobcopilot-root, [data-jobcopilot-ui], .jc-widget, [id^="jobcopilot"]',
          ),
        );

      const isPageChrome = (el: Element) => {
        if (root !== document.body) {
          return false;
        }
        return Boolean(
          el.closest('header, nav, footer, [role="search"], form[role="search"]'),
        );
      };

      const isVisibleControl = (el: Element) => {
        const htmlEl = el as HTMLElement;
        if (
          htmlEl.hasAttribute('disabled') ||
          htmlEl.getAttribute('aria-disabled') === 'true' ||
          htmlEl.hasAttribute('hidden') ||
          htmlEl.getAttribute('aria-hidden') === 'true'
        ) {
          return false;
        }
        const tag = el.tagName.toLowerCase();
        const inputType =
          tag === 'input'
            ? ((el as HTMLInputElement).type || 'text').toLowerCase()
            : tag;
        if (inputType === 'hidden' || inputType === 'submit' || inputType === 'button' || inputType === 'reset') {
          return false;
        }
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        // Allow visually hidden file inputs inside a visible dropzone/label container
        if (inputType === 'file') {
          const parent = el.closest('label, .upload, .dropzone, .field, div');
          if (parent) {
            const parentRect = parent.getBoundingClientRect();
            if (parentRect.width > 0 && parentRect.height > 0) {
              return true;
            }
          }
        }
        if (
          style.visibility === 'hidden' ||
          style.display === 'none' ||
          Number(style.opacity) === 0 ||
          rect.width <= 0 ||
          rect.height <= 0 ||
          rect.right < 0 ||
          rect.bottom < 0
        ) {
          return false;
        }
        return true;
      };

      const textByIdList = (ids: string | null) => {
        if (!ids) return '';
        return ids
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
          .filter(Boolean)
          .join(' ')
          .trim();
      };

      const labelFor = (el: HTMLElement) => {
        const labelledBy = textByIdList(el.getAttribute('aria-labelledby'));
        if (labelledBy) return labelledBy;

        const id = el.getAttribute('id');
        if (id) {
          const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
          if (byFor?.textContent?.trim()) {
            return byFor.textContent.trim();
          }
        }
        const parentLabel = el.closest('label');
        if (parentLabel?.textContent?.trim()) {
          return parentLabel.textContent.trim().replace(/\s+/g, ' ');
        }
        const fieldsetLegend = el
          .closest('fieldset')
          ?.querySelector('legend')
          ?.textContent?.trim();
        if (fieldsetLegend) {
          return fieldsetLegend;
        }
        const prev = el.previousElementSibling;
        if (
          prev &&
          /^(label|span|p|div|h[1-6])$/i.test(prev.tagName) &&
          (prev.textContent?.trim().length ?? 0) > 0 &&
          (prev.textContent?.trim().length ?? 0) <= 120
        ) {
          return prev.textContent!.trim();
        }
        return (
          el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('name') ||
          el.getAttribute('id') ||
          'Untitled field'
        );
      };

      const validationFor = (el: HTMLElement) => {
        const described = textByIdList(el.getAttribute('aria-describedby'));
        const container = el.closest('.field, .form-group, fieldset, div');
        const errorText = container
          ?.querySelector('[role="alert"], .error, .invalid-feedback, [data-error]')
          ?.textContent?.trim();
        return errorText || (el.getAttribute('aria-invalid') === 'true' ? described : '') || undefined;
      };

      const buildSelector = (el: Element, tag: string, index: number) => {
        const idAttr = el.getAttribute('id');
        if (idAttr) {
          const matches = document.querySelectorAll(`#${CSS.escape(idAttr)}`);
          if (matches.length === 1) {
            return `#${CSS.escape(idAttr)}`;
          }
        }
        const name = el.getAttribute('name');
        if (name) {
          return `${tag}[name="${name.replace(/"/g, '\\"')}"]`;
        }
        const automationId = el.getAttribute('data-automation-id');
        if (automationId) {
          return `[data-automation-id="${automationId.replace(/"/g, '\\"')}"]`;
        }
        return `${tag} >> nth=${index}`;
      };

      const results: RawDetectedControl[] = [];
      const seenRadioGroups = new Set<string>();

      const nativeControls = Array.from(
        root.querySelectorAll('input, textarea, select'),
      );

      nativeControls.forEach((el, index) => {
        if (isJobCopilotUi(el) || isPageChrome(el) || !isVisibleControl(el)) {
          return;
        }
        const tag = el.tagName.toLowerCase();
        const inputType =
          tag === 'input'
            ? ((el as HTMLInputElement).type || 'text').toLowerCase()
            : tag;
        const name = el.getAttribute('name') || undefined;
        const idAttr = el.getAttribute('id') || undefined;

        if (inputType === 'radio' && name) {
          if (seenRadioGroups.has(name)) {
            return;
          }
          seenRadioGroups.add(name);
          const groupInputs = Array.from(
            root.querySelectorAll<HTMLInputElement>(
              `input[type="radio"][name="${CSS.escape(name)}"]`,
            ),
          );
          const options = groupInputs
            .map((radio) => {
              const radioId = radio.getAttribute('id');
              const lbl = radioId
                ? document.querySelector(`label[for="${CSS.escape(radioId)}"]`)?.textContent?.trim()
                : radio.closest('label')?.textContent?.trim();
              return lbl || radio.value;
            })
            .filter(Boolean);
          const groupLabel =
            el.closest('fieldset')?.querySelector('legend')?.textContent?.trim() ||
            el.closest('[role="radiogroup"]')?.getAttribute('aria-label') ||
            labelFor(el as HTMLElement);
          const required = groupInputs.some(
            (r) =>
              r.hasAttribute('required') ||
              r.getAttribute('aria-required') === 'true',
          );
          results.push({
            index,
            name,
            idAttr: idAttr || name,
            selector: `input[type="radio"][name="${name.replace(/"/g, '\\"')}"]`,
            inputType: 'radio',
            label: groupLabel,
            required: required || /\*\s*$/.test(groupLabel),
            options,
            validationMessage: validationFor(el as HTMLElement),
          });
          return;
        }

        const options =
          tag === 'select'
            ? Array.from((el as HTMLSelectElement).options)
                .map((option) => option.textContent?.trim() || option.value)
                .filter(Boolean)
            : undefined;
        const accept = el.getAttribute('accept') || undefined;
        const container = el.closest('fieldset, section, .field, .form-group, div');
        const context = container?.textContent
          ? container.textContent.replace(/\s+/g, ' ').trim().slice(0, 180)
          : undefined;
        const label = labelFor(el as HTMLElement);
        const required =
          el.hasAttribute('required') ||
          el.getAttribute('aria-required') === 'true' ||
          /\*\s*$/.test(label);

        results.push({
          index,
          name,
          idAttr,
          selector: buildSelector(el, tag, index),
          inputType,
          label,
          required,
          options,
          accept,
          context,
          validationMessage: validationFor(el as HTMLElement),
        });
      });

      // Custom ARIA comboboxes, listboxes, and radiogroups
      const customControls = Array.from(
        root.querySelectorAll(
          '[role="combobox"], [role="radiogroup"], button[aria-haspopup="listbox"]',
        ),
      );
      customControls.forEach((el, idx) => {
        if (
          isJobCopilotUi(el) ||
          isPageChrome(el) ||
          !isVisibleControl(el) ||
          el.querySelector('input, select, textarea')
        ) {
          return;
        }
        const role = el.getAttribute('role') ?? '';
        const isRadioGroup = role === 'radiogroup';
        const optionNodes = isRadioGroup
          ? Array.from(el.querySelectorAll('[role="radio"]'))
          : (() => {
              const controlsId = el.getAttribute('aria-controls');
              const listbox = controlsId
                ? document.getElementById(controlsId)
                : el.parentElement?.querySelector('[role="listbox"]');
              return listbox
                ? Array.from(listbox.querySelectorAll('[role="option"]'))
                : [];
            })();
        const options = optionNodes
          .map((opt) => opt.textContent?.trim() || opt.getAttribute('aria-label') || '')
          .filter(Boolean);
        const label = labelFor(el as HTMLElement);
        const required =
          el.getAttribute('aria-required') === 'true' || /\*\s*$/.test(label);

        results.push({
          index: nativeControls.length + idx,
          idAttr: el.getAttribute('id') || undefined,
          name: el.getAttribute('name') || undefined,
          selector: buildSelector(
            el,
            el.tagName.toLowerCase(),
            nativeControls.length + idx,
          ),
          inputType: isRadioGroup ? 'radio' : 'select',
          label,
          required,
          options: options.length ? options : undefined,
          validationMessage: validationFor(el as HTMLElement),
        });
      });

      return results;
    }, rootSelectors);

    return normalizeDetectedControls(raw);
  }
}

function sanitizeLabel(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(/\s*\*\s*$/, '').trim() || 'Untitled field';
}

function mapInputType(inputType: string): NormalizedFieldType {
  switch (inputType) {
    case 'textarea':
      return 'textarea';
    case 'select':
    case 'select-one':
    case 'combobox':
    case 'listbox':
      return 'select';
    case 'checkbox':
      return 'checkbox';
    case 'radio':
      return 'radio';
    case 'file':
      return 'file';
    case 'date':
    case 'datetime-local':
      return 'date';
    case 'number':
      return 'number';
    case 'email':
      return 'email';
    case 'tel':
      return 'phone';
    case 'password':
      return 'password';
    case 'text':
    case 'search':
    case 'url':
      return 'text';
    default:
      return 'unknown';
  }
}
