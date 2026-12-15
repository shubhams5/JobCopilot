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
