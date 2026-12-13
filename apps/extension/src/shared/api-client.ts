import { getSettings } from './settings';

export class ExtensionApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ExtensionApiError';
  }
}

export async function apiRequest<T>(
  path: string,
  init: { method?: string; body?: unknown; requireAuth?: boolean } = {},
): Promise<T> {
  const settings = await getSettings();
  const requireAuth = init.requireAuth !== false;
  if (requireAuth && !settings.extensionToken) {
    throw new ExtensionApiError(
      'Extension token missing. Open the JobCopilot popup and set JOBCOPILOT_EXTENSION_TOKEN.',
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (settings.extensionToken) {
    headers.Authorization = `Bearer ${settings.extensionToken}`;
  }
  const apiSecret = settings.apiSecret?.trim() || settings.extensionToken?.trim();
  if (apiSecret) {
    headers['x-jobcopilot-secret'] = apiSecret;
  }

  const response = await fetch(`${settings.apiBaseUrl}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload &&
      'message' in payload &&
      (payload as { message: unknown }).message
        ? Array.isArray((payload as { message: unknown }).message)
          ? ((payload as { message: string[] }).message).join(', ')
          : String((payload as { message: unknown }).message)
        : `Request failed (${response.status})`;
    throw new ExtensionApiError(message, response.status);
  }

  return payload as T;
}
