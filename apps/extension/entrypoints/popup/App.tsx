import { FormEvent, useEffect, useState } from 'react';
import {
  apiRequest,
  ExtensionApiError,
} from '../../src/shared/api-client';
import { getSettings, saveSettings } from '../../src/shared/settings';
import type { ExtensionSettings } from '../../src/shared/types';

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>({
    apiBaseUrl: 'http://localhost:3001',
    extensionToken: '',
  });
  const [status, setStatus] = useState<string>('Loading…');
  const [health, setHealth] = useState<string>('');

  useEffect(() => {
    void getSettings().then((value) => {
      setSettings(value);
      setStatus('Ready');
    });
  }, []);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setStatus('Saving…');
    await saveSettings(settings);
    setStatus('Saved');
  }

  async function checkHealth() {
    setHealth('Checking…');
    try {
      await saveSettings(settings);
      const base = settings.apiBaseUrl.trim().replace(/\/$/, '');
      const data = await apiRequest<{
        ok: boolean;
        message?: string;
        tokenConfigured?: boolean;
        hint?: string;
      }>('/extension/health', { method: 'GET', requireAuth: false });

      const parts = [
        data.message || (data.ok ? 'Connected' : 'Unexpected response'),
        `URL: ${base}/extension/health`,
      ];
      if (data.tokenConfigured === false) {
        parts.push(
          'API has no JOBCOPILOT_EXTENSION_TOKEN yet — set it and restart the API.',
        );
      } else if (!settings.extensionToken.trim()) {
        parts.push('Add the same token in this popup before using widget actions.');
      } else {
        parts.push('Token field is set.');
      }
      if (data.hint) {
        parts.push(data.hint);
      }
      setHealth(parts.join(' · '));
    } catch (error) {
      const status =
        error instanceof ExtensionApiError ? error.status : undefined;
      const base = settings.apiBaseUrl.trim().replace(/\/$/, '');
      if (status === 404) {
        setHealth(
          `404 at ${base}/extension/health — that server does not have the extension routes. Restart the API from D:\\Projects\\JobCopilot (port 3001), not the Next.js web app (3000) and not an old D:\\JobCopilot build.`,
        );
        return;
      }
      setHealth(
        `${error instanceof Error ? error.message : String(error)} · tried ${base}/extension/health`,
      );
    }
  }

  return (
    <main className="shell">
      <header>
        <img src="/icons/icon-48.png" width={40} height={40} alt="" />
        <div>
          <p className="eyebrow">JobCopilot</p>
          <h1>Extension settings</h1>
        </div>
      </header>

      <form onSubmit={onSave}>
        <label>
          <span>API base URL</span>
          <input
            value={settings.apiBaseUrl}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                apiBaseUrl: event.target.value,
              }))
            }
            placeholder="http://localhost:3001"
            required
          />
        </label>
        <label>
          <span>Extension token</span>
          <input
            value={settings.extensionToken}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                extensionToken: event.target.value,
              }))
            }
            placeholder="JOBCOPILOT_EXTENSION_TOKEN"
            required
          />
        </label>
        <div className="actions">
          <button type="submit">Save</button>
          <button type="button" className="secondary" onClick={checkHealth}>
            Test connection
          </button>
        </div>
      </form>

      <p className="status">{status}</p>
      {health ? <p className="health">{health}</p> : null}
      <p className="hint">
        Open a job page on LinkedIn, Naukri, Indeed, Greenhouse, Lever, Workday,
        or Ashby to use the floating widget. Assist Apply never auto-submits.
      </p>
    </main>
  );
}
