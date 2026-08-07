import type { NormalizedField, NormalizedFieldType } from '../shared/types';

function cssPath(el: Element): string {
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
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

function labelFor(el: HTMLElement): string {
  const id = el.getAttribute('id');
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor?.textContent) {
      return byFor.textContent.replace(/\s+/g, ' ').trim();
    }
  }
  const wrapping = el.closest('label');
  if (wrapping?.textContent) {
    return wrapping.textContent.replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  const aria = el.getAttribute('aria-label');
  if (aria) return aria.trim();
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelEl = document.getElementById(labelledBy);
    if (labelEl?.textContent) {
      return labelEl.textContent.replace(/\s+/g, ' ').trim();
    }
  }
  // Naukri chatbot: question text often sits just above the input.
  const prev = el.previousElementSibling as HTMLElement | null;
  if (prev?.textContent && prev.textContent.trim().length > 3) {
    return prev.textContent.replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  const parentText = el.parentElement?.innerText?.split('\n').map((l) => l.trim()).filter(Boolean) ?? [];
  const questionish = [...parentText]
    .reverse()
    .find(
      (line) =>
        line.length > 8 &&
        line.length < 180 &&
        !/^(save|apply|submit|cancel|next|hi )/i.test(line),
    );
  if (questionish) return questionish;

  const placeholder = el.getAttribute('placeholder');
  if (placeholder) return placeholder.trim();
  const name = el.getAttribute('name');
  if (name) return name.replace(/[_-]+/g, ' ');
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
  return 'unknown';
}

function isOurWidget(el: Element): boolean {
  return Boolean(el.closest('#jobcopilot-root, [data-jobcopilot-widget]'));
}

function isVisible(el: HTMLElement): boolean {
  if (isOurWidget(el)) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.opacity === '0' ||
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return false;
  }
  const rects = el.getClientRects();
  if (!rects.length) return false;
  // Allow small but real inputs inside drawers (Naukri chat apply).
  return rects[0].width >= 2 && rects[0].height >= 2;
}

function collectRoots(): ParentNode[] {
  const roots: ParentNode[] = [document];
  const drawers = document.querySelectorAll(
    '[class*="drawer" i], [class*="Drawer" i], [class*="modal" i], [class*="Modal" i], [class*="chatbot" i], [class*="Chatbot" i], [class*="questionnaire" i], [class*="apply" i], [role="dialog"], [role="complementary"], aside',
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
].join(', ');

function scanRoot(root: ParentNode, fields: NormalizedField[], indexStart: number) {
  let index = indexStart;
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FIELD_SELECTOR));
  for (const el of nodes) {
    if (!isVisible(el)) continue;
    const type = mapType(el);
    if (type === 'password' || type === 'unknown') continue;
    if (fields.some((f) => f.selector && document.querySelector(f.selector) === el)) {
      continue;
    }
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

    fields.push({
      id: `field-${index++}`,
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
  // Prefer drawer/dialog roots first so Naukri apply chat wins over page chrome.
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
    if (last.length > 0) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return last;
}

export function fillFormFields(
  answers: Array<{ fieldId: string; selector?: string; value: string }>,
  fields: NormalizedField[],
): { filled: string[]; skippedFiles: string[] } {
  const filled: string[] = [];
  const skippedFiles: string[] = [];
  const byId = new Map(fields.map((f) => [f.id, f]));

  for (const answer of answers) {
    const meta = byId.get(answer.fieldId);
    const selector = answer.selector || meta?.selector;
    if (!selector) continue;
    const el = document.querySelector(selector) as HTMLElement | null;
    if (!el || isOurWidget(el)) continue;

    // Hard rule: never click Apply / Submit / Save buttons.
    if (
      el instanceof HTMLButtonElement ||
      (el instanceof HTMLInputElement &&
        ['submit', 'button', 'image'].includes(el.type))
    ) {
      continue;
    }

    if (meta?.type === 'file' || (el instanceof HTMLInputElement && el.type === 'file')) {
      skippedFiles.push(meta?.label || answer.fieldId);
      continue;
    }

    if (el instanceof HTMLSelectElement) {
      const match = Array.from(el.options).find(
        (opt) =>
          opt.value.toLowerCase() === answer.value.toLowerCase() ||
          (opt.textContent || '').trim().toLowerCase() ===
            answer.value.toLowerCase(),
      );
      if (match) {
        el.value = match.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push(meta?.label || answer.fieldId);
      }
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      el.checked = /^(true|yes|1|on)$/i.test(answer.value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push(meta?.label || answer.fieldId);
      continue;
    }

    if (el.isContentEditable || el.getAttribute('role') === 'textbox') {
      el.focus();
      el.textContent = answer.value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: answer.value }));
      filled.push(meta?.label || answer.fieldId);
      continue;
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.focus();
      const nativeSetter = Object.getOwnPropertyDescriptor(
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype,
        'value',
      )?.set;
      nativeSetter?.call(el, answer.value);
      el.value = answer.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push(meta?.label || answer.fieldId);
    }
  }

  return { filled, skippedFiles };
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
