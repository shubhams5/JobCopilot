import { Injectable } from '@nestjs/common';
import { Page } from 'playwright';
import {
  NormalizedField,
  NormalizedFieldType,
} from './normalized-field';

@Injectable()
export class FormDetectorService {
  async detect(page: Page): Promise<NormalizedField[]> {
    const raw = await page.evaluate(() => {
      const controls = Array.from(
        document.querySelectorAll('input, textarea, select'),
      ) as Array<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >;

      const isVisible = (el: Element) => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          rect.width > 0 &&
          rect.height > 0
        );
      };

      const labelFor = (el: HTMLElement) => {
        const id = el.getAttribute('id');
        if (id) {
          const byFor = document.querySelector(
            `label[for="${CSS.escape(id)}"]`,
          );
          if (byFor?.textContent?.trim()) {
            return byFor.textContent.trim();
          }
        }
        const parentLabel = el.closest('label');
        if (parentLabel?.textContent?.trim()) {
          return parentLabel.textContent.trim().replace(/\s+/g, ' ');
        }
        return (
          el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('name') ||
          el.getAttribute('id') ||
          'Untitled field'
        );
      };

      return controls.filter(isVisible).map((el, index) => {
        const tag = el.tagName.toLowerCase();
        const inputType =
          tag === 'input'
            ? ((el as HTMLInputElement).type || 'text').toLowerCase()
            : tag;
        const name = el.getAttribute('name') || undefined;
        const idAttr = el.getAttribute('id') || undefined;
        let selector = '';
        if (idAttr) {
          selector = `#${CSS.escape(idAttr)}`;
        } else if (name) {
          selector = `${tag}[name="${name.replace(/"/g, '\\"')}"]`;
        } else {
          selector = `${tag} >> nth=${index}`;
        }

        const options =
          tag === 'select'
            ? Array.from((el as HTMLSelectElement).options).map(
                (option) => option.textContent?.trim() || option.value,
              )
            : undefined;

        const accept = el.getAttribute('accept') || undefined;
        const container = el.closest('fieldset, section, .field, .form-group, div');
        const context = container?.textContent
          ? container.textContent.replace(/\s+/g, ' ').trim().slice(0, 200)
          : undefined;

        return {
          index,
          name,
          idAttr,
          selector,
          inputType,
          label: labelFor(el),
          required:
            el.hasAttribute('required') ||
            el.getAttribute('aria-required') === 'true',
          options,
          accept,
          context,
        };
      });
    });

    return raw.map((item, index) => ({
      id: item.idAttr || item.name || `field_${index}`,
      name: item.name,
      selector: item.selector,
      type: mapInputType(item.inputType),
      label: item.label,
      required: item.required,
      options: item.options,
      accept: item.accept,
      context: item.context,
    }));
  }
}

function mapInputType(inputType: string): NormalizedFieldType {
  switch (inputType) {
    case 'textarea':
      return 'textarea';
    case 'select':
    case 'select-one':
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
