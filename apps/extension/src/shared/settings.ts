import type { ExtensionSettings } from './types';

const DEFAULT_SETTINGS: ExtensionSettings = {
  apiBaseUrl: 'http://127.0.0.1:3001',
  extensionToken: '',
  apiSecret: '',
  autoFillVerifiedNaukri: false,
};

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get([
    'apiBaseUrl',
    'extensionToken',
    'apiSecret',
    'autoFillVerifiedNaukri',
  ]);
  return {
    apiBaseUrl:
      typeof stored.apiBaseUrl === 'string' && stored.apiBaseUrl.trim()
        ? stored.apiBaseUrl.trim().replace(/\/$/, '')
        : DEFAULT_SETTINGS.apiBaseUrl,
    extensionToken:
      typeof stored.extensionToken === 'string' ? stored.extensionToken : '',
    apiSecret:
      typeof stored.apiSecret === 'string' ? stored.apiSecret : '',
    autoFillVerifiedNaukri: stored.autoFillVerifiedNaukri === true,
  };
}

export async function saveSettings(
  settings: ExtensionSettings,
): Promise<void> {
  await browser.storage.local.set({
    apiBaseUrl: settings.apiBaseUrl.trim().replace(/\/$/, ''),
    extensionToken: settings.extensionToken.trim(),
    apiSecret: (settings.apiSecret ?? '').trim(),
    autoFillVerifiedNaukri: settings.autoFillVerifiedNaukri === true,
  });
}
