import { apiRequest } from '../src/shared/api-client';
import type { ExtensionMessage, ExtensionResponse } from '../src/shared/types';
import { getSettings, saveSettings } from '../src/shared/settings';
import { getWidgetPrefs, saveWidgetPrefs } from '../src/shared/widget-prefs';
import {
  isBuiltinSupportedHost,
  originPatternForUrl,
} from '../src/sites/supported';
import { permissionDeniedMessage } from '../src/widget/injection-guard';

const OPTIONAL_SCRIPT_ID = 'jobcopilot-optional';

async function ensureOptionalContentScript() {
  try {
    const existing = await browser.scripting.getRegisteredContentScripts({
      ids: [OPTIONAL_SCRIPT_ID],
    });
    if (existing.length) return;
  } catch {
    // Older Chromium builds may not support getRegisteredContentScripts the same way.
  }

  await browser.scripting.registerContentScripts([
    {
      id: OPTIONAL_SCRIPT_ID,
      // WXT emits runtime scripts at the extension root, not under content-scripts/.
      js: ['content-optional.js'],
      css: ['assets/content-optional.css'],
      matches: ['https://*/*', 'http://*/*'],
      excludeMatches: [
        '*://www.linkedin.com/*',
        '*://*.linkedin.com/*',
        '*://www.naukri.com/*',
        '*://*.naukri.com/*',
        '*://www.indeed.com/*',
        '*://*.indeed.com/*',
        '*://boards.greenhouse.io/*',
        '*://*.greenhouse.io/*',
        '*://jobs.lever.co/*',
        '*://*.lever.co/*',
        '*://*.myworkdayjobs.com/*',
        '*://jobs.ashbyhq.com/*',
        '*://*.ashbyhq.com/*',
      ],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    },
  ]);
}

async function activateOnTab(tabId: number) {
  const tab = await browser.tabs.get(tabId);
  const url = tab.url || '';
  if (!/^https?:/i.test(url)) {
    throw new Error('Open an http(s) job application page first.');
  }

  const hostname = new URL(url).hostname;
  const origin = originPatternForUrl(url);
  if (!origin) {
    throw new Error('This page cannot grant JobCopilot host access.');
  }

  if (!isBuiltinSupportedHost(hostname)) {
    const already = await browser.permissions.contains({ origins: [origin] });
    if (!already) {
      const granted = await browser.permissions.request({ origins: [origin] });
      if (!granted) {
        throw new Error(permissionDeniedMessage(origin));
      }
    }
    await ensureOptionalContentScript();
  }

  try {
    await browser.tabs.sendMessage(tabId, { type: 'SHOW_WIDGET' });
    return { activated: true, injected: false };
  } catch {
    if (isBuiltinSupportedHost(hostname)) {
      await browser.scripting.executeScript({
        target: { tabId },
        files: ['/content-scripts/content.js'],
      });
      try {
        await browser.scripting.insertCSS({
          target: { tabId },
          files: ['/content-scripts/content.css'],
        });
      } catch {
        // CSS may already be present.
      }
    } else {
      await browser.scripting.executeScript({
        target: { tabId },
        files: ['content-optional.js' as '/content-scripts/content.js'],
      });
      try {
        await browser.scripting.insertCSS({
          target: { tabId },
          files: ['assets/content-optional.css' as '/content-scripts/content.css'],
        });
      } catch {
        // CSS may already be present.
      }
    }
    await browser.tabs.sendMessage(tabId, { type: 'SHOW_WIDGET' });
    return { activated: true, injected: true };
  }
}

export default defineBackground(() => {
  browser.commands.onCommand.addListener((command) => {
    if (command !== 'assist-apply' && command !== 'confirm-fill') {
      return;
    }
    void (async () => {
      const [activeTab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (activeTab?.id == null) {
        return;
      }
      await browser.tabs
        .sendMessage(activeTab.id, { type: 'JC_COMMAND', command })
        .catch(() => undefined);
    })();
  });

  browser.runtime.onMessage.addListener(
    (message: ExtensionMessage, _sender, sendResponse) => {
      void (async () => {
        try {
          if (message.type === 'PING') {
            sendResponse({ ok: true, data: { pong: true } } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'GET_SETTINGS') {
            sendResponse({
              ok: true,
              data: await getSettings(),
            } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'SAVE_SETTINGS') {
            await saveSettings(message.settings);
            sendResponse({ ok: true, data: true } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'GET_WIDGET_PREFS') {
            sendResponse({
              ok: true,
              data: await getWidgetPrefs(),
            } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'SAVE_WIDGET_PREFS') {
            sendResponse({
              ok: true,
              data: await saveWidgetPrefs(message.prefs),
            } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'ACTIVATE_WIDGET') {
            const tabId =
              message.tabId ??
              (
                await browser.tabs.query({
                  active: true,
                  currentWindow: true,
                })
              )[0]?.id;
            if (tabId == null) {
              throw new Error('No active tab found.');
            }
            const result = await activateOnTab(tabId);
            sendResponse({ ok: true, data: result } satisfies ExtensionResponse);
            return;
          }
          if (message.type === 'API_REQUEST') {
            const data = await apiRequest(message.path, {
              method: message.method,
              body: message.body,
            });
            sendResponse({ ok: true, data } satisfies ExtensionResponse);
            return;
          }
          sendResponse({ ok: false, error: 'Unknown message' } satisfies ExtensionResponse);
        } catch (error) {
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          } satisfies ExtensionResponse);
        }
      })();
      return true;
    },
  );
});
