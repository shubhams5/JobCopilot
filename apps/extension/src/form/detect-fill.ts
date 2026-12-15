import type { NormalizedField, NormalizedFieldType } from "../shared/types";
import {
  NAUKRI_CHATBOT_BOT_ITEM_SELECTOR,
  NAUKRI_CHATBOT_DRAWER_SELECTOR,
  extractNaukriChatbotQuestion,
  fillNaukriChatbotInput,
  isInNaukriChatbotDrawer,
  isNaukriChatbotUploader,
  naukriChatbotSelectorFor,
} from "../sites/naukri-chatbot.ts";
import { isFinalSubmitLabel } from "./fill-policy.ts";

function cssPath(el: Element): string {
  const naukriSelector = naukriChatbotSelectorFor(el);
  if (naukriSelector) {
    return naukriSelector;
  }
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
  }
  const name = el.getAttribute("name");
  const tag = el.tagName.toLowerCase();
  if (name && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
    const type = el instanceof HTMLInputElement ? (el.type || "text").toLowerCase() : tag;
    if (type === "radio") {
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
        .join(".")}`;
    }
    const parentElement: Element | null = node.parentElement;
    if (parentElement) {
      const siblings = Array.from(parentElement.children).filter((sibling: Element) => sibling.tagName === node!.tagName);
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
    }
    parts.unshift(part);
    node = parentElement;
  }
  return parts.join(" > ");
}

function cleanLabelText(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 240);
}

/** Strip intl-phone country dumps and prose that leaked into labels. */
function sanitizeFieldLabel(raw: string): string {
  let text = cleanLabelText(raw);
  if (!text) return "Field";

  // Intl phone widgets concatenate every country into the label.
  const plusCount = (text.match(/\+\d/g) || []).length;
  if (plusCount >= 2 || /\+91.*United States|\+1.*United Kingdom|United States\+1/i.test(text)) {
    if (/phone|mobile|tel/i.test(text)) return "Phone";
    if (/email/i.test(text)) return "Email";
  }

  // "Summary (Optional)Senior Software Engineer with ~6 years..." → Summary
  const summaryHead = text.match(/^(summary(\s*\(optional\))?|professional\s*summary|about\s*(you|me)|short\s*bio)\b/i);
  if (summaryHead) {
    return summaryHead[1].replace(/\s+/g, " ").trim();
  }

  // "Phone*+91United..." after partial clean
  text = text
    .split(/\+\d{1,3}(?=[A-Z])/)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > 100) {
    const cut = text.slice(0, 100);
    const stop = cut.search(/[.?!]/);
    text = stop > 20 ? cut.slice(0, stop) : cut;
  }
  return text.slice(0, 120) || "Field";
}

/** Lever / Greenhouse / Ashby / LinkedIn Easy Apply style question wrappers. */
function applicationQuestionLabel(el: HTMLElement): string | null {
  const block = el.closest('.application-question, [class*="application-question"], fieldset, [data-qa*="question"], .form-group, .field, li, [class*="form-field"], .fb-dash-form-element, [class*="fb-dash-form"], .jobs-easy-apply-form-section__grouping, [class*="form-section__grouping"], [data-automation-id="formField"], [data-automation-id*="formField"]');
  if (!block) return null;

  const labelEl = block.querySelector('.application-label, [class*="application-label"], legend, .label, label.question, [class*="question-label"], [class*="field-label"], .fb-dash-form-element__label, [class*="fb-dash-form-element__label"], label');
  if (labelEl?.textContent) {
    const text = sanitizeFieldLabel(labelEl.textContent);
    if (text && !/^(yes|no)$/i.test(text) && text.length > 2) {
      return text;
    }
  }

  const clone = block.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('input, textarea, select, button, .application-answer, [role="listbox"], [class*="dropdown"], [class*="country"]').forEach((node) => node.remove());
  const text = sanitizeFieldLabel(clone.textContent || "");
  if (text && text.length > 3 && text.length < 120 && !/^(yes|no)$/i.test(text)) {
    return text;
  }
  return null;
}

function optionLabelFor(el: HTMLElement): string {
  const wrapping = el.closest("label");
  if (wrapping?.textContent) {
    return cleanLabelText(wrapping.textContent);
  }
  const id = el.getAttribute("id");
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor?.textContent) {
      return cleanLabelText(byFor.textContent);
    }
  }
  return (el.getAttribute("value") || "").trim();
}

function labelFor(el: HTMLElement): string {
  const naukriQuestion = extractNaukriChatbotQuestion(el);
  if (naukriQuestion) return naukriQuestion;

  const question = applicationQuestionLabel(el);
  if (question) return question;

  const id = el.getAttribute("id");
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor?.textContent) {
      const text = sanitizeFieldLabel(byFor.textContent);
      if (text && !/^(yes|no)$/i.test(text)) return text;
    }
  }

  const wrapping = el.closest("label");
  if (wrapping?.textContent) {
    const text = sanitizeFieldLabel(wrapping.textContent);
    if (!(el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox"))) {
      return text;
    }
  }

  const aria = el.getAttribute("aria-label");
  if (aria) return sanitizeFieldLabel(aria);
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const labelEl = document.getElementById(labelledBy);
    if (labelEl?.textContent) {
      return sanitizeFieldLabel(labelEl.textContent);
    }
  }

  const prev = el.previousElementSibling as HTMLElement | null;
  if (prev?.textContent && prev.textContent.trim().length > 3) {
    return sanitizeFieldLabel(prev.textContent);
  }

  const parentText =
    el.parentElement?.innerText
      ?.split("\n")
      .map((l) => l.trim())
      .filter(Boolean) ?? [];
  const questionish = [...parentText].reverse().find((line) => line.length > 8 && line.length < 180 && !/^(save|apply|submit|cancel|next|hi |yes|no)$/i.test(line));
  if (questionish) return sanitizeFieldLabel(questionish);

  const placeholder = el.getAttribute("placeholder");
  if (placeholder) return sanitizeFieldLabel(placeholder);
  const name = el.getAttribute("name");
  if (name) return sanitizeFieldLabel(name.replace(/[_\[\]]+/g, " "));
  return "Field";
}

function isCountryCodeControl(el: HTMLElement, label: string): boolean {
  const name = (el.getAttribute("name") || "").toLowerCase();
  const hay = `${label} ${name} ${el.className}`;
  if (/country.?code|dial.?code|phone.?country|calling.?code/i.test(hay)) {
    return true;
  }
  if (el instanceof HTMLSelectElement) {
    const sample = Array.from(el.options)
      .slice(0, 12)
      .map((opt) => (opt.textContent || opt.value).trim());
    const countryish = sample.filter((t) => /\+\d{1,3}/.test(t) || /united states|india|united kingdom/i.test(t));
    if (countryish.length >= 3) return true;
  }
  return false;
}

function isPhoneField(field: NormalizedField): boolean {
  return field.type === "phone" || /^(phone|mobile|tel)\b/i.test(field.label) || /phone|mobile|tel/i.test(field.name ?? "");
}

function dedupePhoneFields(fields: NormalizedField[]): NormalizedField[] {
  const phones = fields.filter((field) => isPhoneField(field));
  if (phones.length <= 1) return fields;
  const keep = phones.find((field) => field.type === "phone") || phones.find((field) => /tel|phone|mobile/i.test(field.name ?? "")) || phones[0];
  const drop = new Set(phones.filter((field) => field !== keep).map((f) => f.id));
  return fields.filter((field) => !drop.has(field.id));
}

function mapType(el: HTMLElement): NormalizedFieldType {
  const role = el.getAttribute("role");
  if (role === "combobox" || role === "listbox") return "select";
  if (role === "radio") return "radio";
  if (role === "checkbox") return "checkbox";
  if (el instanceof HTMLTextAreaElement) return "textarea";
  if (el instanceof HTMLSelectElement) return "select";
  if (el instanceof HTMLInputElement) {
    const t = (el.type || "text").toLowerCase();
    if (t === "email") return "email";
    if (t === "tel") return "phone";
    if (t === "number") return "number";
    if (t === "date") return "date";
    if (t === "file") return "file";
    if (t === "checkbox") return "checkbox";
    if (t === "radio") return "radio";
    if (t === "password") return "password";
    if (t === "submit" || t === "button" || t === "image" || t === "reset") {
      return "unknown";
    }
    return "text";
  }
  if (role === "textbox" || el.isContentEditable) {
    return "textarea";
  }
  return "unknown";
}

function isOurWidget(el: Element): boolean {
  if (el.closest("#jobcopilot-root, [data-jobcopilot-widget]")) {
    return true;
  }
  const root = typeof el.getRootNode === "function" ? el.getRootNode() : null;
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    const host = root.host;
    return host.id === "jobcopilot-root" || host.hasAttribute("data-jobcopilot-host");
  }
  return false;
}

/** Pronoun grids: skip all options except "Use name only". */
function isPronounField(label: string, option?: string): boolean {
  const opt = (option || "").trim();
  if (/use\s*name\s*only/i.test(opt) || /use\s*name\s*only/i.test(label)) {
    return false; // keep — we map this checkbox
  }
  const hay = `${label} ${opt}`.toLowerCase();
  return /\bpronoun/i.test(hay) || /^(he\/him|she\/her|they\/them|xe\/xem|ze\/zir|ey\/em|hir\/hir|fae\/faer|hu\/hu|custom)$/i.test(opt);
}

function isUseNameOnlyCheckbox(label: string, option?: string): boolean {
  return /use\s*name\s*only/i.test(`${label} ${option ?? ""}`);
}

/** Surfaces where ATS / Easy Apply host the live questions. */
const APPLY_OVERLAY_SELECTOR = [".jobs-easy-apply-modal", ".jobs-easy-apply-content", '[class*="jobs-easy-apply" i]', '[class*="easy-apply" i]', '[class*="EasyApply" i]', NAUKRI_CHATBOT_DRAWER_SELECTOR, '[aria-modal="true"]', '[role="dialog"]'].join(", ");

const APPLY_CONTAINER_SELECTOR = [
  APPLY_OVERLAY_SELECTOR,
  '[class*="drawer" i]',
  '[class*="Drawer" i]',
  '[class*="modal" i]',
  '[class*="Modal" i]',
  '[class*="chatbot" i]',
  '[class*="Chatbot" i]',
  '[class*="questionnaire" i]',
  '[class*="apply" i]',
  "form",
  '[role="complementary"]',
  "aside",
  ".application-form",
  "#application-form",
  ".fb-dash-form-element",
  '[class*="fb-dash-form" i]',
  ".jobs-easy-apply-form-section__grouping",
  '[class*="form-section__grouping" i]',
].join(", ");

function elementIsDisplayed(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  const rects = el.getClientRects();
  return rects.length > 0 && rects[0].width > 0 && rects[0].height > 0;
}

/** True when control sits in an open apply modal / accordion / dialog. */
function inApplySurface(el: Element): boolean {
  return Boolean(
    el.closest(
      [
        APPLY_OVERLAY_SELECTOR,
        '[class*="drawer" i]',
        '[class*="modal" i]',
        '[class*="Modal" i]',
        '[class*="chatbot" i]',
        '[class*="questionnaire" i]',
        ".application-form",
        "#application-form",
        "details[open]",
        '[class*="accordion" i][aria-expanded="true"]',
        '[class*="Accordion" i][aria-expanded="true"]',
      ].join(", "),
    ),
  );
}

function labelOrGroupVisible(el: HTMLElement): boolean {
  const label = el.closest("label") || (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null);
  if (label instanceof HTMLElement && elementIsDisplayed(label)) return true;

  const group = el.closest(["fieldset", ".fb-dash-form-element", '[class*="fb-dash-form" i]', ".jobs-easy-apply-form-section__grouping", '[class*="form-section__grouping" i]', ".application-question", '[class*="application-question"]', '[class*="form-field"]', ".form-group", "li"].join(", "));
  return group instanceof HTMLElement && elementIsDisplayed(group);
}

function isVisible(el: HTMLElement): boolean {
  if (isOurWidget(el)) return false;
  if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
    return false;
  }

  const style = window.getComputedStyle(el);
  const hiddenByCss = style.display === "none" || style.visibility === "hidden" || el.getAttribute("aria-hidden") === "true";

  if (hiddenByCss) {
    // LinkedIn / ATS often nest live controls under aria-hidden wrappers while
    // the visible label/group remains on-screen — keep those when in apply UI.
    if (!(inApplySurface(el) && labelOrGroupVisible(el))) {
      return false;
    }
  }

  // Native radios/checkboxes are often visually tiny or opacity-styled — still fillable.
  if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) {
    const rects = el.getClientRects();
    if (!rects.length) {
      if (labelOrGroupVisible(el)) return true;
      return el.offsetParent !== null || style.position === "fixed";
    }
    return true;
  }

  // Easy Apply / custom widgets: clipped / opacity-0 native inputs behind UI.
  if (inApplySurface(el) && labelOrGroupVisible(el)) {
    return true;
  }

  if (style.opacity === "0") return false;
  const rects = el.getClientRects();
  if (!rects.length) return false;
  return rects[0].width >= 2 && rects[0].height >= 2;
}

function pushOpenShadowRoots(host: Element, into: ParentNode[]) {
  if (host.id === "jobcopilot-root" || host.hasAttribute("data-jobcopilot-host")) {
    return;
  }
  const root = host.shadowRoot;
  if (!root) return;
  into.push(root);
  for (const nested of Array.from(root.querySelectorAll("*"))) {
    if (nested instanceof Element && nested.shadowRoot) {
      pushOpenShadowRoots(nested, into);
    }
  }
}

function collectOpenShadowRoots(from: ParentNode): ParentNode[] {
  const roots: ParentNode[] = [];
  const scope = from instanceof Document || from instanceof ShadowRoot || from instanceof Element ? from : document;
  for (const el of Array.from(scope.querySelectorAll("*"))) {
    if (el instanceof Element && el.shadowRoot) {
      pushOpenShadowRoots(el, roots);
    }
  }
  return roots;
}

function isLikelyOpenOverlay(node: Element): boolean {
  if (!(node instanceof HTMLElement) || isOurWidget(node)) return false;
  if (node.getAttribute("aria-hidden") === "true") return false;
  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return false;
  // Prefer overlays that actually paint something (modals / drawers).
  const rect = node.getBoundingClientRect();
  return rect.width >= 80 && rect.height >= 80;
}

let inaccessibleFrames = 0;

export function inaccessibleFrameCount(): number {
  return inaccessibleFrames;
}

function collectFrameDocuments(doc: Document, depth: number, into: ParentNode[]) {
  if (depth > 2) return;
  for (const frame of Array.from(doc.querySelectorAll("iframe"))) {
    try {
      const child = frame.contentDocument;
      if (!child?.body) continue;
      into.push(child);
      collectFrameDocuments(child, depth + 1, into);
    } catch {
      inaccessibleFrames += 1;
    }
  }
}

function collectRoots(): ParentNode[] {
  inaccessibleFrames = 0;
  const easyApply = Array.from(document.querySelectorAll([".jobs-easy-apply-modal", ".jobs-easy-apply-content", '[class*="jobs-easy-apply" i]', '[class*="easy-apply" i]', '[class*="EasyApply" i]'].join(", "))).filter(isLikelyOpenOverlay);

  const naukriDrawer = Array.from(document.querySelectorAll(NAUKRI_CHATBOT_DRAWER_SELECTOR)).filter(isLikelyOpenOverlay);

  const dialogs = Array.from(document.querySelectorAll('[aria-modal="true"], [role="dialog"]')).filter(isLikelyOpenOverlay);

  // Prefer Easy Apply surfaces or Naukri's chat drawer; otherwise any open dialog/modal.
  const preferApplyOnly = easyApply.length ? easyApply : naukriDrawer.length ? naukriDrawer : dialogs;

  // When Easy Apply / a dialog is open, scope to it so job-search chrome is ignored.
  const primary: ParentNode[] = preferApplyOnly.length ? preferApplyOnly : [document, ...Array.from(document.querySelectorAll(APPLY_CONTAINER_SELECTOR))];

  const roots: ParentNode[] = [];
  const seen = new Set<ParentNode>();
  collectFrameDocuments(document, 0, primary);
  for (const node of primary) {
    if (seen.has(node)) continue;
    seen.add(node);
    roots.push(node);
    for (const shadow of collectOpenShadowRoots(node)) {
      if (seen.has(shadow)) continue;
      seen.add(shadow);
      roots.push(shadow);
    }
  }
  return roots;
}

export function hasOpenApplySurface(): boolean {
  return Array.from(document.querySelectorAll(APPLY_OVERLAY_SELECTOR)).some(isLikelyOpenOverlay);
}

const FIELD_SELECTOR = ['input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])', "textarea", "select", '[contenteditable="true"]', '[role="textbox"]', '[role="combobox"]', '[role="radio"]', '[role="checkbox"]'].join(", ");

function pushField(fields: NormalizedField[], index: number, partial: Omit<NormalizedField, "id">): number {
  fields.push({
    ...partial,
    id: `field-${index}`,
    label: sanitizeFieldLabel(partial.label).slice(0, 200),
  });
  return index + 1;
}

function findYesNoPair(block: Element): { yes: HTMLElement; no: HTMLElement } | null {
  const clickables = Array.from(block.querySelectorAll<HTMLElement>('button, [role="button"], [role="radio"], [role="checkbox"], label, span[tabindex], div[tabindex], a')).filter((node) => !isOurWidget(node) && isVisible(node));

  const yes = clickables.find((node) => /^(yes|y)$/i.test((node.textContent || "").trim()));
  const no = clickables.find((node) => /^(no|n)$/i.test((node.textContent || "").trim()));
  if (!yes || !no || yes === no) return null;
  // Avoid treating submit rows as yes/no.
  if (/submit|apply|save|continue/i.test((yes.textContent || "") + (no.textContent || ""))) {
    return null;
  }
  return { yes, no };
}

function detectCustomYesNoToggles(root: ParentNode, fields: NormalizedField[], indexStart: number): number {
  let index = indexStart;
  const blocks = Array.from(
    (root as ParentNode & { querySelectorAll: typeof document.querySelectorAll }).querySelectorAll(
      '.application-question, [class*="application-question"], fieldset, [data-qa*="question"], .form-group, li, [class*="question"], [class*="form-field"], .fb-dash-form-element, [class*="fb-dash-form"], .jobs-easy-apply-form-section__grouping, [class*="form-section__grouping"]',
    ),
  );

  for (const block of blocks) {
    if (!(block instanceof HTMLElement) || isOurWidget(block)) continue;
    // Skip if native radios already covered this block.
    if (block.querySelector('input[type="radio"]')) continue;

    const pair = findYesNoPair(block);
    if (!pair) continue;

    const label = sanitizeFieldLabel(applicationQuestionLabel(pair.yes) || block.querySelector('.application-label, legend, label, [class*="label"]')?.textContent || "Yes / No question") || "Yes / No question";

    if (isPronounField(label)) continue;
    if (fields.some((f) => f.label === label && f.type === "radio")) continue;

    const marker = `jc-yesno-${index}`;
    block.setAttribute("data-jc-yesno", marker);

    index = pushField(fields, index, {
      name: undefined,
      selector: `[data-jc-yesno="${marker}"]`,
      type: "radio",
      label,
      required: /\*/.test(label) || /required/i.test(block.className),
      options: ["Yes", "No"],
    });
  }
  return index;
}

function querySelectorAllDeep(selector: string, from: ParentNode = document): HTMLElement[] {
  const roots: ParentNode[] = [from, ...collectOpenShadowRoots(from)];
  const found: HTMLElement[] = [];
  const seen = new Set<Element>();
  for (const root of roots) {
    for (const el of Array.from(root.querySelectorAll(selector))) {
      if (!(el instanceof HTMLElement) || seen.has(el)) continue;
      seen.add(el);
      found.push(el);
    }
  }
  return found;
}

function scanRoot(root: ParentNode, fields: NormalizedField[], indexStart: number) {
  let index = indexStart;
  const nodes = querySelectorAllDeep(FIELD_SELECTOR, root);
  const seenRadioNames = new Set<string>();
  const seenCustomRadioGroups = new Set<Element>();
  const seenElements = new WeakSet<Element>();

  for (const el of nodes) {
    if (seenElements.has(el)) continue;
    if (isNaukriChatbotUploader(el)) {
      seenElements.add(el);
      continue;
    }
    if (!isVisible(el)) continue;
    const type = mapType(el);
    if (type === "password" || type === "unknown") continue;

    // TODO: Naukri chat-drawer questions with options (chips, radio buttons) are left
    // on the generic radio/toggle path below until sample HTML is available.

    const earlyLabel = labelFor(el);
    if (isCountryCodeControl(el, earlyLabel)) {
      seenElements.add(el);
      continue;
    }

    // Group radios by name into one field with Yes/No (or other) options.
    if (el instanceof HTMLInputElement && el.type === "radio") {
      const name = el.getAttribute("name");
      if (!name || seenRadioNames.has(name)) continue;
      seenRadioNames.add(name);

      const group = querySelectorAllDeep(`input[type="radio"][name="${CSS.escape(name)}"]`, root).filter((node): node is HTMLInputElement => node instanceof HTMLInputElement);
      group.forEach((node) => seenElements.add(node));

      const options = group.map((node) => optionLabelFor(node) || node.value).filter(Boolean);
      const label = labelFor(el);
      if (isPronounField(label, options.join(" "))) {
        continue;
      }

      index = pushField(fields, index, {
        name,
        selector: `input[type="radio"][name="${CSS.escape(name)}"]`,
        type: "radio",
        label,
        required: el.hasAttribute("required") || el.getAttribute("aria-required") === "true" || /\*/.test(label),
        options,
      });
      continue;
    }

    if (el.getAttribute("role") === "radio") {
      const group = el.closest('[role="radiogroup"]') ?? el.parentElement;
      if (!group || seenCustomRadioGroups.has(group)) continue;
      seenCustomRadioGroups.add(group);
      const marker = `jc-radiogroup-${index}`;
      group.setAttribute("data-jc-radiogroup", marker);
      const options = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
        .map((option) => option.getAttribute("aria-label") || option.innerText || "")
        .map((option) => option.trim())
        .filter(Boolean);
      const label =
        group.getAttribute("aria-label") ||
        group
          .getAttribute("aria-labelledby")
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent || "")
          .join(" ") ||
        labelFor(el);
      if (isPronounField(label, options.join(" "))) continue;
      Array.from(group.querySelectorAll('[role="radio"]')).forEach((radio) => seenElements.add(radio));
      index = pushField(fields, index, {
        name: undefined,
        selector: `[data-jc-radiogroup="${marker}"] [role="radio"]`,
        type: "radio",
        label,
        required: group.getAttribute("aria-required") === "true" || /\*/.test(label),
        options,
      });
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === "checkbox") {
      const option = optionLabelFor(el);
      const label = labelFor(el);
      if (isPronounField(label, option)) {
        seenElements.add(el);
        continue;
      }
      if (isUseNameOnlyCheckbox(label, option)) {
        seenElements.add(el);
        index = pushField(fields, index, {
          name: el.getAttribute("name") ?? undefined,
          selector: cssPath(el),
          type: "checkbox",
          label: "Use name only",
          required: false,
          options: ["Yes", "No"],
        });
        continue;
      }
    }

    if (
      fields.some((f) => {
        try {
          return f.selector && querySelectorAllDeep(f.selector, root)[0] === el;
        } catch {
          return false;
        }
      })
    ) {
      continue;
    }

    seenElements.add(el);
    const label = labelFor(el);
    const name = el.getAttribute("name") ?? undefined;
    const required = el.hasAttribute("required") || el.getAttribute("aria-required") === "true" || /\*/.test(label);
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
      label,
      required,
      options,
    });
  }

  index = detectCustomYesNoToggles(root, fields, index);
  return index;
}

export function watchFormChanges(onChange: () => void): () => void {
  let timer = 0;
  const observer = new MutationObserver((mutations) => {
    const meaningful = mutations.some((mutation) => {
      const target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
      if (target?.closest("#jobcopilot-root, [data-jobcopilot-widget]")) return false;
      const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
      return nodes.some((node) => {
        if (!(node instanceof Element)) return false;
        if (node.closest("#jobcopilot-root, [data-jobcopilot-widget]")) return false;
        return (
          node.matches(FIELD_SELECTOR) ||
          Boolean(node.querySelector(FIELD_SELECTOR)) ||
          node.matches(NAUKRI_CHATBOT_BOT_ITEM_SELECTOR) ||
          Boolean(node.querySelector(NAUKRI_CHATBOT_BOT_ITEM_SELECTOR))
        );
      });
    });
    if (!meaningful) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(onChange, 400);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}

export function detectFormFields(): NormalizedField[] {
  const fields: NormalizedField[] = [];
  let index = 0;
  const roots = collectRoots();
  for (const root of roots) {
    index = scanRoot(root, fields, index);
  }
  return dedupePhoneFields(fields);
}

/** Retry detection while drawers/chat apply panels animate in. */
export async function detectFormFieldsWithRetry(attempts = 5, delayMs = 200): Promise<NormalizedField[]> {
  let last: NormalizedField[] = [];
  for (let i = 0; i < attempts; i += 1) {
    last = detectFormFields();
    const applyOpen = hasOpenApplySurface();
    // Easy Apply steps often have only 1–4 fields — accept those once modal is open.
    if (applyOpen && last.length >= 1) {
      return last;
    }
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

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          resolve();
        }),
      );
      return;
    }
    void sleep(0).then(() => resolve());
  });
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  nativeSetter?.call(el, value);
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true, cancelable: true }));
  el.dispatchEvent(new Event("change", { bubbles: true, cancelable: true }));
  el.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      data: value,
      inputType: "insertText",
    }),
  );
  el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Unidentified" }));
  el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Unidentified" }));
}

const CHAR_FALLBACK_CAP = 80;

type TextFillOutcome = { ok: boolean; usedFallback: boolean; fallbackChars: number };

/** Stronger fill for React/Lever controlled inputs; returns whether value stuck. */
async function fillTextControl(el: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<TextFillOutcome> {
  el.focus();
  el.click();
  // Clear first so autofill does not win.
  setNativeValue(el, "");
  await nextFrame();
  setNativeValue(el, value);
  await nextFrame();
  // Brief yield so React can commit before we verify.
  await sleep(10);

  if ((el.value || "").trim() === value.trim()) {
    return { ok: true, usedFallback: false, fallbackChars: 0 };
  }

  // Character-by-character fallback for stubborn controlled inputs.
  // Cap typed length so long cover letters do not take seconds; then bulk-set rest.
  setNativeValue(el, "");
  const typedLen = Math.min(value.length, CHAR_FALLBACK_CAP);
  for (let i = 0; i < typedLen; i += 1) {
    setNativeValue(el, value.slice(0, i + 1));
    await sleep(0);
  }
  if (value.length > CHAR_FALLBACK_CAP) {
    setNativeValue(el, value);
  }
  el.blur();
  el.dispatchEvent(new Event("change", { bubbles: true }));
  const ok = (el.value || "").trim() === value.trim() || (el.value || "").includes(value.slice(0, 8));
  return { ok, usedFallback: true, fallbackChars: typedLen };
}

function isLocationField(meta?: NormalizedField, el?: HTMLElement): boolean {
  const label = `${meta?.label ?? ""} ${meta?.name ?? ""} ${el?.getAttribute("name") ?? ""} ${el?.getAttribute("placeholder") ?? ""}`.toLowerCase();
  return /location|city|where.*based|current\s*location/i.test(label);
}

function findTypeaheadOptions(): HTMLElement[] {
  const selectors = [
    '[role="option"]',
    '[role="listbox"] [role="option"]',
    ".pac-item",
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
      const text = (node.textContent || "").trim();
      if (text.length < 2 || text.length > 120) continue;
      const rects = node.getClientRects();
      if (!rects.length || rects[0].height < 1) continue;
      found.push(node);
    }
  }
  return found;
}

function pickTypeaheadMatch(query: string): HTMLElement | null {
  const options = findTypeaheadOptions();
  if (!options.length) return null;
  const needle = query.toLowerCase();
  return options.find((opt) => (opt.textContent || "").toLowerCase().includes(needle)) || options.find((opt) => needle.split(/\s+/).some((part) => part.length > 2 && (opt.textContent || "").toLowerCase().includes(part))) || options[0] || null;
}

async function waitForTypeaheadMatch(query: string, timeoutMs = 400, intervalMs = 40): Promise<HTMLElement | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const match = pickTypeaheadMatch(query);
    if (match) return match;
    await sleep(intervalMs);
  }
  return pickTypeaheadMatch(query);
}

async function fillLocationTypeahead(el: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<boolean> {
  // Prefer a city-ish query Lever can resolve (e.g. "Pune" from "Pune, India").
  const query = value.split(",")[0]?.trim() || value.trim();
  const chunk = 3;
  el.focus();
  el.click();
  setNativeValue(el, "");
  await nextFrame();

  // Type in short chunks (faster than per-char) to trigger autocomplete.
  for (let i = chunk; i < query.length; i += chunk) {
    setNativeValue(el, query.slice(0, i));
    await sleep(20);
  }
  setNativeValue(el, query);

  const match = await waitForTypeaheadMatch(query);

  if (match) {
    match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    match.click();
    await sleep(50);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  // Fallback: commit typed value with Enter.
  setNativeValue(el, value);
  el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", code: "Enter" }));
  el.blur();
  return (el.value || "").trim().length > 0;
}

function fillRadioGroup(nameSelector: string, value: string): boolean {
  // Custom Yes/No toggle containers marked during detection.
  if (nameSelector.includes("data-jc-yesno")) {
    const root = querySelectorAllDeep(nameSelector)[0] ?? null;
    if (!root) return false;
    const pair = findYesNoPair(root);
    if (!pair) return false;
    const target = /^(yes|y|true|1)$/i.test(value.trim()) ? pair.yes : pair.no;
    target.click();
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  const controls = querySelectorAllDeep(nameSelector);
  const customRadios = controls.filter((node) => node.getAttribute("role") === "radio");
  if (customRadios.length) {
    const normalizedValue = value.trim().toLowerCase();
    const match = customRadios.find((radio) => {
      const option = (radio.getAttribute("aria-label") || radio.innerText || "").toLowerCase().trim();
      return option === normalizedValue || option.includes(normalizedValue) || normalizedValue.includes(option);
    });
    if (!match) return false;
    match.click();
    match.dispatchEvent(new Event("input", { bubbles: true }));
    match.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  const radios = controls.filter((node): node is HTMLInputElement => node instanceof HTMLInputElement);
  if (!radios.length) return false;

  const normalized = value.trim().toLowerCase();
  const match =
    radios.find((radio) => {
      const opt = optionLabelFor(radio).toLowerCase();
      const val = (radio.value || "").toLowerCase();
      return opt === normalized || val === normalized || opt.includes(normalized) || normalized.includes(opt) || (normalized === "no" && (val === "false" || opt === "no")) || (normalized === "yes" && (val === "true" || opt === "yes"));
    }) || null;

  if (!match) return false;
  match.focus();
  match.checked = true;
  match.click();
  match.dispatchEvent(new Event("input", { bubbles: true }));
  match.dispatchEvent(new Event("change", { bubbles: true }));
  return match.checked;
}

async function fillCustomCombobox(el: HTMLElement, value: string): Promise<boolean> {
  const normalizedValue = value.trim().toLowerCase();
  if (!normalizedValue) return false;
  el.click();
  await nextFrame();
  const controlledListbox = el
    .getAttribute("aria-controls")
    ?.split(/\s+/)
    .map((id) => document.getElementById(id))
    .find((node): node is HTMLElement => node instanceof HTMLElement);
  const controlledOptions = controlledListbox ? Array.from(controlledListbox.querySelectorAll<HTMLElement>('[role="option"], li, [role="button"]')).filter(isVisible) : [];
  const options = (controlledOptions.length ? controlledOptions : querySelectorAllDeep('[role="option"], [role="listbox"] li, [role="listbox"] [role="button"]')).filter(isVisible);
  const optionText = (option: HTMLElement) => (option.innerText || option.textContent || "").trim().toLowerCase();
  const match =
    options.find((option) => optionText(option) === normalizedValue) ||
    options.find((option) => {
      const text = optionText(option);
      return text.length >= 4 && (text.includes(normalizedValue) || normalizedValue.includes(text));
    });
  if (!match) return false;
  match.click();
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function fillCheckbox(el: HTMLInputElement, value: string): boolean {
  const shouldCheck = /^(true|yes|1|on|checked)$/i.test(value.trim());
  if (el.checked !== shouldCheck) {
    el.click();
  }
  el.checked = shouldCheck;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return el.checked === shouldCheck;
}

export type FillFailure = {
  label: string;
  reason: string;
};

export type FillResult = {
  filled: string[];
  filledFieldIds: string[];
  skippedFiles: string[];
  failed: FillFailure[];
  /** Counts only — no field values / PII. */
  stats: {
    text: number;
    location: number;
    fallbackChars: number;
  };
};

export async function fillFormFields(answers: Array<{ fieldId: string; selector?: string; value: string }>, fields: NormalizedField[]): Promise<FillResult> {
  const filled: string[] = [];
  const filledFieldIds: string[] = [];
  const skippedFiles: string[] = [];
  const failed: FillFailure[] = [];
  const stats = { text: 0, location: 0, fallbackChars: 0 };
  const byId = new Map(fields.map((f) => [f.id, f]));
  const markFilled = (fieldId: string, label: string) => {
    filled.push(label);
    filledFieldIds.push(fieldId);
  };
  const logFillDebug = (info: {
    fieldId: string;
    label: string;
    selector?: string;
    metaFound: boolean;
    elementFound: boolean;
    branch: string;
    outcome: string;
    reason?: string;
  }) => {
    console.log("[ApplyAssist] fill debug", info);
  };
  const recordFailure = (info: {
    fieldId: string;
    label: string;
    selector?: string;
    metaFound: boolean;
    elementFound: boolean;
    branch: string;
    reason: string;
  }) => {
    failed.push({ label: info.label, reason: info.reason });
    logFillDebug({ ...info, outcome: "failed" });
  };

  for (const answer of answers) {
    const meta = byId.get(answer.fieldId);
    const metaFound = Boolean(meta);
    const selector = answer.selector || meta?.selector;
    const label = meta?.label || answer.fieldId;
    if (!answer.value?.trim()) {
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: false,
        branch: "empty-value",
        outcome: "skipped",
        reason: "Empty answer value",
      });
      continue;
    }
    if (!selector) {
      recordFailure({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: false,
        branch: "missing-selector",
        reason: "No CSS selector available for field",
      });
      continue;
    }

    if (meta?.type === "file" || /type=["']?file/i.test(selector)) {
      skippedFiles.push(label);
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: false,
        branch: "file-meta",
        outcome: "skipped-file",
        reason: "File upload requires manual selection",
      });
      continue;
    }

    if (meta?.type === "radio" || /\[type=["']?radio["']?\]/i.test(selector)) {
      if (fillRadioGroup(selector, answer.value)) {
        markFilled(answer.fieldId, label);
        logFillDebug({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "radio",
          outcome: "filled",
        });
      } else {
        recordFailure({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: false,
          branch: "radio",
          reason: "No matching radio option found",
        });
      }
      continue;
    }

    const el = querySelectorAllDeep(selector)[0] ?? null;
    if (!el || isOurWidget(el)) {
      recordFailure({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: false,
        branch: "element-lookup",
        reason: !el ? `Selector matched no element (${selector})` : "Matched element belongs to JobCopilot widget",
      });
      continue;
    }

    const controlType = el instanceof HTMLInputElement ? el.type : el.getAttribute("type");
    const controlText = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("value") || "").trim();
    if (isFinalSubmitLabel(controlType, controlText)) {
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: true,
        branch: "final-submit-guard",
        outcome: "skipped",
        reason: `Refused to interact with submit control (${controlText || controlType})`,
      });
      continue;
    }

    if (meta?.type === "select" && el.getAttribute("role") === "combobox") {
      if (await fillCustomCombobox(el, answer.value)) {
        markFilled(answer.fieldId, label);
        logFillDebug({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "custom-combobox",
          outcome: "filled",
        });
      } else {
        recordFailure({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "custom-combobox",
          reason: "No matching combobox option found",
        });
      }
      continue;
    }

    if (el instanceof HTMLButtonElement || (el instanceof HTMLInputElement && ["submit", "button", "image"].includes(el.type))) {
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: true,
        branch: "button-guard",
        outcome: "skipped",
        reason: "Refused to fill button control",
      });
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === "file") {
      skippedFiles.push(label);
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: true,
        branch: "file-input",
        outcome: "skipped-file",
        reason: "File input requires manual upload",
      });
      continue;
    }

    if (el instanceof HTMLSelectElement) {
      const needle = answer.value.toLowerCase().trim();
      const match = Array.from(el.options).find((opt) => {
        const text = (opt.textContent || "").trim().toLowerCase();
        const val = opt.value.toLowerCase();
        return val === needle || text === needle || text.includes(needle) || needle.includes(text);
      });
      if (match) {
        el.value = match.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        markFilled(answer.fieldId, label);
        logFillDebug({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "select",
          outcome: "filled",
        });
      } else {
        recordFailure({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "select",
          reason: `No matching <select> option for "${answer.value}"`,
        });
      }
      continue;
    }

    if (el instanceof HTMLInputElement && el.type === "checkbox") {
      if (fillCheckbox(el, answer.value)) {
        markFilled(answer.fieldId, label);
        logFillDebug({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "checkbox",
          outcome: "filled",
        });
      } else {
        recordFailure({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "checkbox",
          reason: "Checkbox state did not update",
        });
      }
      continue;
    }

    if (el.getAttribute("role") === "checkbox") {
      const shouldCheck = /^(true|yes|1|on|checked)$/i.test(answer.value.trim());
      const isChecked = el.getAttribute("aria-checked") === "true";
      if (isChecked !== shouldCheck) el.click();
      if (el.getAttribute("aria-checked") === String(shouldCheck) || isChecked === shouldCheck) {
        markFilled(answer.fieldId, label);
        logFillDebug({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "role-checkbox",
          outcome: "filled",
        });
      } else {
        recordFailure({
          fieldId: answer.fieldId,
          label,
          selector,
          metaFound,
          elementFound: true,
          branch: "role-checkbox",
          reason: "ARIA checkbox state did not update",
        });
      }
      continue;
    }

    if (el.isContentEditable || el.getAttribute("contenteditable") === "true" || el.getAttribute("role") === "textbox") {
      if (isInNaukriChatbotDrawer(el)) {
        const outcome = fillNaukriChatbotInput(el, answer.value);
        if (outcome.ok) {
          markFilled(answer.fieldId, label);
          logFillDebug({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "naukri-contenteditable",
            outcome: "filled",
          });
        } else {
          recordFailure({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "naukri-contenteditable",
            reason: outcome.reason || "Naukri chat input validation failed",
          });
        }
        continue;
      }
      el.focus();
      el.textContent = answer.value;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: answer.value }));
      markFilled(answer.fieldId, label);
      logFillDebug({
        fieldId: answer.fieldId,
        label,
        selector,
        metaFound,
        elementFound: true,
        branch: "contenteditable",
        outcome: "filled",
      });
      continue;
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (isLocationField(meta, el)) {
        stats.location += 1;
        const ok = await fillLocationTypeahead(el, answer.value);
        if (ok) {
          markFilled(answer.fieldId, label);
          logFillDebug({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "location-typeahead",
            outcome: "filled",
          });
        } else {
          recordFailure({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "location-typeahead",
            reason: "Location typeahead value did not stick",
          });
        }
      } else {
        stats.text += 1;
        const outcome = await fillTextControl(el, answer.value);
        if (outcome.usedFallback) {
          stats.fallbackChars += outcome.fallbackChars;
        }
        if (outcome.ok && el.getAttribute("aria-invalid") !== "true") {
          markFilled(answer.fieldId, label);
          logFillDebug({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "text-control",
            outcome: "filled",
          });
        } else {
          recordFailure({
            fieldId: answer.fieldId,
            label,
            selector,
            metaFound,
            elementFound: true,
            branch: "text-control",
            reason: outcome.ok ? "Field marked aria-invalid=true after filling" : "Text control did not retain filled value",
          });
        }
      }
      continue;
    }

    recordFailure({
      fieldId: answer.fieldId,
      label,
      selector,
      metaFound,
      elementFound: true,
      branch: "unhandled-element",
      reason: `Unsupported element <${el.tagName.toLowerCase()}>`,
    });
  }

  return { filled, filledFieldIds, skippedFiles, failed, stats };
}

export type EmptyFieldAudit = {
  label: string;
  required: boolean;
  type: string;
};

export type AssistFillScope = "all" | "unfilled";

/** True when the live control has no meaningful value (site resume autofill left it blank). */
export function isFieldEmptyOnPage(field: NormalizedField): boolean {
  try {
    if (field.type === "file") return false;

    if (field.type === "radio") {
      if (field.selector.includes("data-jc-yesno")) {
        const root = querySelectorAllDeep(field.selector)[0] ?? null;
        if (!root) return true;
        const pair = findYesNoPair(root);
        if (!pair) return true;
        const selected =
          pair.yes.getAttribute("aria-pressed") === "true" ||
          pair.yes.getAttribute("aria-checked") === "true" ||
          pair.yes.className.toLowerCase().includes("selected") ||
          pair.yes.className.toLowerCase().includes("active") ||
          pair.no.getAttribute("aria-pressed") === "true" ||
          pair.no.getAttribute("aria-checked") === "true" ||
          pair.no.className.toLowerCase().includes("selected") ||
          pair.no.className.toLowerCase().includes("active");
        return !selected;
      }
      const radios = querySelectorAllDeep(field.selector).filter((node): node is HTMLInputElement => node instanceof HTMLInputElement);
      if (!radios.length) {
        const customRadios = querySelectorAllDeep(field.selector).filter((node) => node.getAttribute("role") === "radio");
        return !customRadios.some((radio) => radio.getAttribute("aria-checked") === "true" || radio.getAttribute("aria-pressed") === "true" || /selected|checked|active/i.test(radio.className));
      }
      return !radios.some((radio) => radio.checked);
    }

    const el = querySelectorAllDeep(field.selector)[0] ?? null;
    if (!el || isOurWidget(el)) return true;

    if (el instanceof HTMLInputElement && el.type === "checkbox") {
      // Unchecked optional checkboxes count as empty (we may still want "Use name only").
      return !el.checked;
    }

    if (el.getAttribute("role") === "checkbox") {
      return el.getAttribute("aria-checked") !== "true";
    }

    if (el instanceof HTMLSelectElement) {
      const value = (el.value || "").trim();
      const text = (el.selectedOptions[0]?.textContent || "").trim();
      return !value || /^(select|choose|pick|--)/i.test(text);
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const value = (el.value || "").trim();
      if (!value) return true;
      if (/^(select|choose|pick|n\/a|--)/i.test(value) && value.length < 8) {
        return true;
      }
      return false;
    }

    if (el.isContentEditable || el.getAttribute("role") === "textbox") {
      return !(el.textContent || "").trim();
    }

    return true;
  } catch {
    return true;
  }
}

/** Keep only fields that still need a value when scope is `unfilled`. */
export function filterFieldsByFillScope(fields: NormalizedField[], scope: AssistFillScope): NormalizedField[] {
  if (scope === "all") return fields;
  return fields.filter((field) => isFieldEmptyOnPage(field));
}

/** Scan the live form for empty required (and notable optional) controls after fill. */
export function auditEmptyRequiredFields(knownFields?: NormalizedField[]): EmptyFieldAudit[] {
  const detected = knownFields?.length ? knownFields : detectFormFields();
  const empty: EmptyFieldAudit[] = [];

  for (const field of detected) {
    if (field.type === "file") continue;
    if (/pronoun/i.test(field.label) && !/use\s*name\s*only/i.test(field.label)) {
      continue;
    }

    if (isFieldEmptyOnPage(field) && field.required) {
      empty.push({
        label: field.label,
        required: true,
        type: field.type,
      });
    }
  }

  return empty;
}

const OUTSIDE_CLICK_SURFACE =
  '[role="dialog"], [aria-modal="true"], dialog[open], [class*="chatbot" i], [class*="Chatbot" i], .jobs-easy-apply-modal, [class*="jobs-easy-apply" i]';

let containsPatchInstalled = false;
let shieldHosts = new WeakSet<HTMLElement>();
/** While true, apply-surface.contains(widgetNode) returns true so outside-click does not close drawers. */
let treatWidgetAsInsideApplySurface = false;

function installContainsPatchForApplySurfaces() {
  if (containsPatchInstalled) return;
  containsPatchInstalled = true;
  const nativeContains = Element.prototype.contains;
  Element.prototype.contains = function containsPatched(other: Node | null): boolean {
    if (
      treatWidgetAsInsideApplySurface &&
      other instanceof Node &&
      this instanceof Element &&
      this.matches?.(OUTSIDE_CLICK_SURFACE)
    ) {
      for (const host of document.querySelectorAll<HTMLElement>("#jobcopilot-root, [data-jobcopilot-host]")) {
        if (shieldHosts.has(host) && nativeContains.call(host, other)) {
          return true;
        }
      }
    }
    return nativeContains.call(this, other);
  };
}

/**
 * Stop widget clicks from bubbling to the host page (e.g. Naukri Apply under the FAB).
 * Must be attached to a host element *outside* the React root, in the *bubble* phase —
 * otherwise React never receives the click and the panel won't open.
 *
 * Also marks apply-surface.contains(widget) true during the gesture so capture-phase
 * outside-click handlers (Naukri chat) do not close the question sidebar.
 */
export function installHostClickShield(host: HTMLElement) {
  shieldHosts.add(host);
  installContainsPatchForApplySurfaces();

  const stopBubble = (event: Event) => {
    event.stopPropagation();
  };
  const armInside = (event: Event) => {
    if (event.target instanceof Node && host.contains(event.target)) {
      treatWidgetAsInsideApplySurface = true;
    }
  };
  const clearInside = () => {
    // After document capture + bubble listeners finish for this gesture.
    queueMicrotask(() => {
      treatWidgetAsInsideApplySurface = false;
    });
  };

  for (const type of ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend"] as const) {
    host.addEventListener(type, stopBubble, false);
  }
  // Window capture runs before document capture — arm flag before Naukri outside-click.
  for (const type of ["mousedown", "pointerdown", "touchstart", "click"] as const) {
    window.addEventListener(type, armInside, true);
  }
  for (const type of ["mouseup", "pointerup", "touchend"] as const) {
    window.addEventListener(type, clearInside, true);
  }
}
