import { Injectable } from '@nestjs/common';
import { existsSync } from 'fs';
import { Browser, BrowserContext, chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { ApplySessionSource } from '../apply-session.entity';

@Injectable()
export class ApplyBrowserContextService {
  async launch(source?: ApplySessionSource) {
    const browser = await chromium.launch({
      headless: process.env.APPLY_SESSIONS_HEADLESS !== 'false',
      slowMo: Number(process.env.APPLY_SESSIONS_SLOW_MO_MS ?? 0),
    });
    const context = await this.createContext(browser, source);
    const page = await context.newPage();
    return { browser, context, page, storageStatePath: this.resolveStorageStatePath(source) };
  }

  async createContext(
    browser: Browser,
    source?: ApplySessionSource,
  ): Promise<BrowserContext> {
    const storageState = this.resolveStorageStatePath(source);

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
}
