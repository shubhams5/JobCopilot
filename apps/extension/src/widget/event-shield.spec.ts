import assert from "node:assert/strict";
import test from "node:test";
import {
  WIDGET_SHIELD_EVENTS,
  installWidgetEventShield,
} from "./event-shield.ts";

type CaptureListener = (event: Event) => void;

class FakeWindow {
  private readonly captureListeners = new Map<string, CaptureListener[]>();

  addEventListener(
    type: string,
    listener: CaptureListener,
    options?: boolean | AddEventListenerOptions,
  ): void {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    if (!capture) return;
    const list = this.captureListeners.get(type) ?? [];
    list.push(listener);
    this.captureListeners.set(type, list);
  }

  removeEventListener(
    type: string,
    listener: CaptureListener,
    options?: boolean | EventListenerOptions,
  ): void {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    if (!capture) return;
    const list = this.captureListeners.get(type) ?? [];
    this.captureListeners.set(
      type,
      list.filter((fn) => fn !== listener),
    );
  }

  dispatchCapture(type: string, composedPath: unknown[], target: unknown) {
    let immediateStopped = false;
    let defaultPrevented = false;
    const event = {
      type,
      bubbles: true,
      cancelable: true,
      composed: true,
      target,
      composedPath: () => composedPath,
      stopImmediatePropagation: () => {
        immediateStopped = true;
      },
      preventDefault: () => {
        defaultPrevented = true;
      },
    } as unknown as Event;

    for (const listener of this.captureListeners.get(type) ?? []) {
      listener(event);
      if (immediateStopped) break;
    }

    return { immediateStopped, defaultPrevented };
  }
}

test("blocks page capture listeners for clicks inside widget without calling preventDefault", () => {
  const win = new FakeWindow();
  installWidgetEventShield(win);

  let pageEventsFired = 0;
  for (const type of WIDGET_SHIELD_EVENTS) {
    win.addEventListener(
      type,
      () => {
        pageEventsFired += 1;
      },
      true,
    );
  }

  const widgetHost = { id: "jobcopilot-root" };
  let widgetButtonClicks = 0;
  const shadowRoot = {
    host: widgetHost,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const widgetButton = {
    getRootNode: () => shadowRoot,
    dispatchEvent: (ev: Event) => {
      assert.equal(ev.composed, false);
      if (ev.type === "click") widgetButtonClicks += 1;
      return true;
    },
  };

  for (const type of WIDGET_SHIELD_EVENTS) {
    const result = win.dispatchCapture(type, [widgetButton, shadowRoot, widgetHost, win], widgetButton);
    assert.equal(result.immediateStopped, true, `${type} inside widget must stopImmediatePropagation`);
    assert.equal(result.defaultPrevented, false, `${type} inside widget must NOT call preventDefault`);
  }

  assert.equal(pageEventsFired, 0, "fake page capture listener must NOT fire for widget events");
  assert.equal(widgetButtonClicks, 1, "widget button must still receive non-composed click inside shadow root");
});

test("allows page capture listeners to fire normally for clicks outside the widget", () => {
  const win = new FakeWindow();
  installWidgetEventShield(win);

  const pageSeen: string[] = [];
  for (const type of WIDGET_SHIELD_EVENTS) {
    win.addEventListener(
      type,
      (event) => {
        pageSeen.push(event.type);
      },
      true,
    );
  }

  const naukriButton = { id: "apply-btn" };
  const drawer = { id: "drawer" };

  const clickRes = win.dispatchCapture("click", [naukriButton, drawer, win], naukriButton);
  const pointerRes = win.dispatchCapture("pointerdown", [naukriButton, drawer, win], naukriButton);

  assert.equal(clickRes.immediateStopped, false);
  assert.equal(pointerRes.immediateStopped, false);
  assert.deepEqual(pageSeen, ["click", "pointerdown"]);
});
