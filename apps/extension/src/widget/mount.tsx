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
  const hosts = Array.from(document.querySelectorAll(`[id="${ROOT_ID}"], [data-jobcopilot-host="true"]`));
  hosts.slice(1).forEach((node) => node.remove());
  return hosts[0] as HTMLElement | undefined;
}

function styleHostForTopLayer(host: HTMLElement) {
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.right = 'auto';
  host.style.bottom = 'auto';
  host.style.width = 'auto';
  host.style.height = 'auto';
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.border = '0';
  host.style.overflow = 'visible';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';
  host.style.display = '';
  host.style.background = 'transparent';
  try {
    // Top-layer beats LinkedIn Easy Apply dialog stacking.
    if (!host.hasAttribute('popover')) {
      host.setAttribute('popover', 'manual');
    }
    const popoverHost = host as HTMLElement & {
      showPopover?: () => void;
      matches?: (selector: string) => boolean;
    };
    if (!popoverHost.matches?.(':popover-open')) {
      popoverHost.showPopover?.();
    }
  } catch {
    // Popover API unavailable or already open — fixed max z-index still helps.
  }
}

export function raiseJobCopilotAbovePage() {
  const host = removeDuplicateJobCopilotHosts();
  if (!host) return;
  styleHostForTopLayer(host);
  // Keep host as the last child so sibling stacking loses less often.
  if (host.parentElement === document.documentElement) {
    document.documentElement.appendChild(host);
  } else {
    document.documentElement.appendChild(host);
  }
}

export function setJobCopilotHostHidden(hidden: boolean) {
  hiddenThisDocument = hidden;
  const host = document.getElementById(ROOT_ID);
  if (!host) return;
  host.dataset.jcHidden = hidden ? 'true' : 'false';
  // Never display:none the whole host — keep the compact launcher recoverable.
  if (hidden) {
    window.dispatchEvent(
      new CustomEvent('jobcopilot:widget-command', { detail: { type: 'MINIMIZE' } }),
    );
  } else {
    styleHostForTopLayer(host);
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
  const prefs = await getWidgetPrefs();
  return shouldAutoShowLauncher({
    prefs,
    hostname: location.hostname,
    pageEligible: true,
  });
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

  styleHostForTopLayer(host);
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
    // LinkedIn SPA job switches: reuse one host, refresh job meta.
    if (hasJobCopilotRoot() && !hiddenThisDocument) {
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
            '[aria-modal="true"], [role="dialog"], .jobs-easy-apply-modal, [class*="easy-apply" i]',
          ) ||
          node.querySelector?.(
            '[aria-modal="true"], [role="dialog"], .jobs-easy-apply-modal, [class*="easy-apply" i]',
          )
        ) {
          return true;
        }
      }
      return false;
    });
    if (meaningful) {
      refresh();
    } else if (!hasJobCopilotRoot() && !hiddenThisDocument) {
      void mountJobCopilotWidget();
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
    void mountJobCopilotWidget();
    return;
  }
  runtimeInstalled = true;
  hiddenThisDocument = false;
  void clearStalePersistentHideFlags().then(() => mountJobCopilotWidget());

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
