export const WIDGET_SHIELD_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "touchstart",
  "touchend",
  "focusin",
  "focusout",
] as const;

export type ShieldEventTarget = {
  addEventListener: (
    type: string,
    listener: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (event: Event) => void,
    options?: boolean | EventListenerOptions,
  ) => void;
};

const installedTargets = new WeakSet<object>();
const replayedEvents = new WeakSet<Event>();

function isWidgetHostNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const el = node as {
    id?: string;
    getAttribute?: (name: string) => string | null;
  };
  if (el.id === "jobcopilot-root") return true;
  if (typeof el.getAttribute === "function") {
    if (el.getAttribute("data-jobcopilot-widget") !== null) return true;
    if (el.getAttribute("data-jobcopilot-host") !== null) return true;
  }
  return false;
}

export function isEventInsideWidget(
  event: Pick<Event, "composedPath" | "target">,
): boolean {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    if (isWidgetHostNode(node)) return true;
  }
  if (isWidgetHostNode(event.target)) return true;
  const target = event.target as {
    closest?: (selector: string) => unknown;
    getRootNode?: () => unknown;
  } | null;
  if (target && typeof target.closest === "function") {
    if (target.closest("#jobcopilot-root, [data-jobcopilot-widget]")) {
      return true;
    }
  }
  if (target && typeof target.getRootNode === "function") {
    const root = target.getRootNode() as { host?: unknown } | null;
    if (root && isWidgetHostNode(root.host)) {
      return true;
    }
  }
  return false;
}

function cloneEventNonComposed(event: Event): Event | null {
  const baseInit: EventInit = {
    bubbles: event.bubbles,
    cancelable: event.cancelable,
    composed: false,
  };

  if (typeof PointerEvent === "function" && event instanceof PointerEvent) {
    return new PointerEvent(event.type, {
      ...baseInit,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
      button: event.button,
      buttons: event.buttons,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      isPrimary: event.isPrimary,
    });
  }

  if (typeof MouseEvent === "function" && event instanceof MouseEvent) {
    return new MouseEvent(event.type, {
      ...baseInit,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
      button: event.button,
      buttons: event.buttons,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      detail: event.detail,
    });
  }

  if (typeof FocusEvent === "function" && event instanceof FocusEvent) {
    return new FocusEvent(event.type, {
      ...baseInit,
      relatedTarget: event.relatedTarget,
    });
  }

  return new Event(event.type, baseInit);
}

function replayInsideShadowRoot(event: Event): void {
  if (event.composed === false || replayedEvents.has(event)) return;
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  const innerTarget = path[0] as
    | (EventTarget & { getRootNode?: () => unknown })
    | undefined;
  if (!innerTarget || typeof innerTarget.dispatchEvent !== "function") return;
  if (typeof innerTarget.getRootNode !== "function") return;

  const root = innerTarget.getRootNode() as
    | (EventTarget & { host?: unknown })
    | null;
  if (!root || !isWidgetHostNode(root.host)) return;

  const clone = cloneEventNonComposed(event);
  if (!clone) return;
  replayedEvents.add(clone);

  // Prevent synthetic click from running a second native default action (e.g.
  // double-toggling a checkbox) after our React listeners inside the shadow root run.
  const preventDuplicateDefault =
    event.type === "click" && typeof root.addEventListener === "function"
      ? (replayed: Event) => {
          if (replayed === clone) {
            replayed.preventDefault();
          }
        }
      : null;

  if (preventDuplicateDefault) {
    root.addEventListener("click", preventDuplicateDefault, { once: true });
  }
  try {
    innerTarget.dispatchEvent(clone);
  } finally {
    if (preventDuplicateDefault && typeof root.removeEventListener === "function") {
      root.removeEventListener("click", preventDuplicateDefault);
    }
  }
}

/**
 * Installs capture-phase listeners on `window` so clicks/focus inside our widget
 * never reach page-level outside-click handlers (such as Naukri's chat drawer).
 * Never calls `preventDefault()` on the original event.
 */
export function installWidgetEventShield(win: ShieldEventTarget): () => void {
  if (installedTargets.has(win)) {
    return () => undefined;
  }
  installedTargets.add(win);

  const handler = (event: Event) => {
    if (!isEventInsideWidget(event)) return;
    event.stopImmediatePropagation();
    replayInsideShadowRoot(event);
  };

  for (const type of WIDGET_SHIELD_EVENTS) {
    win.addEventListener(type, handler, true);
  }

  return () => {
    installedTargets.delete(win);
    if (typeof win.removeEventListener === "function") {
      for (const type of WIDGET_SHIELD_EVENTS) {
        win.removeEventListener(type, handler, true);
      }
    }
  };
}
