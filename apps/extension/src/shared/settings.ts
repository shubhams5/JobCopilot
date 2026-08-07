import type { ExtensionSettings } from './types';

const DEFAULT_SETTINGS: ExtensionSettings = {
  apiBaseUrl: 'http://localhost:3001',
  extensionToken: '',
};

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get([
    'apiBaseUrl',
    'extensionToken',
  ]);
  return {
    apiBaseUrl:
      typeof stored.apiBaseUrl === 'string' && stored.apiBaseUrl.trim()
        ? stored.apiBaseUrl.trim().replace(/\/$/, '')
        : DEFAULT_SETTINGS.apiBaseUrl,
    extensionToken:
      typeof stored.extensionToken === 'string' ? stored.extensionToken : '',
  };
}

export async function saveSettings(
  settings: ExtensionSettings,
): Promise<void> {
  await browser.storage.local.set({
    apiBaseUrl: settings.apiBaseUrl.trim().replace(/\/$/, ''),
    extensionToken: settings.extensionToken.trim(),
  });
}
