import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  extractNaukriChatbotQuestion,
  fillNaukriChatbotInput,
  findNaukriSaveWrapper,
  isExactVerifiedAnswer,
  isNaukriChatbotGreeting,
  isNaukriChatbotUploader,
  isNaukriSaveEnabled,
  isSensitiveNaukriAnswer,
  naukriChatbotSelectorFor,
  observeNaukriChatbotQuestions,
  observeNaukriManualAnswers,
} from "./naukri-chatbot.ts";

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "naukri-chatbot-drawer.html");

class FakeClassList {
  private readonly set: Set<string>;
  private readonly onChange: () => void;

  constructor(initial: string, onChange: () => void) {
    this.set = new Set(initial.split(/\s+/).filter(Boolean));
    this.onChange = onChange;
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

class FakeElement {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly classList: FakeClassList;
  parentElement: FakeElement | null = null;
  ownerDocument: FakeDocument;
  private rawText = "";
  focused = false;
  clickCount = 0;
  private readonly listeners = new Map<string, Array<(event: Event) => void>>();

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

  get textContent(): string {
    if (this.children.length === 0) return this.rawText;
    return this.rawText + this.children.map((c) => c.textContent).join("");
  }

  set textContent(value: string) {
    this.children.length = 0;
    this.rawText = value;
  }

  appendChild(child: FakeElement): FakeElement {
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

  addEventListener(type: string, listener: (event: Event) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  dispatchEvent(event: Event): boolean {
    const list = this.listeners.get(event.type) ?? [];
    for (const listener of list) {
      listener(event);
    }
    return true;
  }

  focus(): void {
    this.focused = true;
    this.ownerDocument.activeElement = this;
  }

  click(): void {
    this.clickCount += 1;
  }

  matches(selectorList: string): boolean {
    return selectorList.split(",").some((part) => matchesComplex(this, part.trim()));
  }

  closest(selector: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  compareDocumentPosition(other: FakeElement): number {
    const order = this.ownerDocument.flatten();
    const a = order.indexOf(this);
    const b = order.indexOf(other);
    if (a === -1 || b === -1 || a === b) return 0;
    return a < b ? 4 : 2;
  }
}

class FakeDocument {
  readonly root: FakeElement;
  activeElement: FakeElement | null = null;
  execCommandImpl?: (command: string, showUI?: boolean, value?: string) => boolean;

  constructor() {
    this.root = new FakeElement("document", {}, this);
  }

  execCommand(command: string, showUI?: boolean, value?: string): boolean {
    if (!this.execCommandImpl) return false;
    return this.execCommandImpl(command, showUI, value);
  }

  querySelector(selector: string): FakeElement | null {
    return this.root.querySelector(selector);
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.root.querySelectorAll(selector);
  }

  flatten(): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      out.push(node);
      for (const child of node.children) walk(child);
    };
    walk(this.root);
    return out;
  }
}

function matchesSimple(el: FakeElement, selector: string): boolean {
  let rest = selector.trim();
  if (!rest) return false;

  const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }

  while (rest.length > 0) {
    if (rest.startsWith(".")) {
      const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.classList.contains(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("[")) {
      const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:(\^?=)"([^"]*)")?\]/);
      if (!m) return false;
      const [, attr, op, expected] = m;
      const actual = el.getAttribute(attr);
      if (actual === null) return false;
      if (op === "=" && actual !== expected) return false;
      if (op === "^=" && !actual.startsWith(expected)) return false;
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchesComplex(el: FakeElement, selector: string): boolean {
  const tokens = selector.replace(/\s*>\s*/g, " > ").split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;

  const check = (node: FakeElement | null, index: number): boolean => {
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
  const stack: FakeElement[] = [doc.root];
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
      const el = new FakeElement(openTag, attrs, doc);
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

function loadFixture() {
  const html = readFileSync(fixturePath, "utf8");
  const doc = parseHtmlFixture(html);
  const input = doc.querySelector('div.textArea[contenteditable="true"]')!;
  const uploader = doc.querySelector("input.chatbot_Uploader")!;
  const saveWrapper = doc.querySelector("div.send")!;
  const sendMsg = doc.querySelector(".sendMsg")!;
  const list = doc.querySelector(".chatbot_MessageContainer ul.list")!;
  return { doc, input, uploader, saveWrapper, sendMsg, list };
}

function appendBotMessage(doc: FakeDocument, list: FakeElement, text: string): void {
  const li = new FakeElement("li", { class: "chatbot_ListItem botItem" }, doc);
  const msg = new FakeElement("div", { class: "botMsg msg" }, doc);
  const span = new FakeElement("span", {}, doc);
  span.appendText(text);
  msg.appendChild(span);
  li.appendChild(msg);
  list.appendChild(li);
}

test("extracts the last non-greeting botItem question with surrounding whitespace stripped", () => {
  const { input } = loadFixture();
  assert.equal(extractNaukriChatbotQuestion(input as unknown as Element), "What is your current notice period in days?");
});

test("excludes Naukri greeting messages and returns null when only a greeting exists", () => {
  assert.equal(
    isNaukriChatbotGreeting("Hi, thank you for showing interest. Kindly answer all the recruiter's questions to complete your application."),
    true,
  );
  assert.equal(isNaukriChatbotGreeting("What is your current notice period in days?"), false);

  const { input, list } = loadFixture();
  // Remove the real question so only the greeting remains.
  list.children.pop();
  assert.equal(extractNaukriChatbotQuestion(input as unknown as Element), null);
});

test("ignores hidden input.chatbot_Uploader[type=file] inside .chatbot_Drawer", () => {
  const { uploader, input } = loadFixture();
  assert.equal(isNaukriChatbotUploader(uploader as unknown as Element), true);
  assert.equal(isNaukriChatbotUploader(input as unknown as Element), false);
});

test("never emits a full session-generated id selector for the chat input", () => {
  const { input } = loadFixture();
  const selector = naukriChatbotSelectorFor(input as unknown as Element);
  assert.ok(selector);
  assert.equal(selector.includes("userInput__session_9f2a1c"), false);
  assert.match(selector, /\[id\^="userInput__"\]/);
});

test("after user saves and a new bot message appears, detects only that newest question", () => {
  const { doc, input, list } = loadFixture();
  assert.equal(extractNaukriChatbotQuestion(input as unknown as Element), "What is your current notice period in days?");

  // Simulate user saving and Naukri clearing the input + appending the next recruiter question.
  input.textContent = "";
  appendBotMessage(doc, list, "   What is your expected CTC in LPA?   ");

  assert.equal(extractNaukriChatbotQuestion(input as unknown as Element), "What is your expected CTC in LPA?");
});

test("fills contenteditable via focus + execCommand('insertText'), verifies enabled Save, and never clicks Save", () => {
  const { doc, input, saveWrapper, sendMsg } = loadFixture();
  const execCalls: Array<{ cmd: string; val?: string }> = [];

  doc.execCommandImpl = (cmd, _ui, val) => {
    execCalls.push({ cmd, val });
    if (cmd === "insertText" && doc.activeElement === input && typeof val === "string") {
      input.textContent = val;
      // Simulate Naukri removing `disabled` from div.send once it observes text input.
      saveWrapper.classList.remove("disabled");
      return true;
    }
    return false;
  };

  assert.equal(isNaukriSaveEnabled(input as unknown as Element), false);
  const outcome = fillNaukriChatbotInput(input as unknown as HTMLElement, "30", doc as unknown as Document);

  assert.equal(outcome.ok, true);
  assert.equal(input.focused, true);
  assert.deepEqual(execCalls, [{ cmd: "insertText", val: "30" }]);
  assert.equal(input.textContent, "30");
  assert.equal(findNaukriSaveWrapper(input as unknown as Element), saveWrapper as unknown as Element);
  assert.equal(saveWrapper.classList.contains("disabled"), false);
  assert.equal(isNaukriSaveEnabled(input as unknown as Element), true);
  assert.equal(sendMsg.clickCount, 0);
  assert.equal(saveWrapper.clickCount, 0);
});

test("falls back to beforeinput + input events when execCommand fails, enables Save, and never clicks Save", () => {
  const { doc, input, saveWrapper, sendMsg } = loadFixture();
  const seenEvents: string[] = [];

  doc.execCommandImpl = () => false;
  input.addEventListener("beforeinput", () => seenEvents.push("beforeinput"));
  input.addEventListener("input", () => {
    seenEvents.push("input");
    if (input.textContent.trim().length > 0) {
      saveWrapper.classList.remove("disabled");
    }
  });

  const outcome = fillNaukriChatbotInput(input as unknown as HTMLElement, "18 LPA", doc as unknown as Document);

  assert.equal(outcome.ok, true);
  assert.deepEqual(seenEvents, ["beforeinput", "input"]);
  assert.equal(input.textContent, "18 LPA");
  assert.equal(saveWrapper.classList.contains("disabled"), false);
  assert.equal(sendMsg.clickCount, 0);
});

test("reports a validation failure when Save stays disabled after filling", () => {
  const { doc, input, saveWrapper, sendMsg } = loadFixture();
  doc.execCommandImpl = (cmd, _ui, val) => {
    if (cmd === "insertText" && typeof val === "string") {
      input.textContent = val;
      // Save stays disabled on purpose.
      return true;
    }
    return false;
  };

  const outcome = fillNaukriChatbotInput(input as unknown as HTMLElement, "30", doc as unknown as Document);

  assert.equal(outcome.ok, false);
  assert.match(outcome.reason ?? "", /disabled/i);
  assert.equal(saveWrapper.classList.contains("disabled"), true);
  assert.equal(sendMsg.clickCount, 0);
});

test("leaves elements outside .chatbot_Drawer untouched", () => {
  const doc = parseHtmlFixture('<form><input class="chatbot_Uploader" type="file" /><div class="textArea" contenteditable="true" id="userInput__1"></div></form>');
  const uploader = doc.querySelector("input")!;
  const div = doc.querySelector("div")!;

  assert.equal(isNaukriChatbotUploader(uploader as unknown as Element), false);
  assert.equal(extractNaukriChatbotQuestion(div as unknown as Element), null);
  assert.equal(naukriChatbotSelectorFor(div as unknown as Element), null);
});

test("isExactVerifiedAnswer allows only exact verified_memory answers", () => {
  assert.equal(
    isExactVerifiedAnswer({
      value: "30",
      verified: true,
      requiresReview: false,
      resolutionSource: "verified_memory",
      source: "memory",
    }),
    true,
  );
  assert.equal(
    isExactVerifiedAnswer({
      value: "Yes",
      verified: false,
      requiresReview: false,
      resolutionSource: "derived-from-fact",
      source: "memory",
    }),
    false,
  );
  assert.equal(
    isExactVerifiedAnswer({
      value: "30",
      verified: true,
      requiresReview: false,
      resolutionSource: "ai_draft",
      source: "ai",
    }),
    false,
  );
});

test("observeNaukriChatbotQuestions triggers once per new non-greeting question, ignores greeting/duplicates, and cleans up on drawer close", () => {
  const { doc, list } = loadFixture();
  // Start with only the greeting in the list.
  list.children.pop();

  type FakeObserverInstance = {
    target: unknown;
    disconnected: boolean;
    callback: (records: Array<{ addedNodes: unknown[] }>) => void;
    observe: (target: unknown) => void;
    disconnect: () => void;
  };

  const observers: FakeObserverInstance[] = [];
  class FakeMutationObserver {
    target: unknown = null;
    disconnected = false;
    callback: (records: Array<{ addedNodes: unknown[] }>) => void;
    constructor(cb: (records: Array<{ addedNodes: unknown[] }>) => void) {
      this.callback = cb;
      observers.push(this);
    }
    observe(target: unknown) {
      this.target = target;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  let nextTimerId = 1;
  const timers = new Map<number, () => void>();
  const fakeWin = {
    location: { href: "https://www.naukri.com/job-listings-123" } as Location,
    setTimeout: (fn: () => void) => {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const flushTimers = () => {
    for (const [id, fn] of Array.from(timers.entries())) {
      timers.delete(id);
      fn();
    }
  };

  const triggered: string[] = [];
  let closedCount = 0;

  const stop = observeNaukriChatbotQuestions({
    doc: doc as unknown as Document,
    win: fakeWin as unknown as Window,
    MutationObserverCtor: FakeMutationObserver as unknown as typeof MutationObserver,
    debounceMs: 400,
    onNewQuestion: (q) => triggered.push(q),
    onDrawerClose: () => {
      closedCount += 1;
    },
  });

  // Greeting alone must not trigger.
  flushTimers();
  assert.deepEqual(triggered, []);

  // Append a real question -> triggers once after debounce.
  appendBotMessage(doc, list, "What is your expected CTC?");
  const listObs = observers.find((o) => o.target === list)!;
  assert.ok(listObs);
  listObs.callback([{ addedNodes: [list.children[list.children.length - 1]] }]);
  flushTimers();
  assert.deepEqual(triggered, ["What is your expected CTC?"]);

  // Repeated identical question must be ignored.
  appendBotMessage(doc, list, "  what is your expected ctc?  ");
  listObs.callback([{ addedNodes: [list.children[list.children.length - 1]] }]);
  flushTimers();
  assert.deepEqual(triggered, ["What is your expected CTC?"]);

  // Closing the drawer disconnects the list observer and fires onDrawerClose.
  const drawer = doc.querySelector(".chatbot_Drawer")!;
  drawer.attrs.set("aria-hidden", "true");
  const lifecycleObs = observers.find((o) => o.target !== list)!;
  lifecycleObs.callback([{ addedNodes: [] }]);
  assert.equal(listObs.disconnected, true);
  assert.equal(closedCount, 1);

  stop();
  assert.equal(lifecycleObs.disconnected, true);
});

test("isSensitiveNaukriAnswer blocks passwords, OTPs, PAN, Aadhaar, and SSN while allowing normal answers", () => {
  assert.equal(isSensitiveNaukriAnswer("Enter your password", "mySecret123"), true);
  assert.equal(isSensitiveNaukriAnswer("Enter OTP", "482910"), true);
  assert.equal(isSensitiveNaukriAnswer("PAN number", "ABCDE1234F"), true);
  assert.equal(isSensitiveNaukriAnswer("ID number", "1234 5678 9012"), true);
  assert.equal(isSensitiveNaukriAnswer("SSN", "123-45-6789"), true);

  assert.equal(isSensitiveNaukriAnswer("What is your current notice period in days?", "30"), false);
  assert.equal(isSensitiveNaukriAnswer("What is your expected CTC?", "24 LPA"), false);
  assert.equal(isSensitiveNaukriAnswer("Are you currently staying in pune/kochi", "Yes"), false);
});

test("observeNaukriManualAnswers captures Save click and Enter passively, ignores empty and Skip this question", () => {
  const { doc, input, sendMsg } = loadFixture();
  const listeners = new Map<string, Array<(event: Event) => void>>();
  const fakeDoc = {
    addEventListener: (type: string, fn: (event: Event) => void, opts?: AddEventListenerOptions) => {
      assert.equal(opts?.capture, true);
      assert.equal(opts?.passive, true);
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (event: Event) => void) => {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((item) => item !== fn),
      );
    },
  };

  const captured: Array<{ question: string; answer: string }> = [];
  const stop = observeNaukriManualAnswers({
    doc: fakeDoc as unknown as Document,
    onCapture: (entry) => captured.push(entry),
  });

  const fire = (type: string, event: Record<string, unknown>) => {
    for (const fn of listeners.get(type) ?? []) {
      fn(event as unknown as Event);
    }
  };

  // Empty input is ignored.
  input.textContent = "   ";
  fire("click", { target: sendMsg });
  assert.deepEqual(captured, []);

  // "Skip this question" click is ignored even if text is present.
  input.textContent = "30";
  const skipBtn = new FakeElement("button", {}, doc);
  skipBtn.appendText("Skip this question");
  doc.querySelector(".chatbot_Drawer")!.appendChild(skipBtn);
  fire("click", { target: skipBtn });
  assert.deepEqual(captured, []);

  // Clicking Save captures { question, answer }.
  fire("click", { target: sendMsg });
  assert.deepEqual(captured, [
    {
      question: "What is your current notice period in days?",
      answer: "30",
    },
  ]);

  // Pressing Enter in input with a new answer captures it.
  input.textContent = "45";
  fire("keydown", { key: "Enter", shiftKey: false, target: input });
  assert.deepEqual(captured, [
    {
      question: "What is your current notice period in days?",
      answer: "30",
    },
    {
      question: "What is your current notice period in days?",
      answer: "45",
    },
  ]);

  // Sensitive answer is never captured.
  input.textContent = "ABCDE1234F";
  fire("keydown", { key: "Enter", shiftKey: false, target: input });
  assert.equal(captured.length, 2);

  stop();
});
