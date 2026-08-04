import { Injectable } from '@nestjs/common';
import { Browser, BrowserContext, chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

@Injectable()
export class ApplyBrowserContextService {
  async launch() {
    const browser = await chromium.launch({
      headless: process.env.APPLY_SESSIONS_HEADLESS !== 'false',
      slowMo: Number(process.env.APPLY_SESSIONS_SLOW_MO_MS ?? 0),
    });
    const context = await this.createContext(browser);
    const page = await context.newPage();
    return { browser, context, page };
  }

  async createContext(browser: Browser): Promise<BrowserContext> {
    const storageState =
      process.env.APPLY_SESSIONS_STORAGE_STATE_PATH ||
      process.env.APPLICATION_AUTOMATION_STORAGE_STATE_PATH;

    return browser.newContext({
      storageState: storageState || undefined,
      userAgent:
        process.env.APPLY_SESSIONS_USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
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
