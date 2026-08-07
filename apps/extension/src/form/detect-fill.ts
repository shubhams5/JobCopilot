import type { NormalizedField, NormalizedFieldType } from '../shared/types';

function cssPath(el: Element): string {
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
  }
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node.nodeType === 1 && parts.length < 5) {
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
    return 'text';
  }
  if (el.isContentEditable) return 'textarea';
  return 'unknown';
}

function isVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function detectFormFields(): NormalizedField[] {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select, [contenteditable="true"]',
    ),
  );

  const fields: NormalizedField[] = [];
  let index = 0;
  for (const el of nodes) {
    if (!isVisible(el)) continue;
    const type = mapType(el);
    if (type === 'password') continue;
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
  return fields;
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
    if (!el) continue;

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

    if (el.isContentEditable) {
      el.textContent = answer.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      filled.push(meta?.label || answer.fieldId);
      continue;
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.focus();
      el.value = answer.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push(meta?.label || answer.fieldId);
    }
  }

  return { filled, skippedFiles };
}
