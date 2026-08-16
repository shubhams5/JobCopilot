import type { NormalizedField, NormalizedFieldType } from '../shared/types';

function cssPath(el: Element): string {
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
  }
  const name = el.getAttribute('name');
  const tag = el.tagName.toLowerCase();
  if (name && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
    const type =
      el instanceof HTMLInputElement ? (el.type || 'text').toLowerCase() : tag;
    if (type === 'radio') {
      return `${tag}[type="radio"][name="${CSS.escape(name)}"]`;
    }
    return `${tag}[name="${CSS.escape(name)}"]`;
  }
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node.nodeType === 1 && parts.length < 6) {
    let part = node.tagName.toLowerCase();
    if (node.classList.length > 0) {
      part += `.${Array.from(node.classList)
        .slice(0, 2)
        .map((c) => CSS.escape(c))
        .join('.')}`;
    }
    const parent = node.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        (child) => child.tagName === node!.tagName,
      );
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
    }
    parts.unshift(part);
    node = parent;
  }
  return parts.join(' > ');
}

function cleanLabelText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 240);
}

/** Lever / Greenhouse / Ashby style question wrappers. */
function applicationQuestionLabel(el: HTMLElement): string | null {
  const block = el.closest(
    '.application-question, [class*="application-question"], fieldset, [data-qa*="question"], .form-group, .field, li',
  );
  if (!block) return null;

  const labelEl = block.querySelector(
    '.application-label, [class*="application-label"], legend, .label, label.question, [class*="question-label"]',
  );
  if (labelEl?.textContent) {
    const text = cleanLabelText(labelEl.textContent);
    // Avoid using the option text ("Yes") as the question.
    if (text && !/^(yes|no)$/i.test(text) && text.length > 2) {
      return text;
    }
  }

  // First meaningful text node / heading in the block before inputs.
  const clone = block.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('input, textarea, select, button, .application-answer')
    .forEach((node) => node.remove());
  const text = cleanLabelText(clone.textContent || '');
  if (text && text.length > 3 && text.length < 240 && !/^(yes|no)$/i.test(text)) {
    return text;
  }
  return null;
}

function optionLabelFor(el: HTMLElement): string {
  const wrapping = el.closest('label');
  if (wrapping?.textContent) {
    return cleanLabelText(wrapping.textContent);
  }
  const id = el.getAttribute('id');
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor?.textContent) {
      return cleanLabelText(byFor.textContent);
    }
  }
  return (el.getAttribute('value') || '').trim();
}

function labelFor(el: HTMLElement): string {
  const question = applicationQuestionLabel(el);
  if (question) return question;

  const id = el.getAttribute('id');
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor?.textContent) {
      const text = cleanLabelText(byFor.textContent);
      if (text && !/^(yes|no)$/i.test(text)) return text;
    }
  }

  const wrapping = el.closest('label');
  if (wrapping?.textContent) {
    const text = cleanLabelText(wrapping.textContent);
    // For radios/checkboxes the wrapping label is usually the option, not the question.
    if (
      !(el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox'))
    ) {
      return text;
    }
  }

  const aria = el.getAttribute('aria-label');
  if (aria) return aria.trim();
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelEl = document.getElementById(labelledBy);
    if (labelEl?.textContent) {
      return cleanLabelText(labelEl.textContent);
    }
  }

  const prev = el.previousElementSibling as HTMLElement | null;
  if (prev?.textContent && prev.textContent.trim().length > 3) {
    return cleanLabelText(prev.textContent);
  }

  const parentText =
    el.parentElement?.innerText?.split('\n').map((l) => l.trim()).filter(Boolean) ??
    [];
  const questionish = [...parentText]
    .reverse()
    .find(
      (line) =>
        line.length > 8 &&
        line.length < 180 &&
        !/^(save|apply|submit|cancel|next|hi |yes|no)$/i.test(line),
    );
  if (questionish) return questionish;

  const placeholder = el.getAttribute('placeholder');
  if (placeholder) return placeholder.trim();
  const name = el.getAttribute('name');
  if (name) return name.replace(/[_\[\]]+/g, ' ').trim();
  return 'Field';
}

function mapType(el: HTMLElement): NormalizedFieldType {
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el instanceof HTMLSelectElement) return 'select';
  if (el instanceof HTMLInputElement) {
    const t = (el.type || 'text').toLowerCase();
    if (t === 'email') return 'email';
    if (t === 'tel') return 'phone';
    if (t === 'number') return 'number';
    if (t === 'date') return 'date';
    if (t === 'file') return 'file';
    if (t === 'checkbox') return 'checkbox';
    if (t === 'radio') return 'radio';
    if (t === 'password') return 'password';
    if (t === 'submit' || t === 'button' || t === 'image' || t === 'reset') {
      return 'unknown';
    }
    return 'text';
  }
  if (el.getAttribute('role') === 'textbox' || el.isContentEditable) {
    return 'textarea';
  }
  if (el.getAttribute('role') === 'combobox' || el.getAttribute('role') === 'listbox') {
    return 'select';
  }
  return 'unknown';
}

function isOurWidget(el: Element): boolean {
  return Boolean(el.closest('#jobcopilot-root, [data-jobcopilot-widget]'));
}

/** Pronoun grids: skip all options except "Use name only". */
function isPronounField(label: string, option?: string): boolean {
  const opt = (option || '').trim();
  if (/use\s*name\s*only/i.test(opt) || /use\s*name\s*only/i.test(label)) {
    return false; // keep — we map this checkbox
  }
  const hay = `${label} ${opt}`.toLowerCase();
  return (
    /\bpronoun/i.test(hay) ||
    /^(he\/him|she\/her|they\/them|xe\/xem|ze\/zir|ey\/em|hir\/hir|fae\/faer|hu\/hu|custom)$/i.test(
      opt,
    )
  );
}

function isUseNameOnlyCheckbox(label: string, option?: string): boolean {
  return /use\s*name\s*only/i.test(`${label} ${option ?? ''}`);
}

function isVisible(el: HTMLElement): boolean {
  if (isOurWidget(el)) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return false;
  }

  // Native radios/checkboxes are often visually tiny or opacity-styled — still fillable.
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) {
    const rects = el.getClientRects();
    if (!rects.length) {
      // Custom UI may hide the input; still usable if the label is on-screen.
      const label = el.closest('label') || (el.id
        ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
        : null);
      if (label instanceof HTMLElement) {
        const lr = label.getClientRects();
        return lr.length > 0 && lr[0].width > 0 && lr[0].height > 0;
      }
      return el.offsetParent !== null || style.position === 'fixed';
    }
    return true;
  }

  if (style.opacity === '0') return false;
  const rects = el.getClientRects();
  if (!rects.length) return false;
  return rects[0].width >= 2 && rects[0].height >= 2;
}

function collectRoots(): ParentNode[] {
  const roots: ParentNode[] = [document];
  const drawers = document.querySelectorAll(
    '[class*="drawer" i], [class*="Drawer" i], [class*="modal" i], [class*="Modal" i], [class*="chatbot" i], [class*="Chatbot" i], [class*="questionnaire" i], [class*="apply" i], form, [role="dialog"], [role="complementary"], aside, .application-form, #application-form',
  );
  for (const node of drawers) {
    roots.push(node);
  }
  return roots;
}

const FIELD_SELECTOR = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="textbox"]',
  '[role="combobox"]',
].join(', ');

function pushField(
  fields: NormalizedField[],
  index: number,
  partial: Omit<NormalizedField, 'id'>,
): number {
  fields.push({ ...partial, id: `field-${index}` });
  return index + 1;
}

function scanRoot(root: ParentNode, fields: NormalizedField[], indexStart: number) {
  let index = indexStart;
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FIELD_SELECTOR));
  const seenRadioNames = new Set<string>();
  const seenElements = new WeakSet<Element>();

  for (const el of nodes) {
    if (seenElements.has(el)) continue;
    if (!isVisible(el)) continue;
    const type = mapType(el);
    if (type === 'password' || type === 'unknown') continue;

    // Group radios by name into one field with Yes/No (or other) options.
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      const name = el.getAttribute('name');
      if (!name || seenRadioNames.has(name)) continue;
      seenRadioNames.add(name);

      const group = Array.from(
        document.querySelectorAll<HTMLInputElement>(
          `input[type="radio"][name="${CSS.escape(name)}"]`,
        ),
      ).filter((node) => isVisible(node) || true);
      group.forEach((node) => seenElements.add(node));

      const options = group
        .map((node) => optionLabelFor(node) || node.value)
        .filter(Boolean);
      const label = labelFor(el);
      if (isPronounField(label, options.join(' '))) {
        continue;
      }

      index = pushField(fields, index, {
        name,
        selector: `input[type="radio"][name="${CSS.escape(name)}"]`,
        type: 'radio',
        label: label.slice(0, 200),
        required:
          el.hasAttribute('required') ||
          el.getAttribute('aria-required') === 'true' ||
          /\*/.test(label),
        options,
      });
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      const option = optionLabelFor(el);
      const label = labelFor(el);
      if (isPronounField(label, option)) {
        seenElements.add(el);
        continue;
      }
      // Prefer option text as label for "Use name only".
      if (isUseNameOnlyCheckbox(label, option)) {
        seenElements.add(el);
        index = pushField(fields, index, {
          name: el.getAttribute('name') ?? undefined,
          selector: cssPath(el),
          type: 'checkbox',
          label: 'Use name only',
          required: false,
          options: ['Yes', 'No'],
        });
        continue;
      }
    }

    if (
      fields.some((f) => {
        try {
          return f.selector && document.querySelector(f.selector) === el;
        } catch {
          return false;
        }
      })
    ) {
      continue;
    }

    seenElements.add(el);
    const label = labelFor(el);
    const name = el.getAttribute('name') ?? undefined;
    const required =
      el.hasAttribute('required') ||
      el.getAttribute('aria-required') === 'true' ||
      /\*/.test(label);
    const options =
      el instanceof HTMLSelectElement
        ? Array.from(el.options)
            .map((opt) => opt.textContent?.trim() || opt.value)
            .filter(Boolean)
        : undefined;

    index = pushField(fields, index, {
      name,
      selector: cssPath(el),
      type,
      label: label.slice(0, 200),
      required,
      options,
    });
  }
  return index;
}

export function detectFormFields(): NormalizedField[] {
  const fields: NormalizedField[] = [];
  let index = 0;
  const roots = collectRoots();
  for (const root of roots) {
    index = scanRoot(root, fields, index);
  }
  return fields;
}

/** Retry detection while drawers/chat apply panels animate in. */
export async function detectFormFieldsWithRetry(
  attempts = 5,
  delayMs = 400,
): Promise<NormalizedField[]> {
  let last: NormalizedField[] = [];
  for (let i = 0; i < attempts; i += 1) {
    last = detectFormFields();
    // Prefer a richer scan once the full apply form is in the DOM.
    if (last.length >= 5) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return last;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  nativeSetter?.call(el, value);
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      data: value,
      inputType: 'insertText',
    }),
  );
  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Unidentified' }));
  el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }));
}

/** Stronger fill for React/Lever controlled inputs; returns whether value stuck. */
async function fillTextControl(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): Promise<boolean> {
  el.focus();
  el.click();
  // Clear first so autofill does not win.
  setNativeValue(el, '');
  await sleep(30);
  setNativeValue(el, value);
  await sleep(40);

  if ((el.value || '').trim() === value.trim()) {
    return true;
  }

  // Character-by-character fallback for stubborn controlled inputs.
  setNativeValue(el, '');
  for (const char of value) {
    const next = (el.value || '') + char;
    setNativeValue(el, next);
    await sleep(8);
  }
  el.blur();
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return (el.value || '').trim() === value.trim() || (el.value || '').includes(value.slice(0, 8));
}

function isLocationField(meta?: NormalizedField, el?: HTMLElement): boolean {
  const label = `${meta?.label ?? ''} ${meta?.name ?? ''} ${el?.getAttribute('name') ?? ''} ${el?.getAttribute('placeholder') ?? ''}`.toLowerCase();
  return /location|city|where.*based|current\s*location/i.test(label);
}

function findTypeaheadOptions(): HTMLElement[] {
  const selectors = [
    '[role="option"]',
    '[role="listbox"] [role="option"]',
    '.pac-item',
    '[class*="dropdown"] li',
    '[class*="Dropdown"] li',
    '[class*="location"] li',
    '[class*="Location"] li',
    '[class*="suggestion"]',
    '[class*="Suggestion"]',
    '[class*="typeahead"] li',
    '[class*="autocomplete"] li',
    'ul[class*="menu"] li',
  ];
  const found: HTMLElement[] = [];
  for (const selector of selectors) {
    for (const node of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (isOurWidget(node)) continue;
      const text = (node.textContent || '').trim();
      if (text.length < 2 || text.length > 120) continue;
      const rects = node.getClientRects();
      if (!rects.length || rects[0].height < 1) continue;
      found.push(node);
    }
  }
  return found;
}

async function fillLocationTypeahead(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): Promise<boolean> {
  // Prefer a city-ish query Lever can resolve (e.g. "Pune" from "Pune, India").
  const query = value.split(',')[0]?.trim() || value.trim();
  el.focus();
  el.click();
  setNativeValue(el, '');
  await sleep(50);

  // Type gradually to trigger autocomplete.
  for (let i = 1; i <= query.length; i += 1) {
    setNativeValue(el, query.slice(0, i));
    await sleep(35);
  }
  await sleep(450);

  const options = findTypeaheadOptions();
  const needle = query.toLowerCase();
  const match =
    options.find((opt) => (opt.textContent || '').toLowerCase().includes(needle)) ||
    options.find((opt) =>
      needle.split(/\s+/).some((part) =>
        part.length > 2 && (opt.textContent || '').toLowerCase().includes(part),
      ),
    ) ||
    options[0];

  if (match) {
    match.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    match.click();
    await sleep(120);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // Fallback: commit typed value with Enter.
  setNativeValue(el, value);
  el.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'Enter' }),
  );
  el.blur();
  return (el.value || '').trim().length > 0;
}

function fillRadioGroup(nameSelector: string, value: string): boolean {
  const radios = Array.from(
    document.querySelectorAll<HTMLInputElement>(nameSelector),
  );
  if (!radios.length) return false;

  const normalized = value.trim().toLowerCase();
  const match =
    radios.find((radio) => {
      const opt = optionLabelFor(radio).toLowerCase();
      const val = (radio.value || '').toLowerCase();
      return (
        opt === normalized ||
        val === normalized ||
        opt.includes(normalized) ||
        normalized.includes(opt) ||
        (normalized === 'no' && (val === 'false' || opt === 'no')) ||
        (normalized === 'yes' && (val === 'true' || opt === 'yes'))
      );
    }) || null;

  if (!match) return false;
  match.focus();
  match.checked = true;
  match.click();
  match.dispatchEvent(new Event('input', { bubbles: true }));
  match.dispatchEvent(new Event('change', { bubbles: true }));
  return match.checked;
}

function fillCheckbox(el: HTMLInputElement, value: string): boolean {
  const shouldCheck = /^(true|yes|1|on|checked)$/i.test(value.trim());
  if (el.checked !== shouldCheck) {
    el.click();
  }
  el.checked = shouldCheck;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return el.checked === shouldCheck;
}

export type FillResult = {
  filled: string[];
  skippedFiles: string[];
  failed: string[];
};

export async function fillFormFields(
  answers: Array<{ fieldId: string; selector?: string; value: string }>,
  fields: NormalizedField[],
): Promise<FillResult> {
  const filled: string[] = [];
  const skippedFiles: string[] = [];
  const failed: string[] = [];
  const byId = new Map(fields.map((f) => [f.id, f]));

  for (const answer of answers) {
    const meta = byId.get(answer.fieldId);
    const selector = answer.selector || meta?.selector;
    const label = meta?.label || answer.fieldId;
    if (!selector) {
      failed.push(label);
      continue;
    }

    if (meta?.type === 'file' || /type=["']?file/i.test(selector)) {
      skippedFiles.push(label);
      continue;
    }

    if (meta?.type === 'radio' || /\[type=["']?radio["']?\]/i.test(selector)) {
      if (fillRadioGroup(selector, answer.value)) {
        filled.push(label);
      } else {
        failed.push(label);
      }
      continue;
    }

    const el = document.querySelector(selector) as HTMLElement | null;
    if (!el || isOurWidget(el)) {
      failed.push(label);
      continue;
    }

    if (
      el instanceof HTMLButtonElement ||
      (el instanceof HTMLInputElement &&
        ['submit', 'button', 'image'].includes(el.type))
    ) {
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === 'file') {
      skippedFiles.push(label);
      continue;
    }

    if (el instanceof HTMLSelectElement) {
      const needle = answer.value.toLowerCase().trim();
      const match = Array.from(el.options).find((opt) => {
        const text = (opt.textContent || '').trim().toLowerCase();
        const val = opt.value.toLowerCase();
        return (
          val === needle ||
          text === needle ||
          text.includes(needle) ||
          needle.includes(text)
        );
      });
      if (match) {
        el.value = match.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push(label);
      } else {
        failed.push(label);
      }
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (fillCheckbox(el, answer.value)) {
        filled.push(label);
      } else {
        failed.push(label);
      }
      continue;
    }

    if (el.isContentEditable || el.getAttribute('role') === 'textbox') {
      el.focus();
      el.textContent = answer.value;
      el.dispatchEvent(
        new InputEvent('input', { bubbles: true, data: answer.value }),
      );
      filled.push(label);
      continue;
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      let ok = false;
      if (isLocationField(meta, el)) {
        ok = await fillLocationTypeahead(el, answer.value);
      } else {
        ok = await fillTextControl(el, answer.value);
      }
      if (ok) {
        filled.push(label);
      } else {
        failed.push(label);
      }
    }
  }

  return { filled, skippedFiles, failed };
}

export type EmptyFieldAudit = {
  label: string;
  required: boolean;
  type: string;
};

/** Scan the live form for empty required (and notable optional) controls after fill. */
export function auditEmptyRequiredFields(
  knownFields?: NormalizedField[],
): EmptyFieldAudit[] {
  const detected = knownFields?.length ? knownFields : detectFormFields();
  const empty: EmptyFieldAudit[] = [];

  for (const field of detected) {
    if (field.type === 'file') continue;
    if (/pronoun/i.test(field.label) && !/use\s*name\s*only/i.test(field.label)) {
      continue;
    }

    try {
      if (field.type === 'radio') {
        const radios = Array.from(
          document.querySelectorAll<HTMLInputElement>(field.selector),
        );
        if (!radios.length) continue;
        const anyChecked = radios.some((r) => r.checked);
        if (!anyChecked && field.required) {
          empty.push({
            label: field.label,
            required: true,
            type: 'radio',
          });
        }
        continue;
      }

      const el = document.querySelector(field.selector) as HTMLElement | null;
      if (!el || isOurWidget(el)) continue;

      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        // Only flag required checkboxes that must be checked.
        if (field.required && !el.checked) {
          empty.push({
            label: field.label,
            required: true,
            type: 'checkbox',
          });
        }
        continue;
      }

      if (el instanceof HTMLSelectElement) {
        const value = (el.value || '').trim();
        if (!value && field.required) {
          empty.push({
            label: field.label,
            required: true,
            type: 'select',
          });
        }
        continue;
      }

      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const value = (el.value || '').trim();
        if (!value && field.required) {
          empty.push({
            label: field.label,
            required: true,
            type: field.type,
          });
        }
      }
    } catch {
      // ignore bad selectors
    }
  }

  return empty;
}

/**
 * Stop widget clicks from bubbling to the host page (e.g. Naukri Apply under the FAB).
 * Must be attached to a host element *outside* the React root, in the *bubble* phase —
 * otherwise React never receives the click and the panel won't open.
 */
export function installHostClickShield(host: HTMLElement) {
  const stop = (event: Event) => {
    event.stopPropagation();
  };
  for (const type of [
    'click',
    'mousedown',
    'mouseup',
    'pointerdown',
    'pointerup',
  ] as const) {
    host.addEventListener(type, stop, false);
  }
}
