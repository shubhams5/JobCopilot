import { FormEvent, useEffect, useState } from 'react';
import {
  apiRequest,
  ExtensionApiError,
} from '../../src/shared/api-client';
import { sendMessage } from '../../src/shared/messaging';
import { getSettings, saveSettings } from '../../src/shared/settings';
import type { ExtensionSettings, WidgetPrefs } from '../../src/shared/types';
import {
  BUILTIN_DOMAIN_KEYS,
  BUILTIN_DOMAIN_LABELS,
  type BuiltinDomainKey,
} from '../../src/sites/supported';
import { getWidgetPrefs, saveWidgetPrefs } from '../../src/shared/widget-prefs';

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>({
    apiBaseUrl: 'http://localhost:3001',
    extensionToken: '',
  });
  const [prefs, setPrefs] = useState<WidgetPrefs | null>(null);
  const [status, setStatus] = useState<string>('Loading…');
  const [health, setHealth] = useState<string>('');
  const [activateStatus, setActivateStatus] = useState<string>('');

  useEffect(() => {
    void (async () => {
      const [nextSettings, nextPrefs] = await Promise.all([
        getSettings(),
        getWidgetPrefs(),
      ]);
      setSettings(nextSettings);
      setPrefs(nextPrefs);
      setStatus('Ready');
    })();
  }, []);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setStatus('Saving…');
    await saveSettings(settings);
    if (prefs) {
      await saveWidgetPrefs(prefs);
    }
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
      const statusCode =
        error instanceof ExtensionApiError ? error.status : undefined;
      const base = settings.apiBaseUrl.trim().replace(/\/$/, '');
      if (statusCode === 404) {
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

  async function activateOnPage() {
    setActivateStatus('Requesting page access if needed…');
    const response = await sendMessage({ type: 'ACTIVATE_WIDGET' });
    if (!response.ok) {
      setActivateStatus(response.error);
      return;
    }
    setActivateStatus(
      'Widget activated on this tab. Assist session stays if one was already open.',
    );
  }

  function updateDomain(key: BuiltinDomainKey, enabled: boolean) {
    setPrefs((current) =>
      current
        ? {
            ...current,
            domainEnabled: {
              ...current.domainEnabled,
              [key]: enabled,
            },
          }
        : current,
    );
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

        <fieldset className="prefs">
          <legend>Widget visibility</legend>
          <p className="hint">
            The floating widget stays hidden on unrelated sites. Built-in job sites
            can auto-launch. Generic career portals need an explicit activate and
            Chrome host permission for that origin only.
          </p>
          <label className="choice">
            <input
              type="radio"
              name="launchMode"
              checked={prefs?.launchMode === 'auto'}
              onChange={() =>
                setPrefs((current) =>
                  current ? { ...current, launchMode: 'auto' } : current,
                )
              }
            />
            <span>Automatic launcher on supported application pages</span>
          </label>
          <label className="choice">
            <input
              type="radio"
              name="launchMode"
              checked={prefs?.launchMode === 'manual'}
              onChange={() =>
                setPrefs((current) =>
                  current ? { ...current, launchMode: 'manual' } : current,
                )
              }
            />
            <span>Manual activation only</span>
          </label>
        </fieldset>

        <fieldset className="prefs">
          <legend>Supported domains</legend>
          {BUILTIN_DOMAIN_KEYS.map((key) => (
            <label key={key} className="choice">
              <input
                type="checkbox"
                checked={prefs?.domainEnabled[key] !== false}
                onChange={(event) => updateDomain(key, event.target.checked)}
              />
              <span>{BUILTIN_DOMAIN_LABELS[key]}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="prefs">
          <legend>Naukri chat drawer</legend>
          <label className="choice">
            <input
              type="checkbox"
              checked={settings.autoFillVerifiedNaukri === true}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  autoFillVerifiedNaukri: event.target.checked,
                }))
              }
            />
            <span>Auto-fill verified answers in Naukri chat</span>
          </label>
          <label className="choice">
            <input
              type="checkbox"
              checked={settings.saveTypedNaukriAnswers !== false}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  saveTypedNaukriAnswers: event.target.checked,
                }))
              }
            />
            <span>Save answers I type in Naukri</span>
          </label>
        </fieldset>

        <div className="actions">
          <button type="submit">Save</button>
          <button type="button" className="secondary" onClick={checkHealth}>
            Test connection
          </button>
        </div>
      </form>

      <div className="actions stacked">
        <button type="button" onClick={activateOnPage}>
          Show / Activate JobCopilot on this page
        </button>
        <p className="hint">
          Use this if the launcher is missing after a reload. On company career sites
          Chrome may ask for host access. JobCopilot never bypasses a denied permission.
        </p>
      </div>

      <p className="status">{status}</p>
      {health ? <p className="health">{health}</p> : null}
      {activateStatus ? <p className="health">{activateStatus}</p> : null}
      <p className="hint">
        Drag the handle to move. Minimize to a compact launcher. Hide keeps the
        assist session. Assist Apply never auto-submits.
      </p>
    </main>
  );
}
