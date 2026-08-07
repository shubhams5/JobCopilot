import { apiRequest } from '../src/shared/api-client';
import type { ExtensionMessage, ExtensionResponse } from '../src/shared/types';
import { getSettings, saveSettings } from '../src/shared/settings';

export default defineBackground(() => {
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
