import ReactDOM from 'react-dom/client';
import { installHostClickShield } from '../form/detect-fill';
import { extractJobPageMeta, shouldInjectWidget } from '../sites/detect';
import type { ExtensionMessage, JobPageMeta } from '../shared/types';
import {
  getWidgetPrefs,
  pageHiddenKey,
  shouldAutoShowLauncher,
} from '../shared/widget-prefs';
import { canInjectJobCopilotHost } from './injection-guard';
import { JobCopilotWidget } from './JobCopilotWidget';
import './widget.css';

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

function findOpenApplySurface(): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      '.jobs-easy-apply-modal, [class*="jobs-easy-apply-modal" i], [aria-modal="true"], dialog[open], [role="dialog"]',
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

  const surface = findOpenApplySurface();
  if (surface && host.parentElement !== surface) {
    // Sit inside the open Easy Apply / dialog stacking context.
    surface.appendChild(host);
  } else if (!surface) {
    document.documentElement.appendChild(host);
  } else {
    surface.appendChild(host);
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
    const app = document.createElement('div');
    app.id = APP_ID;
    host.appendChild(app);
    document.documentElement.appendChild(host);
    installHostClickShield(host);
    reactRoot = ReactDOM.createRoot(app);
  }

  styleHostVisible(host);
  const app = host.querySelector(`#${APP_ID}`) ?? host;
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
  const refresh = () => {
    raiseJobCopilotAbovePage();
    if (hasJobCopilotRoot() && !hiddenThisDocument) {
      void mountJobCopilotWidget();
    } else if (!hasJobCopilotRoot() && !hiddenThisDocument) {
      void mountJobCopilotWidget();
    }
  };

  const observer = new MutationObserver((mutations) => {
    removeDuplicateJobCopilotHosts();
    const meaningful = mutations.some((mutation) => {
      for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
        if (!(node instanceof Element)) continue;
        if (node.id === ROOT_ID || node.getAttribute?.('data-jobcopilot-host')) continue;
        if (
          node.matches?.(
            '[aria-modal="true"], [role="dialog"], dialog, .jobs-easy-apply-modal, [class*="easy-apply" i]',
          ) ||
          node.querySelector?.(
            '[aria-modal="true"], [role="dialog"], dialog, .jobs-easy-apply-modal, [class*="easy-apply" i]',
          )
        ) {
          return true;
        }
      }
      return false;
    });
    if (meaningful || !hasJobCopilotRoot()) {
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
