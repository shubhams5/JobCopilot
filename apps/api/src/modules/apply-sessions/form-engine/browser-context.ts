import { Injectable } from '@nestjs/common';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { Browser, BrowserContext, chromium } from 'playwright';

@Injectable()
export class ApplyBrowserContextService {
  async launch() {
    const headless = process.env.APPLY_SESSIONS_HEADLESS !== 'false';
    const channel =
      process.env.APPLY_SESSIONS_BROWSER_CHANNEL?.trim() ||
      (process.platform === 'win32' || process.platform === 'darwin'
        ? 'chrome'
        : undefined);

    const launchOptions: Parameters<typeof chromium.launch>[0] = {
      headless,
      slowMo: Number(process.env.APPLY_SESSIONS_SLOW_MO_MS ?? 0),
      args: ['--disable-dev-shm-usage', '--no-default-browser-check'],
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

    const context = await this.createContext(browser);
    const page = await context.newPage();
    return {
      browser,
      context,
      page,
    };
  }

  async createContext(browser: Browser): Promise<BrowserContext> {
    return browser.newContext({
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

  getScreenshotDir() {
    const directory =
      process.env.APPLY_SESSIONS_SCREENSHOT_DIR ||
      join(process.cwd(), 'automation-artifacts', 'apply-sessions');
    mkdirSync(directory, { recursive: true });
    return directory;
  }
}
