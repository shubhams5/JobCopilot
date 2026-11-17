import ReactDOM from 'react-dom/client';
import { installHostClickShield } from '../form/detect-fill';
import { extractJobPageMeta, shouldInjectWidget } from '../sites/detect';
import type { ExtensionMessage } from '../shared/types';
import {
  getWidgetPrefs,
  pageHiddenKey,
  shouldAutoShowLauncher,
} from '../shared/widget-prefs';
import { canInjectJobCopilotHost } from './injection-guard';
import { JobCopilotWidget } from './JobCopilotWidget';
import './widget.css';

const ROOT_ID = 'jobcopilot-root';

export function hasJobCopilotRoot() {
  return Boolean(document.getElementById(ROOT_ID));
}

export function setJobCopilotHostHidden(hidden: boolean) {
  const host = document.getElementById(ROOT_ID);
  if (!host) return;
  host.dataset.jcHidden = hidden ? 'true' : 'false';
  host.style.display = hidden ? 'none' : '';
}

async function isPageHidden(): Promise<boolean> {
  const key = pageHiddenKey(location.hostname);
  try {
    const stored = await browser.storage.session.get(key);
    return stored[key] === true;
  } catch {
    const local = await browser.storage.local.get(key);
    return local[key] === true;
  }
}

export async function setPageWidgetHidden(hidden: boolean) {
  const key = pageHiddenKey(location.hostname);
  try {
    await browser.storage.session.set({ [key]: hidden });
  } catch {
    await browser.storage.local.set({ [key]: hidden });
  }
}

async function shouldMount(force = false): Promise<boolean> {
  if (force) return true;
  if (!shouldInjectWidget()) return false;
  const prefs = await getWidgetPrefs();
  if (await isPageHidden()) return false;
  return shouldAutoShowLauncher({
    prefs,
    hostname: location.hostname,
    pageEligible: true,
  });
}

export function mountJobCopilotWidget(options: { force?: boolean; expand?: boolean } = {}) {
  void (async () => {
    if (!(await shouldMount(options.force === true))) {
      return;
    }
    if (hasJobCopilotRoot()) {
      setJobCopilotHostHidden(false);
      await setPageWidgetHidden(false);
      window.dispatchEvent(
        new CustomEvent('jobcopilot:widget-command', {
          detail: { type: options.expand ? 'EXPAND' : 'SHOW' },
        }),
      );
      return;
    }

    if (!canInjectJobCopilotHost(document.getElementById(ROOT_ID)?.id ?? null)) {
      return;
    }

    const job = extractJobPageMeta();
    if (!job) {
      return;
    }

    await setPageWidgetHidden(false);

    const host = document.createElement('div');
    host.id = ROOT_ID;
    host.setAttribute('data-jobcopilot-host', 'true');
    host.dataset.jcHidden = 'false';
    const app = document.createElement('div');
    app.id = 'jobcopilot-app';
    host.appendChild(app);
    document.documentElement.appendChild(host);
    installHostClickShield(host);
    ReactDOM.createRoot(app).render(
      <JobCopilotWidget
        job={job}
        onUserHide={async () => {
          setJobCopilotHostHidden(true);
          await setPageWidgetHidden(true);
        }}
      />,
    );
    if (options.expand) {
      window.dispatchEvent(
        new CustomEvent('jobcopilot:widget-command', {
          detail: { type: 'EXPAND' },
        }),
      );
    }
  })();
}

export function installJobCopilotContentRuntime() {
  mountJobCopilotWidget();

  browser.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message.type === 'SHOW_WIDGET') {
      mountJobCopilotWidget({ force: true, expand: true });
      return;
    }
    if (message.type === 'HIDE_WIDGET') {
      setJobCopilotHostHidden(true);
      void setPageWidgetHidden(true);
    }
  });

  const observer = new MutationObserver(() => {
    if (!hasJobCopilotRoot()) {
      void mountJobCopilotWidget();
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}
