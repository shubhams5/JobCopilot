import { Injectable } from '@nestjs/common';
import { existsSync } from 'fs';
import { Browser, BrowserContext, chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { ApplySessionSource } from '../apply-session.entity';

@Injectable()
export class ApplyBrowserContextService {
  async launch(source?: ApplySessionSource) {
    const headless = process.env.APPLY_SESSIONS_HEADLESS !== 'false';
    const channel =
      process.env.APPLY_SESSIONS_BROWSER_CHANNEL?.trim() ||
      // Real Chrome is far less likely to get LinkedIn session kills than stock Chromium.
      (process.platform === 'win32' || process.platform === 'darwin'
        ? 'chrome'
        : undefined);

    const launchOptions: Parameters<typeof chromium.launch>[0] = {
      headless,
      slowMo: Number(process.env.APPLY_SESSIONS_SLOW_MO_MS ?? 0),
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-default-browser-check',
      ],
      // Prevent Playwright from keeping the Node process alive forever if Chrome hangs.
      timeout: Number(process.env.APPLY_SESSIONS_BROWSER_LAUNCH_TIMEOUT_MS ?? 30000),
    };

    if (channel && process.env.APPLY_SESSIONS_USE_CHROMIUM !== 'true') {
      launchOptions.channel = channel;
    }

    let browser: Browser;
    try {
      browser = await chromium.launch(launchOptions);
    } catch {
      // Fall back when system Chrome is not installed.
      delete launchOptions.channel;
      browser = await chromium.launch(launchOptions);
    }

    const context = await this.createContext(browser, source);
    await this.applyStealth(context);
    const page = await context.newPage();
    return {
      browser,
      context,
      page,
      storageStatePath: this.resolveStorageStatePath(source),
    };
  }

  async createContext(
    browser: Browser,
    source?: ApplySessionSource,
  ): Promise<BrowserContext> {
    const storageState = this.resolveStorageStatePath(source);

    return browser.newContext({
      storageState: storageState || undefined,
      locale: process.env.APPLY_SESSIONS_LOCALE || 'en-IN',
      timezoneId: process.env.APPLY_SESSIONS_TIMEZONE || 'Asia/Kolkata',
      userAgent:
        process.env.APPLY_SESSIONS_USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: {
        width: Number(process.env.APPLY_SESSIONS_VIEWPORT_WIDTH ?? 1366),
        height: Number(process.env.APPLY_SESSIONS_VIEWPORT_HEIGHT ?? 768),
      },
    });
  }

  async persistStorageState(
    context: BrowserContext,
    source?: ApplySessionSource,
  ): Promise<string | undefined> {
    const path = this.resolveStorageStatePath(source);
    if (!path) {
      return undefined;
    }
    await context.storageState({ path });
    return path;
  }

  resolveStorageStatePath(source?: ApplySessionSource): string | undefined {
    const candidates: Array<string | undefined> = [];

    if (source === 'linkedin') {
      candidates.push(process.env.APPLY_SESSIONS_LINKEDIN_STORAGE_STATE_PATH);
    }
    if (source === 'naukri') {
      candidates.push(process.env.APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH);
    }

    candidates.push(
      process.env.APPLY_SESSIONS_STORAGE_STATE_PATH,
      process.env.APPLICATION_AUTOMATION_STORAGE_STATE_PATH,
    );

    for (const candidate of candidates) {
      const path = candidate?.trim();
      if (path && existsSync(path)) {
        return path;
      }
    }

    return undefined;
  }

  getScreenshotDir() {
    const directory =
      process.env.APPLY_SESSIONS_SCREENSHOT_DIR ||
      join(process.cwd(), 'automation-artifacts', 'apply-sessions');
    mkdirSync(directory, { recursive: true });
    return directory;
  }

  private async applyStealth(context: BrowserContext) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
      // Playwright/Chromium often expose an empty chrome.runtime; give sites a stub.
      const chrome = (window as unknown as { chrome?: unknown }).chrome;
      if (!chrome) {
        (window as unknown as { chrome: Record<string, unknown> }).chrome = {
          runtime: {},
        };
      }
    });
  }
}
