import ReactDOM from 'react-dom/client';
import { installHostClickShield } from '../form/detect-fill';
import { extractJobPageMeta, shouldInjectWidget } from '../sites/detect';
import type { ExtensionMessage, JobPageMeta } from '../shared/types';
import {
  getWidgetPrefs,
  pageHiddenKey,
  shouldAutoShowLauncher,
} from '../shared/widget-prefs';
import { installWidgetEventShield } from './event-shield';
import { canInjectJobCopilotHost } from './injection-guard';
import { JobCopilotWidget } from './JobCopilotWidget';
import widgetCss from './widget.css?inline';

const ROOT_ID = 'jobcopilot-root';
const APP_ID = 'jobcopilot-app';

let mountInFlight: Promise<void> | null = null;
let runtimeInstalled = false;
/** Hide only for this document lifetime — never survives a full reload. */
let hiddenThisDocument = false;
let reactRoot: ReturnType<typeof ReactDOM.createRoot> | null = null;
let lastJobKey = '';

export function hasJobCopilotRoot() {
  return Boolean(document.getElementById(ROOT_ID));
}

export function removeDuplicateJobCopilotHosts() {
  const hosts = Array.from(
    document.querySelectorAll(`[id="${ROOT_ID}"], [data-jobcopilot-host="true"]`),
  );
  hosts.slice(1).forEach((node) => node.remove());
  return hosts[0] as HTMLElement | undefined;
}

/**
 * Only LinkedIn Easy Apply may host the widget for stacking.
 * Never reparent into Naukri chat/question sidebars or generic [role=dialog] —
 * moving our node into those trees closes the drawer and fails the apply.
 */
function findSafeStackingHost(): HTMLElement | null {
  if (!location.hostname.toLowerCase().includes('linkedin.com')) {
    return null;
  }
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      '.jobs-easy-apply-modal, .jobs-easy-apply-content, [class*="jobs-easy-apply-modal" i]',
    ),
  );
  for (const node of candidates) {
    if (node.id === ROOT_ID || node.closest(`#${ROOT_ID}`)) continue;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      rect.width < 80 ||
      rect.height < 80
    ) {
      continue;
    }
    return node;
  }
  return null;
}

function styleHostVisible(host: HTMLElement) {
  // Never use the Popover API here — [popover] defaults to display:none and
  // made the launcher disappear when showPopover did not stick.
  host.removeAttribute('popover');
  host.style.setProperty('position', 'fixed', 'important');
  host.style.setProperty('top', '0', 'important');
  host.style.setProperty('left', '0', 'important');
  host.style.setProperty('right', 'auto', 'important');
  host.style.setProperty('bottom', 'auto', 'important');
  host.style.setProperty('width', 'auto', 'important');
  host.style.setProperty('height', 'auto', 'important');
  host.style.setProperty('margin', '0', 'important');
  host.style.setProperty('padding', '0', 'important');
  host.style.setProperty('border', '0', 'important');
  host.style.setProperty('overflow', 'visible', 'important');
  host.style.setProperty('z-index', '2147483647', 'important');
  host.style.setProperty('pointer-events', 'none', 'important');
  host.style.setProperty('display', 'block', 'important');
  host.style.setProperty('visibility', 'visible', 'important');
  host.style.setProperty('opacity', '1', 'important');
  host.style.setProperty('background', 'transparent', 'important');
  host.style.setProperty('transform', 'none', 'important');
  host.style.setProperty('clip', 'auto', 'important');
  host.style.setProperty('clip-path', 'none', 'important');
}

export function raiseJobCopilotAbovePage() {
  const host = removeDuplicateJobCopilotHosts();
  if (!host) return;
  styleHostVisible(host);

  const linkedInModal = findSafeStackingHost();
  if (linkedInModal) {
    if (host.parentElement !== linkedInModal) {
      linkedInModal.appendChild(host);
    }
    return;
  }

  // Naukri / Workday / others: stay on <html>. Do not touch page drawers.
  if (host.parentElement !== document.documentElement) {
    document.documentElement.appendChild(host);
  }
}

export function setJobCopilotHostHidden(hidden: boolean) {
  hiddenThisDocument = hidden;
  const host = document.getElementById(ROOT_ID);
  if (!host) return;
  host.dataset.jcHidden = hidden ? 'true' : 'false';
  if (hidden) {
    window.dispatchEvent(
      new CustomEvent('jobcopilot:widget-command', { detail: { type: 'MINIMIZE' } }),
    );
  } else {
    styleHostVisible(host);
    raiseJobCopilotAbovePage();
    window.dispatchEvent(
      new CustomEvent('jobcopilot:widget-command', { detail: { type: 'SHOW' } }),
    );
  }
}

async function clearStalePersistentHideFlags() {
  const key = pageHiddenKey(location.hostname);
  try {
    await browser.storage.session.remove(key);
  } catch {
    // ignore
  }
  try {
    await browser.storage.local.remove(key);
  } catch {
    // ignore
  }
}

async function shouldMount(force = false): Promise<boolean> {
  if (force) {
    hiddenThisDocument = false;
    return true;
  }
  if (hiddenThisDocument) return false;
  if (!shouldInjectWidget()) return false;
  try {
    const prefs = await getWidgetPrefs();
    return shouldAutoShowLauncher({
      prefs,
      hostname: location.hostname,
      pageEligible: true,
    });
  } catch {
    // Prefer showing the launcher over failing closed on storage errors.
    return true;
  }
}

function jobKey(job: JobPageMeta) {
  return `${job.site}|${job.company.trim().toLowerCase()}|${job.title.trim().toLowerCase()}`;
}

function renderWidget(job: JobPageMeta, expand: boolean) {
  removeDuplicateJobCopilotHosts();
  let host = document.getElementById(ROOT_ID) as HTMLElement | null;
  if (!host) {
    if (!canInjectJobCopilotHost(null)) return;
    host = document.createElement('div');
    host.id = ROOT_ID;
    host.setAttribute('data-jobcopilot-host', 'true');
    host.dataset.jcHidden = 'false';
    const shadow = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-jc-style', 'true');
    styleEl.textContent = widgetCss;
    shadow.appendChild(styleEl);
    const app = document.createElement('div');
    app.id = APP_ID;
    shadow.appendChild(app);
    document.documentElement.appendChild(host);
    installWidgetEventShield(window);
    installHostClickShield(host);
    reactRoot = ReactDOM.createRoot(app);
  }

  styleHostVisible(host);
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  let styleEl = shadow.querySelector('style[data-jc-style]');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.setAttribute('data-jc-style', 'true');
    styleEl.textContent = widgetCss;
    shadow.appendChild(styleEl);
  }
  let app = shadow.getElementById(APP_ID);
  if (!app) {
    app = document.createElement('div');
    app.id = APP_ID;
    shadow.appendChild(app);
  }
  if (!reactRoot) {
    reactRoot = ReactDOM.createRoot(app);
  }

  lastJobKey = jobKey(job);
  reactRoot.render(
    <JobCopilotWidget
      key={lastJobKey}
      job={job}
      onUserHide={async () => {
        setJobCopilotHostHidden(true);
      }}
    />,
  );

  if (expand) {
    window.dispatchEvent(
      new CustomEvent('jobcopilot:widget-command', {
        detail: { type: 'EXPAND' },
      }),
    );
  }
}

export function mountJobCopilotWidget(options: {
  force?: boolean;
  expand?: boolean;
} = {}): Promise<void> {
  if (mountInFlight) {
    return mountInFlight.then(() => mountJobCopilotWidget(options));
  }

  const run = async (): Promise<void> => {
    if (!(await shouldMount(options.force === true))) {
      return;
    }

    removeDuplicateJobCopilotHosts();
    const job = extractJobPageMeta();
    if (!job) {
      return;
    }

    if (hasJobCopilotRoot() && lastJobKey === jobKey(job) && !options.force) {
      raiseJobCopilotAbovePage();
      if (options.expand) {
        window.dispatchEvent(
          new CustomEvent('jobcopilot:widget-command', {
            detail: { type: 'EXPAND' },
          }),
        );
      }
      return;
    }

    renderWidget(job, options.expand === true);
    raiseJobCopilotAbovePage();
  };

  mountInFlight = run().finally(() => {
    mountInFlight = null;
  });

  return mountInFlight;
}

function watchApplySurfaces() {
  let timer = 0;
  const refresh = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      removeDuplicateJobCopilotHosts();
      raiseJobCopilotAbovePage();
      // Remount only if host was removed — never thrash Naukri drawers.
      if (!hasJobCopilotRoot() && !hiddenThisDocument) {
        void mountJobCopilotWidget();
      }
    }, 250);
  };

  const observer = new MutationObserver((mutations) => {
    const hostTouched = mutations.some((mutation) => {
      for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
        if (!(node instanceof Element)) continue;
        if (node.id === ROOT_ID || node.getAttribute?.('data-jobcopilot-host')) {
          return true;
        }
      }
      return false;
    });
    if (hostTouched || !hasJobCopilotRoot()) {
      refresh();
      return;
    }
    // LinkedIn Easy Apply open/close only — ignore generic dialog churn (Naukri chat).
    if (!location.hostname.toLowerCase().includes('linkedin.com')) {
      return;
    }
    const easyApplyChanged = mutations.some((mutation) => {
      for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
        if (!(node instanceof Element)) continue;
        if (
          node.matches?.('.jobs-easy-apply-modal, [class*="jobs-easy-apply" i]') ||
          node.querySelector?.('.jobs-easy-apply-modal, [class*="jobs-easy-apply" i]')
        ) {
          return true;
        }
      }
      return false;
    });
    if (easyApplyChanged) {
      refresh();
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

export function installJobCopilotContentRuntime() {
  installWidgetEventShield(window);
  if (runtimeInstalled) {
    void mountJobCopilotWidget({ force: false });
    return;
  }
  runtimeInstalled = true;
  hiddenThisDocument = false;
  void (async () => {
    try {
      await clearStalePersistentHideFlags();
    } catch {
      // ignore
    }
    await mountJobCopilotWidget();
  })();

  browser.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message.type === 'SHOW_WIDGET') {
      hiddenThisDocument = false;
      void mountJobCopilotWidget({ force: true, expand: true });
      return;
    }
    if (message.type === 'HIDE_WIDGET') {
      setJobCopilotHostHidden(true);
    }
  });

  watchApplySurfaces();
}
