import { Page, Response } from 'playwright';
import { join } from 'path';
import {
  ApplyListingCandidate,
  CollectListingsContext,
  JobApplyAdapter,
  OpenApplyUiContext,
  createApplyLog,
} from './job-apply-adapter';
import { ApplySessionSource } from './apply-session.entity';

abstract class BrowserJobApplyAdapter implements JobApplyAdapter {
  abstract readonly source: ApplySessionSource;

  abstract collectListings(context: CollectListingsContext): Promise<{
    listings: ApplyListingCandidate[];
    logs: ReturnType<typeof createApplyLog>[];
  }>;

  async openApplyUi(context: OpenApplyUiContext) {
    const logs = [
      createApplyLog(
        'info',
        `Opening apply UI for ${context.listing.company} - ${context.listing.title}`,
      ),
    ];

    await context.page.goto(context.listing.url, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await this.openApplyModal(context.page, logs);
    return { logs };
  }

  protected abstract openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ): Promise<void>;

  protected async clickFirstMatching(
    page: Page,
    selectors: string[],
    logs: ReturnType<typeof createApplyLog>[],
    label: string,
  ) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await locator.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(createApplyLog('info', `Clicked ${label} (${selector})`));
      return true;
    }
    return false;
  }

  protected async dismissCommonOverlays(page: Page) {
    const dismissSelectors = [
      'button:has-text("Accept")',
      'button:has-text("Accept all")',
      'button:has-text("I agree")',
      'button:has-text("Got it")',
      'button:has-text("Not now")',
      'button:has-text("Maybe later")',
      'button:has-text("Skip")',
      'button[aria-label="Dismiss"]',
      'button[aria-label="Close"]',
      '.crossIcon',
      '#close-popup',
    ];
    for (const selector of dismissSelectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await locator.click({ timeout: 1500 }).catch(() => undefined);
    }
  }
}

export class LinkedInApplyAdapter extends BrowserJobApplyAdapter {
  readonly source = 'linkedin' as const;

  async collectListings(context: CollectListingsContext) {
    const logs = [createApplyLog('info', 'Warming LinkedIn session')];

    // Landing on /feed first reduces authwall / immediate session kill vs jumping to jobs.
    await context.page.goto('https://www.linkedin.com/feed/', {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await context.page.waitForTimeout(1500).catch(() => undefined);
    await this.dismissCommonOverlays(context.page);

    if (await this.isLoggedOut(context.page)) {
      logs.push(
        createApplyLog(
          'error',
          `LinkedIn session invalid after storage-state load (url=${context.page.url()}). Re-export storage-state with codegen while logged in, use system Chrome (default), and avoid running headless.`,
        ),
      );
      return { listings: [], logs };
    }

    logs.push(createApplyLog('info', 'Opening LinkedIn jobs search'));
    const params = new URLSearchParams({
      keywords: context.query ?? '',
      f_AL: 'true',
    });
    if (context.location) {
      params.set('location', context.location);
    }

    const searchUrl = `https://www.linkedin.com/jobs/search/?${params.toString()}`;
    await context.page.goto(searchUrl, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await context.page
      .waitForLoadState('networkidle', { timeout: getNetworkIdleTimeoutMs() })
      .catch(() => undefined);
    await context.page.waitForTimeout(1500).catch(() => undefined);
    await this.dismissCommonOverlays(context.page);

    if (await this.isLoggedOut(context.page)) {
      logs.push(
        createApplyLog(
          'error',
          `LinkedIn logged out during jobs navigation (url=${context.page.url()}). LinkedIn often invalidates automation sessions — re-run codegen login, keep APPLY_SESSIONS_HEADLESS=false, and prefer APPLY_SESSIONS_BROWSER_CHANNEL=chrome.`,
        ),
      );
      return { listings: [], logs };
    }

    const cardSelectors = [
      '.jobs-search-results__list-item',
      '.job-card-container',
      '.base-card',
      'li.scaffold-layout__list-item',
      'li.jobs-search-results__list-item',
      'div.job-card-list',
    ];

    await context.page
      .locator(cardSelectors.join(', '))
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => undefined);

    // Lazy list: scroll to force more cards to render.
    for (let i = 0; i < 4; i += 1) {
      await context.page.mouse.wheel(0, 900).catch(() => undefined);
      await context.page.waitForTimeout(400).catch(() => undefined);
    }

    const listings: ApplyListingCandidate[] = [];
    for (const selector of cardSelectors) {
      const cards = context.page.locator(selector);
      const count = await cards.count();
      if (count === 0) {
        continue;
      }

      for (
        let index = 0;
        index < count && listings.length < context.limit;
        index += 1
      ) {
        const card = cards.nth(index);
        const title = (
          await card
            .locator(
              '.job-card-list__title, a.job-card-container__link, .base-search-card__title, a strong, .artdeco-entity-lockup__title',
            )
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const company = (
          await card
            .locator(
              '.job-card-container__primary-description, .base-search-card__subtitle, .artdeco-entity-lockup__subtitle',
            )
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const href =
          (await card
            .locator(
              'a.job-card-container__link, a.base-card__full-link, a[href*="/jobs/view/"]',
            )
            .first()
            .getAttribute('href')
            .catch(() => null)) ?? null;
        if (!title || !href) {
          continue;
        }
        const url = href.startsWith('http')
          ? href
          : `https://www.linkedin.com${href}`;
        if (listings.some((listing) => listing.url === url)) {
          continue;
        }
        listings.push({
          title,
          company: company || 'Unknown company',
          url,
          easyApply: true,
          description: `${title} at ${company || 'Unknown company'}`,
        });
      }

      if (listings.length > 0) {
        break;
      }
    }

    logs.push(
      createApplyLog(
        'info',
        `Collected ${listings.length} LinkedIn listings (Easy Apply preferred via f_AL); url=${context.page.url()}`,
      ),
    );
    return { listings, logs };
  }

  private async isLoggedOut(page: Page) {
    const url = page.url().toLowerCase();
    if (
      url.includes('/login') ||
      url.includes('/uas/login') ||
      url.includes('authwall') ||
      url.includes('/checkpoint') ||
      url.includes('/signup')
    ) {
      return true;
    }
    const passwordVisible = await page
      .locator('input[type="password"]')
      .first()
      .isVisible()
      .catch(() => false);
    return passwordVisible;
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const clicked = await this.clickFirstMatching(
      page,
      [
        'button.jobs-apply-button',
        'button:has-text("Easy Apply")',
        'button:has-text("Apply")',
      ],
      logs,
      'Easy Apply',
    );
    if (!clicked) {
      logs.push(
        createApplyLog(
          'warning',
          'Easy Apply button not found; listing may require external apply',
        ),
      );
    }
  }
}

export class NaukriApplyAdapter extends BrowserJobApplyAdapter {
  readonly source = 'naukri' as const;

  async collectListings(context: CollectListingsContext) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const useRecommended = context.naukriMode === 'recommended';
    const searchUrl = useRecommended
      ? 'https://www.naukri.com/mnjuser/recommendedjobs'
      : buildNaukriSearchUrl(context.query ?? 'software', context.location);

    // Capture XHR payloads — recommended SPA often never exposes classic SRP cards.
    const apiListings: ApplyListingCandidate[] = [];
    const onResponse = async (response: Response) => {
      try {
        const url = response.url().toLowerCase();
        if (!url.includes('naukri.com')) {
          return;
        }
        if (
          !url.includes('recommend') &&
          !url.includes('jobapi') &&
          !url.includes('job-listing') &&
          !url.includes('/job/') &&
          !url.includes('cluster')
        ) {
          return;
        }
        const contentType = response.headers()['content-type'] ?? '';
        if (!contentType.includes('json')) {
          return;
        }
        const json = (await response.json().catch(() => null)) as unknown;
        if (!json) {
          return;
        }
        for (const listing of extractListingsFromUnknownJson(json)) {
          if (apiListings.some((existing) => existing.url === listing.url)) {
            continue;
          }
          apiListings.push(listing);
        }
      } catch {
        // Ignore non-JSON / aborted responses.
      }
    };
    context.page.on('response', onResponse);

    logs.push(createApplyLog('info', `Warming Naukri session`));
    await context.page.goto('https://www.naukri.com/mnjuser/homepage', {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await context.page.waitForTimeout(1000).catch(() => undefined);
    await this.dismissCommonOverlays(context.page);

    if (await this.isLoggedOut(context.page)) {
      context.page.off('response', onResponse);
      logs.push(
        createApplyLog(
          'error',
          `Naukri login required (url=${context.page.url()}). Re-export APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH while logged in.`,
        ),
      );
      return { listings: [], logs };
    }

    logs.push(createApplyLog('info', `Opening Naukri page: ${searchUrl}`));
    await context.page.goto(searchUrl, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await context.page
      .waitForLoadState('networkidle', { timeout: getNetworkIdleTimeoutMs() })
      .catch(() => undefined);

    // Recommended SPA hydrates slowly; give it time + scroll.
    await context.page.waitForTimeout(useRecommended ? 3500 : 1500).catch(() => undefined);
    await this.dismissCommonOverlays(context.page);

    // Recommended page often has tabs (e.g. "Jobs", "Companies"). Prefer Jobs.
    if (useRecommended) {
      await this.clickFirstMatching(
        context.page,
        [
          'a:has-text("Jobs")',
          'button:has-text("Jobs")',
          '[role="tab"]:has-text("Jobs")',
          'a:has-text("Recommended")',
        ],
        logs,
        'Recommended Jobs tab',
      );
      await context.page.waitForTimeout(1500).catch(() => undefined);
    }

    for (let i = 0; i < 5; i += 1) {
      await context.page.mouse.wheel(0, 1000).catch(() => undefined);
      await context.page.waitForTimeout(500).catch(() => undefined);
    }

    const cardSelector =
      '.srp-jobtuple-wrapper, .jobTuple, article.jobTuple, .cust-job-tuple, .styles_job-tuple-wrapper__, [class*="jobTuple"], [class*="job-tuple"], [class*="JobCard"], [class*="jobCard"], article[data-job-id], div[data-job-id], li[data-job-id], .list .row, .job-list-item, [class*="tuple"]';

    await context.page
      .locator(cardSelector)
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => undefined);

    const listings: ApplyListingCandidate[] = [];
    const cards = context.page.locator(cardSelector);
    const count = await cards.count();
    logs.push(
      createApplyLog(
        'info',
        `Naukri DOM after load: url=${context.page.url()} cardCount=${count} apiHits=${apiListings.length}`,
      ),
    );

    for (let index = 0; index < count && listings.length < context.limit; index += 1) {
      const card = cards.nth(index);
      const title = (
        await card
          .locator(
            'a.title, .title a, .title, a[class*="title"], .jobTitle a, a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"]',
          )
          .first()
          .innerText()
          .catch(() => '')
      ).trim();
      const company = (
        await card
          .locator(
            '.comp-name, .companyInfo a, .subTitle, a[class*="company"], [class*="comp-name"], [class*="companyName"]',
          )
          .first()
          .innerText()
          .catch(() => '')
      ).trim();
      const href =
        (await card
          .locator(
            'a.title, a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"], a[href*="job"]',
          )
          .first()
          .getAttribute('href')
          .catch(() => null)) ?? null;
      if (!title || !href) {
        continue;
      }
      listings.push({
        title,
        company: company || 'Unknown company',
        url: href.startsWith('http') ? href : `https://www.naukri.com${href}`,
        easyApply: true,
        description: `${title} at ${company || 'Unknown company'}`,
      });
    }

    if (listings.length === 0) {
      const fromDom = await scrapeNaukriAnchorsFromDom(context.page, context.limit);
      listings.push(...fromDom);
      logs.push(
        createApplyLog(
          'info',
          `Naukri DOM evaluate collected ${fromDom.length} listings`,
        ),
      );
    }

    if (listings.length === 0 && apiListings.length > 0) {
      listings.push(...apiListings.slice(0, context.limit));
      logs.push(
        createApplyLog(
          'info',
          `Naukri API intercept collected ${listings.length} listings`,
        ),
      );
    }

    if (listings.length === 0) {
      // Last resort: classic search URL even when recommended was requested.
      if (useRecommended) {
        logs.push(
          createApplyLog(
            'warning',
            'Recommended page returned 0 jobs; falling back to Naukri search URL',
          ),
        );
        context.page.off('response', onResponse);
        return this.collectListings({
          ...context,
          query: context.query?.trim() || 'software engineer',
          naukriMode: 'search',
        });
      }

      const screenshotPath = await captureDiagnosticScreenshot(
        context.page,
        'naukri-empty',
      );
      logs.push(
        createApplyLog(
          'warning',
          `Naukri found 0 listings. Check screenshot ${screenshotPath ?? '(unavailable)'}. If the Playwright window shows jobs but logs say 0, selectors need another update — paste session logs.`,
        ),
      );
    }

    context.page.off('response', onResponse);
    logs.push(
      createApplyLog('info', `Collected ${listings.length} Naukri listings`),
    );
    return { listings: listings.slice(0, context.limit), logs };
  }

  private async isLoggedOut(page: Page) {
    const url = page.url().toLowerCase();
    if (
      url.includes('/nlogin') ||
      url.includes('mnjuser/login') ||
      url.includes('/login') ||
      url.includes('register')
    ) {
      return true;
    }
    const passwordVisible = await page
      .locator('input[type="password"]')
      .first()
      .isVisible()
      .catch(() => false);
    return passwordVisible;
  }

  async tryBulkApply(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const eligible = context.listings.slice(0, 5);
    if (eligible.length === 0) {
      return { applied: false, logs };
    }

    const checkboxes = context.page.locator(
      'input[type="checkbox"][id*="job" i], .jobTuple input[type="checkbox"], .srp-jobtuple-wrapper input[type="checkbox"], [class*="jobTuple"] input[type="checkbox"], [class*="tuple"] input[type="checkbox"]',
    );
    const checkboxCount = await checkboxes.count();
    if (checkboxCount === 0) {
      logs.push(
        createApplyLog(
          'warning',
          'Naukri bulk checkboxes not found; sequential apply will be used',
        ),
      );
      return { applied: false, logs };
    }

    const selected = Math.min(checkboxCount, eligible.length);
    for (let index = 0; index < selected; index += 1) {
      await checkboxes.nth(index).check({ force: true }).catch(() => undefined);
    }

    const bulkClicked = await this.clickFirstMatching(
      context.page,
      [
        'button:has-text("Apply")',
        'button:has-text("Apply to")',
        '#bulkApplyButton',
        '.bulk-apply',
      ],
      logs,
      'Bulk Apply',
    );

    logs.push(
      createApplyLog(
        bulkClicked ? 'info' : 'warning',
        bulkClicked
          ? `Triggered Naukri bulk apply for ${selected} jobs`
          : 'Naukri bulk apply button was not clicked',
      ),
    );

    return { applied: bulkClicked, logs };
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const clicked = await this.clickFirstMatching(
      page,
      [
        'button:has-text("Apply")',
        'button:has-text("Apply on company site")',
        '#apply-button',
        '.apply-button',
        'button[id*="apply" i]',
      ],
      logs,
      'Apply',
    );
    if (!clicked) {
      logs.push(createApplyLog('warning', 'Naukri Apply button not found'));
    }
  }
}

export class CustomPortalAdapter extends BrowserJobApplyAdapter {
  constructor(readonly source: ApplySessionSource = 'custom') {
    super();
  }

  async collectListings(context: CollectListingsContext) {
    const url = context.jobUrl?.trim();
    if (!url) {
      return {
        listings: [],
        logs: [createApplyLog('error', 'jobUrl is required for direct/custom apply')],
      };
    }

    return {
      listings: [
        {
          title: context.query || 'Application',
          company: 'Unknown company',
          url,
          easyApply: true,
          description: context.query,
        },
      ],
      logs: [createApplyLog('info', `Direct apply URL: ${url}`)],
    };
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    await this.clickFirstMatching(
      page,
      [
        'button:has-text("Apply")',
        'a:has-text("Apply")',
        'button:has-text("Start application")',
        'button:has-text("Submit application")',
      ],
      logs,
      'Apply',
    );
  }
}

export function getJobApplyAdapter(source: ApplySessionSource): JobApplyAdapter {
  if (source === 'linkedin') {
    return new LinkedInApplyAdapter();
  }
  if (source === 'naukri') {
    return new NaukriApplyAdapter();
  }
  return new CustomPortalAdapter(source);
}

function buildNaukriSearchUrl(query: string, location?: string) {
  const slug = toSlug(query);
  const locationSlug = location ? `-${toSlug(location)}` : '';
  return `https://www.naukri.com/${slug}-jobs${locationSlug}`;
}

function toSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getNavigationTimeoutMs() {
  return Number(process.env.APPLY_SESSIONS_NAVIGATION_TIMEOUT_MS ?? 30000);
}

function getNetworkIdleTimeoutMs() {
  return Number(process.env.APPLY_SESSIONS_NETWORK_IDLE_TIMEOUT_MS ?? 8000);
}

async function scrapeNaukriAnchorsFromDom(page: Page, limit: number) {
  const raw = await page
    .evaluate(() => {
      const anchors = Array.from(
        document.querySelectorAll<HTMLAnchorElement>(
          'a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"], a[href*="jobdesc"], a.title',
        ),
      );
      return anchors.map((anchor) => ({
        title: (anchor.innerText || anchor.getAttribute('title') || '').trim(),
        href: anchor.getAttribute('href') || '',
      }));
    })
    .catch(() => [] as Array<{ title: string; href: string }>);

  const listings: ApplyListingCandidate[] = [];
  for (const item of raw) {
    if (listings.length >= limit) {
      break;
    }
    const title = item.title.replace(/\s+/g, ' ').trim();
    if (!title || title.length < 3 || !item.href) {
      continue;
    }
    if (/login|register|forgot|logout/i.test(item.href)) {
      continue;
    }
    const url = item.href.startsWith('http')
      ? item.href
      : `https://www.naukri.com${item.href}`;
    if (listings.some((listing) => listing.url === url)) {
      continue;
    }
    listings.push({
      title,
      company: 'Unknown company',
      url,
      easyApply: true,
      description: title,
    });
  }
  return listings;
}

function extractListingsFromUnknownJson(
  payload: unknown,
  depth = 0,
): ApplyListingCandidate[] {
  if (depth > 6 || payload == null) {
    return [];
  }

  if (Array.isArray(payload)) {
    return payload.flatMap((item) => extractListingsFromUnknownJson(item, depth + 1));
  }

  if (typeof payload !== 'object') {
    return [];
  }

  const record = payload as Record<string, unknown>;
  const title =
    asNonEmptyString(record.title) ||
    asNonEmptyString(record.jobTitle) ||
    asNonEmptyString(record.designation);
  const company =
    asNonEmptyString(record.companyName) ||
    asNonEmptyString(record.company) ||
    asNonEmptyString(record.companyText) ||
    'Unknown company';
  const href =
    asNonEmptyString(record.jdURL) ||
    asNonEmptyString(record.jobUrl) ||
    asNonEmptyString(record.url) ||
    asNonEmptyString(record.staticUrl) ||
    asNonEmptyString(record.jobId) ||
    asNonEmptyString(record.id);

  const listings: ApplyListingCandidate[] = [];
  if (title && href) {
    let url = href;
    if (/^\d+$/.test(href)) {
      url = `https://www.naukri.com/job-listings-${href}`;
    } else if (href.startsWith('/')) {
      url = `https://www.naukri.com${href}`;
    } else if (!href.startsWith('http')) {
      url = `https://www.naukri.com/${href}`;
    }
    listings.push({
      title,
      company,
      url,
      easyApply: true,
      description: `${title} at ${company}`,
    });
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      listings.push(...extractListingsFromUnknownJson(value, depth + 1));
    }
  }
  return listings;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function captureDiagnosticScreenshot(page: Page, label: string) {
  try {
    const directory =
      process.env.APPLY_SESSIONS_SCREENSHOT_DIR ||
      join(process.cwd(), 'automation-artifacts', 'apply-sessions');
    const { mkdirSync } = await import('fs');
    mkdirSync(directory, { recursive: true });
    const path = join(directory, `${label}-${Date.now()}.png`);
    await page.screenshot({ path, fullPage: true });
    return path;
  } catch {
    return undefined;
  }
}
