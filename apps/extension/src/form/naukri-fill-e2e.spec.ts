import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import type { ApplyFieldAnswer } from "../shared/types.ts";
import { resolveFillPlan } from "../widget/review-policy.ts";
import { detectFormFields, fillFormFields, isFieldEmptyOnPage } from "./detect-fill.ts";

const fixturePath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "sites",
  "fixtures",
  "naukri-chatbot-drawer.html",
);

class FakeClassList {
  private readonly set: Set<string>;
  private readonly onChange: () => void;

  constructor(initial: string, onChange: () => void) {
    this.set = new Set(initial.split(/\s+/).filter(Boolean));
    this.onChange = onChange;
  }

  get length(): number {
    return this.set.size;
  }

  [Symbol.iterator](): Iterator<string> {
    return this.set[Symbol.iterator]();
  }

  contains(token: string): boolean {
    return this.set.has(token);
  }

  add(...tokens: string[]): void {
    for (const token of tokens) {
      if (token) this.set.add(token);
    }
    this.onChange();
  }

  remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.set.delete(token);
    }
    this.onChange();
  }

  toString(): string {
    return Array.from(this.set).join(" ");
  }
}

class FakeHTMLElement {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: FakeHTMLElement[] = [];
  readonly classList: FakeClassList;
  parentElement: FakeHTMLElement | null = null;
  ownerDocument: FakeDocument;
  shadowRoot: null = null;
  offsetParent: object | null = {};
  private rawText = "";
  focused = false;
  clickCount = 0;

  constructor(tagName: string, attrs: Record<string, string>, ownerDocument: FakeDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    for (const [k, v] of Object.entries(attrs)) {
      this.attrs.set(k.toLowerCase(), v);
    }
    this.classList = new FakeClassList(this.attrs.get("class") ?? "", () => {
      this.attrs.set("class", this.classList.toString());
    });
  }

  get id(): string {
    return this.attrs.get("id") ?? "";
  }

  get className(): string {
    return this.attrs.get("class") ?? "";
  }

  get isContentEditable(): boolean {
    return this.attrs.get("contenteditable") === "true";
  }

  get textContent(): string {
    if (this.children.length === 0) return this.rawText;
    return this.rawText + this.children.map((c) => c.textContent).join("");
  }

  set textContent(value: string) {
    this.children.length = 0;
    this.rawText = value;
  }

  get innerText(): string {
    return this.textContent;
  }

  appendChild(child: FakeHTMLElement): FakeHTMLElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  appendText(text: string): void {
    this.rawText += text;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name.toLowerCase()) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name.toLowerCase());
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name.toLowerCase(), value);
  }

  getRootNode(): FakeDocument {
    return this.ownerDocument;
  }

  getBoundingClientRect() {
    if (this.attrs.get("style")?.includes("display: none")) {
      return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
    }
    return { width: 360, height: 480, top: 0, left: 0, right: 360, bottom: 480 };
  }

  getClientRects() {
    const rect = this.getBoundingClientRect();
    return rect.width > 0 ? [rect] : [];
  }

  focus(): void {
    this.focused = true;
    this.ownerDocument.activeElement = this;
  }

  click(): void {
    this.clickCount += 1;
  }

  dispatchEvent(): boolean {
    return true;
  }

  matches(selectorList: string): boolean {
    return selectorList.split(",").some((part) => matchesComplex(this, part.trim()));
  }

  closest(selector: string): FakeHTMLElement | null {
    let cur: FakeHTMLElement | null = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeHTMLElement[] {
    const out: FakeHTMLElement[] = [];
    const walk = (node: FakeHTMLElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): FakeHTMLElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  compareDocumentPosition(other: FakeHTMLElement): number {
    const order = this.ownerDocument.flatten();
    const a = order.indexOf(this);
    const b = order.indexOf(other);
    if (a === -1 || b === -1 || a === b) return 0;
    return a < b ? 4 : 2;
  }
}

class FakeDocument {
  readonly root: FakeHTMLElement;
  activeElement: FakeHTMLElement | null = null;
  selectedNode: FakeHTMLElement | null = null;
  execCommandImpl?: (command: string, showUI?: boolean, value?: string) => boolean;
  readonly defaultView: {
    getSelection: () => {
      removeAllRanges: () => void;
      addRange: (range: { node: FakeHTMLElement | null }) => void;
    };
  };

  constructor() {
    this.root = new FakeHTMLElement("document", {}, this);
    this.defaultView = {
      getSelection: () => ({
        removeAllRanges: () => {
          this.selectedNode = null;
        },
        addRange: (range: { node: FakeHTMLElement | null }) => {
          this.selectedNode = range.node;
        },
      }),
    };
  }

  createRange() {
    const range: { node: FakeHTMLElement | null; selectNodeContents: (el: FakeHTMLElement) => void } = {
      node: null,
      selectNodeContents(el: FakeHTMLElement) {
        this.node = el;
      },
    };
    return range;
  }

  execCommand(command: string, showUI?: boolean, value?: string): boolean {
    if (!this.execCommandImpl) return false;
    return this.execCommandImpl(command, showUI, value);
  }

  querySelector(selector: string): FakeHTMLElement | null {
    return this.root.querySelector(selector);
  }

  querySelectorAll(selector: string): FakeHTMLElement[] {
    return this.root.querySelectorAll(selector);
  }

  getElementById(id: string): FakeHTMLElement | null {
    return this.flatten().find((el) => el.id === id) ?? null;
  }

  flatten(): FakeHTMLElement[] {
    const out: FakeHTMLElement[] = [];
    const walk = (node: FakeHTMLElement) => {
      out.push(node);
      for (const child of node.children) walk(child);
    };
    walk(this.root);
    return out;
  }
}

function matchesSimple(el: FakeHTMLElement, selector: string): boolean {
  let rest = selector.trim();
  if (!rest || rest === "*") return rest === "*";

  const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }

  while (rest.length > 0) {
    if (rest.startsWith(":not(")) {
      const end = rest.indexOf(")");
      if (end === -1) return false;
      const inner = rest.slice(5, end);
      if (matchesSimple(el, inner)) return false;
      rest = rest.slice(end + 1);
    } else if (rest.startsWith(".")) {
      const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.classList.contains(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("#")) {
      const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("[")) {
      const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:([\^*]?=)"([^"]*)"(?:\s+i)?)?\]/);
      if (!m) return false;
      const [, attr, op, expected] = m;
      const actual = el.getAttribute(attr);
      if (actual === null) return false;
      if (op === "=" && actual !== expected) return false;
      if (op === "^=" && !actual.startsWith(expected)) return false;
      if (op === "*=" && !actual.toLowerCase().includes(expected.toLowerCase())) return false;
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchesComplex(el: FakeHTMLElement, selector: string): boolean {
  const tokens = selector.replace(/\s*>\s*/g, " > ").split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;

  const check = (node: FakeHTMLElement | null, index: number): boolean => {
    if (!node) return false;
    if (!matchesSimple(node, tokens[index])) return false;
    if (index === 0) return true;

    if (tokens[index - 1] === ">") {
      return check(node.parentElement, index - 2);
    }

    let ancestor = node.parentElement;
    while (ancestor) {
      if (check(ancestor, index - 1)) return true;
      ancestor = ancestor.parentElement;
    }
    return false;
  };

  return check(el, tokens.length - 1);
}

const VOID_TAGS = new Set(["input", "br", "hr", "img", "meta", "link"]);

function parseHtmlFixture(html: string): FakeDocument {
  const doc = new FakeDocument();
  const stack: FakeHTMLElement[] = [doc.root];
  const tokenRe = /<!doctype[^>]*>|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(html)) !== null) {
    const [, closeTag, openTag, attrStr, text] = match;
    if (closeTag) {
      while (stack.length > 1 && stack[stack.length - 1].tagName.toLowerCase() !== closeTag.toLowerCase()) {
        stack.pop();
      }
      if (stack.length > 1) stack.pop();
    } else if (openTag) {
      const attrs: Record<string, string> = {};
      const attrRe = /([a-zA-Z0-9_-]+)(?:\s*=\s*"([^"]*)")?/g;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRe.exec(attrStr ?? "")) !== null) {
        attrs[attrMatch[1]] = attrMatch[2] ?? "";
      }
      const el = new FakeHTMLElement(openTag, attrs, doc);
      stack[stack.length - 1].appendChild(el);
      const selfClosing = /\/\s*$/.test(attrStr ?? "") || VOID_TAGS.has(openTag.toLowerCase());
      if (!selfClosing) {
        stack.push(el);
      }
    } else if (text) {
      stack[stack.length - 1].appendText(text);
    }
  }
  return doc;
}

function withFakeDom<T>(doc: FakeDocument, fn: () => Promise<T>): Promise<T> {
  const g = globalThis as Record<string, unknown>;
  const saved = {
    document: g.document,
    window: g.window,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    HTMLInputElement: g.HTMLInputElement,
    HTMLTextAreaElement: g.HTMLTextAreaElement,
    HTMLSelectElement: g.HTMLSelectElement,
    HTMLButtonElement: g.HTMLButtonElement,
    Document: g.Document,
    ShadowRoot: g.ShadowRoot,
    CSS: g.CSS,
  };

  class DummyInput extends FakeHTMLElement {}
  class DummyTextArea extends FakeHTMLElement {}
  class DummySelect extends FakeHTMLElement {}
  class DummyButton extends FakeHTMLElement {}
  class DummyShadowRoot {}

  g.document = doc;
  g.window = {
    getComputedStyle: (el: FakeHTMLElement) => ({
      display: el.attrs.get("style")?.includes("display: none") ? "none" : "block",
      visibility: "visible",
      opacity: "1",
      position: "static",
    }),
  };
  g.Element = FakeHTMLElement;
  g.HTMLElement = FakeHTMLElement;
  g.HTMLInputElement = DummyInput;
  g.HTMLTextAreaElement = DummyTextArea;
  g.HTMLSelectElement = DummySelect;
  g.HTMLButtonElement = DummyButton;
  g.Document = FakeDocument;
  g.ShadowRoot = DummyShadowRoot;
  g.CSS = { escape: (s: string) => s };

  return fn().finally(() => {
    for (const [key, val] of Object.entries(saved)) {
      if (val === undefined) {
        delete g[key];
      } else {
        g[key] = val;
      }
    }
  });
}

test("end-to-end Naukri drawer path: detectFormFields -> resolveFillPlan -> fillFormFields fills contenteditable and enables Save", async () => {
  const html = readFileSync(fixturePath, "utf8");
  const doc = parseHtmlFixture(html);
  const input = doc.querySelector('div.textArea[contenteditable="true"]')!;
  const saveWrapper = doc.querySelector("div.send")!;
  const sendMsg = doc.querySelector(".sendMsg")!;

  doc.execCommandImpl = (cmd, _ui, val) => {
    if (cmd === "insertText" && doc.selectedNode === input && typeof val === "string") {
      input.textContent = val;
      saveWrapper.classList.remove("disabled");
      return true;
    }
    return false;
  };

  await withFakeDom(doc, async () => {
    const detected = detectFormFields();
    assert.equal(detected.length, 1);
    assert.equal(detected[0].label, "What is your current notice period in days?");
    assert.equal(
      detected[0].selector,
      '.chatbot_Drawer div.textArea[contenteditable="true"][id^="userInput__"]',
    );

    // Same step-prefixing + payload construction as JobCopilotWidget.tsx
    const scopedFields = detected.map((f) => ({ ...f, id: `step-0-${f.id}` }));
    const batch: ApplyFieldAnswer[] = [
      {
        fieldId: scopedFields[0].id,
        label: scopedFields[0].label,
        value: "30",
        source: "memory",
      },
    ];

    const plan = resolveFillPlan({
      batch,
      fields: scopedFields,
      fillScope: "unfilled",
      coverLetter: "",
      batchOffset: 0,
      isFieldEmpty: isFieldEmptyOnPage,
    });

    assert.equal(plan.kind, "ready");
    assert.deepEqual(plan.debug, {
      fillScope: "unfilled",
      batchLength: 1,
      afterNonEmptyCount: 1,
      afterFillScopeCount: 1,
      finalPayloadCount: 1,
    });

    const result = await fillFormFields(plan.payload, scopedFields);
    assert.equal(result.filled.length, 1);
    assert.equal(result.failed.length, 0);
    assert.equal(input.textContent, "30");
    assert.equal(saveWrapper.classList.contains("disabled"), false);
    assert.equal(sendMsg.clickCount, 0);
  });
});

test("fillFormFields returns structured { label, reason } failure when Naukri Save stays disabled", async () => {
  const html = readFileSync(fixturePath, "utf8");
  const doc = parseHtmlFixture(html);
  const input = doc.querySelector('div.textArea[contenteditable="true"]')!;
  const saveWrapper = doc.querySelector("div.send")!;
  const sendMsg = doc.querySelector(".sendMsg")!;

  doc.execCommandImpl = (cmd, _ui, val) => {
    if (cmd === "insertText" && typeof val === "string") {
      input.textContent = val;
      // Save stays disabled
      return true;
    }
    return false;
  };

  await withFakeDom(doc, async () => {
    const detected = detectFormFields();
    const scopedFields = detected.map((f) => ({ ...f, id: `step-0-${f.id}` }));
    const plan = resolveFillPlan({
      batch: [
        {
          fieldId: scopedFields[0].id,
          label: scopedFields[0].label,
          value: "30",
          source: "memory",
        },
      ],
      fields: scopedFields,
      fillScope: "unfilled",
      coverLetter: "",
      batchOffset: 0,
      isFieldEmpty: isFieldEmptyOnPage,
    });

    assert.equal(plan.kind, "ready");
    const result = await fillFormFields(plan.payload, scopedFields);
    assert.equal(result.filled.length, 0);
    assert.equal(result.failed.length, 1);
    assert.equal(result.failed[0].label, "What is your current notice period in days?");
    assert.match(result.failed[0].reason, /disabled/i);
    assert.equal(saveWrapper.classList.contains("disabled"), true);
    assert.equal(sendMsg.clickCount, 0);
  });
});
