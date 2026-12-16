export const NAUKRI_CHATBOT_DRAWER_SELECTOR = ".chatbot_Drawer";
export const NAUKRI_CHATBOT_BOT_ITEM_SELECTOR = "li.chatbot_ListItem.botItem";

// TODO: Questions with options (chips, radio buttons) inside .chatbot_Drawer are not
// covered here yet. Leave them detected by generic radio/toggle logic until sample HTML
// is available.

const GREETING_PATTERNS: RegExp[] = [
  /^hi\b[\s,!-]*thank you for showing interest/i,
  /kindly answer all the recruiter'?s questions/i,
  /thank you for showing interest\b.*\brecruiter'?s questions/i,
];

function normalizeText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function isInNaukriChatbotDrawer(el: Element): boolean {
  return Boolean(el.closest(NAUKRI_CHATBOT_DRAWER_SELECTOR));
}

export function isNaukriChatbotUploader(el: Element): boolean {
  if (!isInNaukriChatbotDrawer(el)) return false;
  if (el.matches('input.chatbot_Uploader[type="file"], .chatbot_Uploader')) {
    return true;
  }
  return el.tagName.toLowerCase() === "input" && (el.getAttribute("type") || "").toLowerCase() === "file" && el.classList.contains("chatbot_Uploader");
}

export function isNaukriChatbotGreeting(text: string): boolean {
  const normalized = normalizeText(text);
  if (!normalized) return false;
  return GREETING_PATTERNS.some((pattern) => pattern.test(normalized));
}

function isBeforeInDocument(candidate: Element, target: Element): boolean {
  if (typeof candidate.compareDocumentPosition === "function") {
    const DOCUMENT_POSITION_FOLLOWING = 4;
    return (candidate.compareDocumentPosition(target) & DOCUMENT_POSITION_FOLLOWING) !== 0;
  }
  return true;
}

/**
 * For a field inside Naukri's `.chatbot_Drawer`, returns the trimmed text of the last
 * non-greeting `li.chatbot_ListItem.botItem` message before the input.
 * Returns `null` for elements outside `.chatbot_Drawer` or when no question exists yet.
 */
export function extractNaukriChatbotQuestion(el: Element): string | null {
  const drawer = el.closest(NAUKRI_CHATBOT_DRAWER_SELECTOR);
  if (!drawer) return null;

  const wrapper = drawer.querySelector(".chatbot_DrawerContentWrapper") ?? drawer;
  const messageList = wrapper.querySelector(".chatbot_MessageContainer ul.list") ?? wrapper.querySelector(".chatbot_MessageContainer") ?? wrapper;

  const botItems = Array.from(messageList.querySelectorAll(NAUKRI_CHATBOT_BOT_ITEM_SELECTOR));
  let latestQuestion: string | null = null;

  for (const item of botItems) {
    if (!isBeforeInDocument(item, el)) continue;
    const msgNode = item.querySelector(".botMsg.msg span") ?? item.querySelector(".botMsg.msg");
    const text = normalizeText(msgNode?.textContent);
    if (!text || isNaukriChatbotGreeting(text)) continue;
    latestQuestion = text;
  }

  return latestQuestion;
}

/**
 * Naukri generates session-specific IDs (`userInput__...`), so never emit a full `#id`
 * selector for the chat-drawer answer input.
 */
export function naukriChatbotSelectorFor(el: Element): string | null {
  if (!isInNaukriChatbotDrawer(el)) return null;
  if (el.matches('div.textArea[contenteditable="true"]')) {
    const id = el.getAttribute("id") || "";
    if (id.startsWith("userInput__")) {
      return '.chatbot_Drawer div.textArea[contenteditable="true"][id^="userInput__"]';
    }
    return '.chatbot_Drawer div.textArea[contenteditable="true"]';
  }
  return null;
}

export function findNaukriSaveWrapper(el: Element): Element | null {
  const drawer = el.closest(NAUKRI_CHATBOT_DRAWER_SELECTOR);
  if (!drawer) return null;
  const sendMsg = drawer.querySelector("div.send .sendMsg") ?? drawer.querySelector(".sendMsg");
  if (sendMsg) {
    return sendMsg.closest("div.send") ?? sendMsg.parentElement ?? sendMsg;
  }
  return drawer.querySelector("div.send");
}

export function isNaukriSaveEnabled(el: Element): boolean {
  const wrapper = findNaukriSaveWrapper(el);
  if (!wrapper) return false;
  if (wrapper.classList.contains("disabled")) return false;
  const sendMsg = wrapper.querySelector(".sendMsg");
  if (sendMsg?.classList.contains("disabled")) return false;
  return true;
}

export type NaukriFillOutcome = {
  ok: boolean;
  reason?: string;
};

function dispatchInputLikeEvent(el: HTMLElement, type: "beforeinput" | "input", value: string): void {
  if (typeof InputEvent === "function") {
    el.dispatchEvent(
      new InputEvent(type, {
        bubbles: true,
        cancelable: type === "beforeinput",
        data: value,
        inputType: "insertText",
      }),
    );
    return;
  }
  el.dispatchEvent(new Event(type, { bubbles: true, cancelable: type === "beforeinput" }));
}

/**
 * Fills Naukri's contenteditable chat input without ever clicking Save/send.
 * Uses `focus()` + `document.execCommand('insertText')`, falling back to `beforeinput`
 * and `input` events, then verifies both text presence and that Save is no longer disabled.
 */
export function fillNaukriChatbotInput(el: HTMLElement, value: string, doc?: Document): NaukriFillOutcome {
  const targetDoc = doc ?? el.ownerDocument ?? (typeof document !== "undefined" ? document : undefined);
  const expected = normalizeText(value);

  el.focus();

  // Place the DOM selection inside the contenteditable so execCommand('insertText')
  // always targets `el` even when triggered via keyboard shortcut or after widget focus.
  try {
    const selection = targetDoc?.defaultView?.getSelection?.();
    if (selection && typeof targetDoc?.createRange === "function") {
      const range = targetDoc.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  } catch {
    // Ignore selection errors in restricted environments; fallback handles insertion.
  }

  let insertedViaExecCommand = false;
  if (targetDoc && typeof targetDoc.execCommand === "function") {
    try {
      const result = targetDoc.execCommand("insertText", false, value);
      insertedViaExecCommand = Boolean(result) && normalizeText(el.textContent) === expected;
    } catch {
      insertedViaExecCommand = false;
    }
  }

  if (!insertedViaExecCommand) {
    if (normalizeText(el.textContent)) {
      el.textContent = "";
    }
    dispatchInputLikeEvent(el, "beforeinput", value);
    el.textContent = value;
    dispatchInputLikeEvent(el, "input", value);
  }

  if (normalizeText(el.textContent) !== expected) {
    return { ok: false, reason: "Naukri chat input did not retain the filled text." };
  }

  if (!isNaukriSaveEnabled(el)) {
    return { ok: false, reason: "Naukri Save button remained disabled after filling." };
  }

  return { ok: true };
}

export function isExactVerifiedAnswer(answer: {
  value?: string;
  verified?: boolean;
  requiresReview?: boolean;
  resolutionSource?: string;
  source?: string;
}): boolean {
  if (!answer.value?.trim()) return false;
  if (answer.verified !== true) return false;
  if (answer.requiresReview === true) return false;
  if (answer.source === "ai") return false;
  return answer.resolutionSource === "verified_memory";
}

function normalizeQuestionForSeen(question: string): string {
  return normalizeText(question).toLowerCase();
}

function readLatestQuestionFromList(list: Element): string | null {
  const botItems = Array.from(list.querySelectorAll("li.botItem, li.chatbot_ListItem.botItem"));
  let latest: string | null = null;
  for (const item of botItems) {
    const msgNode = item.querySelector(".botMsg.msg span") ?? item.querySelector(".botMsg.msg") ?? item;
    const text = normalizeText(msgNode?.textContent);
    if (!text || isNaukriChatbotGreeting(text)) continue;
    latest = text;
  }
  return latest;
}

export type NaukriQuestionObserverOptions = {
  doc?: Document;
  win?: Pick<Window, "setTimeout" | "clearTimeout" | "addEventListener" | "removeEventListener" | "location">;
  MutationObserverCtor?: typeof MutationObserver;
  debounceMs?: number;
  getJobUrl?: () => string;
  onNewQuestion: (question: string) => void;
  onDrawerClose?: () => void;
};

/**
 * Observes Naukri's `.chatbot_MessageContainer ul.list` for new non-greeting bot
 * questions, debounces before triggering detect+map, deduplicates by
 * `jobUrl + normalizedQuestion`, and cleans up when the drawer closes or user navigates.
 */
export function observeNaukriChatbotQuestions(options: NaukriQuestionObserverOptions): () => void {
  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  const win = options.win ?? (typeof window !== "undefined" ? window : undefined);
  const ObserverCtor = options.MutationObserverCtor ?? (typeof MutationObserver !== "undefined" ? MutationObserver : undefined);
  if (!doc || !win || !ObserverCtor) {
    return () => undefined;
  }

  const debounceMs = options.debounceMs ?? 400;
  const getJobUrl = options.getJobUrl ?? (() => win.location?.href ?? "");
  const seenQuestions = new Set<string>();

  let listObserver: MutationObserver | null = null;
  let activeDrawer: Element | null = null;
  let activeList: Element | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | number | null = null;
  let stopped = false;

  const clearTimer = () => {
    if (debounceTimer !== null) {
      win.clearTimeout(debounceTimer as number);
      debounceTimer = null;
    }
  };

  const detachListObserver = (notifyClose: boolean) => {
    clearTimer();
    if (listObserver) {
      listObserver.disconnect();
      listObserver = null;
    }
    const wasActive = activeDrawer !== null || activeList !== null;
    activeDrawer = null;
    activeList = null;
    seenQuestions.clear();
    if (notifyClose && wasActive) {
      options.onDrawerClose?.();
    }
  };

  const scheduleQuestion = (question: string) => {
    if (stopped) return;
    const key = `${getJobUrl()}::${normalizeQuestionForSeen(question)}`;
    if (seenQuestions.has(key)) return;

    clearTimer();
    debounceTimer = win.setTimeout(() => {
      debounceTimer = null;
      if (stopped || !activeDrawer) return;
      if (seenQuestions.has(key)) return;
      seenQuestions.add(key);
      options.onNewQuestion(question);
    }, debounceMs);
  };

  const isDrawerOpen = (drawer: Element | null): boolean => {
    if (!drawer) return false;
    if ("isConnected" in drawer && drawer.isConnected === false) return false;
    if (drawer.getAttribute("aria-hidden") === "true") return false;
    return true;
  };

  const attachToDrawerIfPresent = () => {
    if (stopped) return;
    const drawer = doc.querySelector(NAUKRI_CHATBOT_DRAWER_SELECTOR);
    const list = drawer?.querySelector(".chatbot_MessageContainer ul.list") ?? null;

    if (!drawer || !list || !isDrawerOpen(drawer)) {
      if (activeDrawer || activeList) {
        detachListObserver(true);
      }
      return;
    }

    if (activeList === list && listObserver) {
      return;
    }

    detachListObserver(false);
    activeDrawer = drawer;
    activeList = list;

    listObserver = new ObserverCtor((mutations) => {
      if (stopped) return;
      const hasNewBotItem = mutations.some((mutation) =>
        Array.from(mutation.addedNodes ?? []).some((node) => {
          if (!node || typeof node !== "object") return false;
          const el = node as Element;
          if (typeof el.matches === "function" && el.matches("li.botItem, li.chatbot_ListItem.botItem")) {
            return true;
          }
          if (typeof el.querySelector === "function") {
            return Boolean(el.querySelector("li.botItem, li.chatbot_ListItem.botItem"));
          }
          return false;
        }),
      );
      if (!hasNewBotItem) return;
      const latest = readLatestQuestionFromList(list);
      if (latest) {
        scheduleQuestion(latest);
      }
    });

    listObserver.observe(list, { childList: true, subtree: true });

    const initialQuestion = readLatestQuestionFromList(list);
    if (initialQuestion) {
      scheduleQuestion(initialQuestion);
    }
  };

  attachToDrawerIfPresent();

  const lifecycleObserver = new ObserverCtor(() => {
    attachToDrawerIfPresent();
  });
  const rootTarget = (doc as unknown as { body?: Node; documentElement?: Node; root?: Node }).body
    ?? (doc as unknown as { documentElement?: Node; root?: Node }).documentElement
    ?? (doc as unknown as { root?: Node }).root;
  if (rootTarget) {
    lifecycleObserver.observe(rootTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-hidden", "style", "class"],
    });
  }

  const onNavigate = () => {
    stop();
  };

  win.addEventListener("pagehide", onNavigate);
  win.addEventListener("beforeunload", onNavigate);
  win.addEventListener("popstate", onNavigate);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    lifecycleObserver.disconnect();
    detachListObserver(true);
    win.removeEventListener("pagehide", onNavigate);
    win.removeEventListener("beforeunload", onNavigate);
    win.removeEventListener("popstate", onNavigate);
  };

  return stop;
}

const SENSITIVE_QUESTION_PATTERN =
  /\b(password|passcode|otp|one[\s-]?time[\s-]?password|cvv|aadhaar|aadhar|pan\s*(?:card|number|no)|passport\s*(?:number|no)|ssn|social\s*security|driving\s*licen[cs]e|voter\s*id|pin\s*code)\b/i;

export function isSensitiveNaukriAnswer(question: string, answer: string): boolean {
  const q = normalizeText(question);
  const a = normalizeText(answer);
  if (!a) return false;
  if (SENSITIVE_QUESTION_PATTERN.test(q)) return true;
  if (/^[A-Z]{5}\d{4}[A-Z]$/i.test(a)) return true; // PAN
  if (/^\d{4}[\s-]?\d{4}[\s-]?\d{4}$/.test(a)) return true; // Aadhaar
  if (/^\d{3}-\d{2}-\d{4}$/.test(a)) return true; // SSN
  if (/\b(otp|verification\s*code|security\s*code|passcode|pin)\b/i.test(q) && /^\d{4,8}$/.test(a)) {
    return true;
  }
  return false;
}

export type NaukriManualAnswerCapture = {
  question: string;
  answer: string;
};

/**
 * Listens passively in capture phase (never calling stopPropagation or preventDefault)
 * for user clicks on `.send .sendMsg` or Enter in the Naukri chat input, capturing
 * `{ question, answer }` pairs while ignoring empty text, skipped questions, and
 * sensitive patterns (passwords, OTPs, government IDs).
 */
export function observeNaukriManualAnswers(options: {
  doc?: Pick<Document, "addEventListener" | "removeEventListener">;
  onCapture: (entry: NaukriManualAnswerCapture) => void;
}): () => void {
  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!doc) return () => undefined;

  let lastCapturedKey = "";
  let lastCapturedAt = 0;

  const tryCaptureFromDrawer = (drawer: Element) => {
    const input = drawer.querySelector('div.textArea[contenteditable="true"]');
    if (!input) return;
    const answer = normalizeText(input.textContent);
    if (!answer) return;
    const question = extractNaukriChatbotQuestion(input);
    if (!question) return;
    if (isSensitiveNaukriAnswer(question, answer)) return;

    const now = Date.now();
    const key = `${question}::${answer}`;
    if (key === lastCapturedKey && now - lastCapturedAt < 1000) return;
    lastCapturedKey = key;
    lastCapturedAt = now;

    options.onCapture({ question, answer });
  };

  const onClick = (event: Event) => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const drawer = target.closest(NAUKRI_CHATBOT_DRAWER_SELECTOR);
    if (!drawer) return;

    // Never capture when the user clicked "Skip this question".
    const targetText = normalizeText(target.textContent);
    if (/skip\s+this\s+question/i.test(targetText)) return;

    const sendBtn = target.closest(".send .sendMsg");
    if (!sendBtn) return;

    tryCaptureFromDrawer(drawer);
  };

  const onKeyDown = (event: Event) => {
    const kb = event as KeyboardEvent;
    if (kb.key !== "Enter" || kb.shiftKey) return;
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const input = target.closest('div.textArea[contenteditable="true"]');
    if (!input) return;
    const drawer = input.closest(NAUKRI_CHATBOT_DRAWER_SELECTOR);
    if (!drawer) return;

    tryCaptureFromDrawer(drawer);
  };

  doc.addEventListener("click", onClick, { capture: true, passive: true });
  doc.addEventListener("keydown", onKeyDown, { capture: true, passive: true });

  return () => {
    doc.removeEventListener("click", onClick, { capture: true });
    doc.removeEventListener("keydown", onKeyDown, { capture: true });
  };
}
