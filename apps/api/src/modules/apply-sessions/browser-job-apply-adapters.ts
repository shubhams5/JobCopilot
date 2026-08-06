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

    if (!context.skipSessionWarmup) {
      // Landing on /feed first reduces authwall / immediate session kill vs jumping to jobs.
      await safeGoto(
        context.page,
        'https://www.linkedin.com/feed/',
        logs,
        'LinkedIn feed',
      );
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
    await safeGoto(context.page, searchUrl, logs, 'LinkedIn jobs search');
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
      url.includes('/uas/login') ||
      url.includes('/login') ||
      url.includes('authwall') ||
      url.includes('/checkpoint/lg/') ||
      url.includes('/checkpoint/challenges') ||
      url.includes('/signup')
    ) {
      // Jobs/feed URLs can contain "login" fragments in query params; require path signals.
      const onJobsOrFeed =
        url.includes('/jobs') || url.includes('/feed') || url.includes('/in/');
      return !onJobsOrFeed;
    }
    return false;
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
    const pushLog = async (
      level: 'info' | 'warning' | 'error',
      message: string,
    ) => {
      const entry = createApplyLog(level, message);
      logs.push(entry);
      await context.onLog?.(entry);
    };

    const useRecommended = context.naukriMode === 'recommended';
    const searchUrl = useRecommended
      ? 'https://www.naukri.com/mnjuser/recommendedjobs'
      : buildNaukriSearchUrl(context.query ?? 'software', context.location);

    // Capture XHR payloads — keep this non-blocking so it cannot stall navigation.
    const apiListings: ApplyListingCandidate[] = [];
    const onResponse = (response: Response) => {
      void (async () => {
        try {
          const url = response.url().toLowerCase();
          if (!url.includes('naukri.com')) {
            return;
          }
          if (
            !url.includes('recommend') &&
            !url.includes('jobapi') &&
            !url.includes('suggestedjob')
          ) {
            return;
          }
          const contentType = response.headers()['content-type'] ?? '';
          if (!contentType.includes('json')) {
            return;
          }
          const json = (await Promise.race([
            response.json().catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
          ])) as unknown;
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
      })();
    };
    context.page.on('response', onResponse);

    try {
      // Recommended: go straight to the dashboard. Homepage warm-up often hangs
      // on Naukri SPA traffic and produced "Running with no logs".
      if (!context.skipSessionWarmup && !useRecommended) {
        await pushLog('info', 'Warming Naukri session (homepage)');
        await safeGoto(
          context.page,
          'https://www.naukri.com/mnjuser/homepage',
          logs,
          'Naukri homepage',
        );
        await context.page.waitForTimeout(800).catch(() => undefined);
        await this.dismissCommonOverlays(context.page);

        if (await this.isLoggedOut(context.page)) {
          await pushLog(
            'error',
            `Naukri login required (url=${context.page.url()}). Re-export APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH while logged in.`,
          );
          return { listings: [], logs };
        }
      }

      await pushLog('info', `Opening Naukri page: ${searchUrl}`);
      await safeGoto(context.page, searchUrl, logs, 'Naukri listings');
      // Do not wait for networkidle — Naukri recommended keeps polling forever.
      await context.page.waitForTimeout(useRecommended ? 2500 : 1000).catch(() => undefined);
      await this.dismissCommonOverlays(context.page);
      await pushLog('info', `Loaded url=${context.page.url()}`);

      if (useRecommended) {
        await context.page
          .getByText(/Recommended jobs for you/i)
          .first()
          .waitFor({ state: 'visible', timeout: 12000 })
          .catch(() => undefined);

        const appliesTab = context.page
          .locator('[role="tab"], button, a')
          .filter({ hasText: /^Applies/i })
          .first();
        if ((await appliesTab.count()) > 0) {
          const visible = await appliesTab.isVisible().catch(() => false);
          if (visible) {
            await appliesTab.click({ timeout: 3000 }).catch(() => undefined);
            await pushLog('info', 'Clicked Applies tab');
            await context.page.waitForTimeout(1500).catch(() => undefined);
          }
        }
      }

      for (let i = 0; i < 4; i += 1) {
        await context.page.mouse.wheel(0, 1000).catch(() => undefined);
        await context.page.waitForTimeout(350).catch(() => undefined);
      }

      // Give XHR intercept a moment to settle after scroll.
      await context.page.waitForTimeout(800).catch(() => undefined);

      const listings: ApplyListingCandidate[] = [];

      // Prefer API payloads first — DOM card selectors match ~100+ false nodes and hang.
      if (apiListings.length > 0) {
        listings.push(...apiListings.slice(0, context.limit));
        await pushLog(
          'info',
          `Naukri API intercept collected ${listings.length} listings (of ${apiListings.length} hits)`,
        );
      }

      if (listings.length === 0 && useRecommended) {
        await pushLog('info', 'Scraping recommended job cards');
        const fromRecommended = await scrapeNaukriRecommendedCards(
          context.page,
          context.limit,
        );
        listings.push(...fromRecommended);
        await pushLog(
          'info',
          `Naukri recommended card scrape collected ${fromRecommended.length} listings`,
        );
      }

      if (listings.length === 0) {
        const fromDom = await scrapeNaukriAnchorsFromDom(
          context.page,
          context.limit,
        );
        listings.push(...fromDom);
        await pushLog(
          'info',
          `Naukri DOM evaluate collected ${fromDom.length} listings`,
        );
      }

      // Narrow classic SRP selectors only — avoid broad [class*="tuple"] which matched 113 nodes.
      if (listings.length === 0) {
        const cardSelector =
          '.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, .jobTuple';
        await context.page
          .locator(cardSelector)
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => undefined);

        const cards = context.page.locator(cardSelector);
        const count = await cards.count();
        const maxScan = Math.min(count, Math.max(context.limit * 4, 20));
        await pushLog(
          'info',
          `Naukri SRP scan: url=${context.page.url()} cardCount=${count} scanning=${maxScan} apiHits=${apiListings.length}`,
        );

        for (
          let index = 0;
          index < maxScan && listings.length < context.limit;
          index += 1
        ) {
          const card = cards.nth(index);
          const title = (
            await card
              .locator('a.title, .title a, a[href*="job-listings"]')
              .first()
              .innerText()
              .catch(() => '')
          ).trim();
          const company = (
            await card
              .locator('.comp-name, a.comp-name, .companyInfo a')
              .first()
              .innerText()
              .catch(() => '')
          ).trim();
          const href =
            (await card
              .locator('a.title, a[href*="job-listings"]')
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
      } else {
        await pushLog(
          'info',
          `Naukri collection ready: url=${context.page.url()} listings=${listings.length} apiHits=${apiListings.length}`,
        );
      }

      if (listings.length === 0) {
        const screenshotPath = await captureDiagnosticScreenshot(
          context.page,
          'naukri-empty',
        );
        await pushLog(
          'warning',
          `Naukri found 0 listings. Check screenshot ${screenshotPath ?? '(unavailable)'}.`,
        );
      }

      await pushLog('info', `Collected ${listings.length} Naukri listings`);
      return { listings: listings.slice(0, context.limit), logs };
    } finally {
      context.page.off('response', onResponse);
    }
  }

  private async isLoggedOut(page: Page) {
    const url = page.url().toLowerCase();
    if (
      url.includes('/nlogin') ||
      url.includes('mnjuser/login') ||
      (url.includes('/login') && !url.includes('recommended') && !url.includes('mnjuser'))
    ) {
      return true;
    }
    // Recommended dashboard can include modal password fields; URL is authoritative.
    if (url.includes('recommendedjobs') || url.includes('mnjuser')) {
      return false;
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

    await ensureNaukriRecommendedPage(context.page, logs);

    const titles = eligible.map((listing) => listing.title);
    const selected = await selectNaukriRecommendedCards(context.page, titles);
    logs.push(
      createApplyLog(
        selected > 0 ? 'info' : 'warning',
        `Naukri recommended: selected ${selected}/${titles.length} job cards`,
      ),
    );

    if (selected === 0) {
      logs.push(
        createApplyLog(
          'warning',
          'Naukri bulk checkboxes/cards not selected; will try per-job recommended apply',
        ),
      );
      return { applied: false, logs };
    }

    const bulkClicked = await clickNaukriBulkApply(context.page, logs);
    if (bulkClicked) {
      await context.page.waitForTimeout(2500).catch(() => undefined);
      await dismissNaukriApplyChatIfNeeded(context.page, logs);
    }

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

  async applyOnRecommendedPage(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const results: Array<{ title: string; applied: boolean; message: string }> =
      [];

    await ensureNaukriRecommendedPage(context.page, logs);

    for (const listing of context.listings.slice(0, 5)) {
      const selected = await selectNaukriRecommendedCards(context.page, [
        listing.title,
      ]);
      if (selected === 0) {
        results.push({
          title: listing.title,
          applied: false,
          message: `Could not find/select recommended card for "${listing.title}"`,
        });
        continue;
      }

      const clicked = await clickNaukriBulkApply(context.page, logs);
      if (!clicked) {
        results.push({
          title: listing.title,
          applied: false,
          message: 'Naukri Apply button not found on recommended page',
        });
        continue;
      }

      await context.page.waitForTimeout(2000).catch(() => undefined);
      await dismissNaukriApplyChatIfNeeded(context.page, logs);

      results.push({
        title: listing.title,
        applied: true,
        message: 'Clicked Apply on Naukri recommended page',
      });
      logs.push(
        createApplyLog(
          'info',
          `Recommended apply clicked for ${listing.company} - ${listing.title}`,
        ),
      );

      // Return to recommended list for the next job.
      await ensureNaukriRecommendedPage(context.page, logs);
    }

    return { results, logs };
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const clicked = await this.clickFirstMatching(
      page,
      [
        'button:has-text("Apply")',
        'button:has-text("Apply now")',
        'button:has-text("Apply on company site")',
        '#apply-button',
        '.apply-button',
        'button[id*="apply" i]',
        '[class*="apply"] button',
        'div[role="button"]:has-text("Apply")',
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

async function safeGoto(
  page: Page,
  url: string,
  logs: ReturnType<typeof createApplyLog>[],
  label: string,
) {
  try {
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/has been closed|Target closed|Browser has been closed/i.test(message)) {
      throw new Error(
        `${label}: browser/page was closed during navigation. Do not close the Playwright window while a session is Running. If Chrome crashed, set APPLY_SESSIONS_USE_CHROMIUM=true and retry.`,
      );
    }
    logs.push(createApplyLog('error', `${label} navigation failed: ${message}`));
    throw error;
  }
}

async function ensureNaukriRecommendedPage(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
) {
  if (!page.url().includes('recommendedjobs')) {
    await safeGoto(
      page,
      'https://www.naukri.com/mnjuser/recommendedjobs',
      logs,
      'Naukri recommended',
    );
    await page.waitForTimeout(2000).catch(() => undefined);
  }

  await page
    .getByText(/Recommended jobs for you/i)
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .catch(() => undefined);

  const appliesTab = page
    .locator('[role="tab"], button, a')
    .filter({ hasText: /^Applies/i })
    .first();
  if ((await appliesTab.count()) > 0 && (await appliesTab.isVisible().catch(() => false))) {
    await appliesTab.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(1000).catch(() => undefined);
  }
}

async function selectNaukriRecommendedCards(page: Page, titles: string[]) {
  return page
    .evaluate((jobTitles) => {
      const normalize = (value: string) =>
        value.toLowerCase().replace(/\s+/g, ' ').trim();
      const wanted = jobTitles.map(normalize).filter(Boolean);
      if (!wanted.length) {
        return 0;
      }

      const cards: HTMLElement[] = [];
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>('div, article, li'),
      )) {
        const text = (el.innerText || '').trim();
        if (text.length < 60 || text.length > 2500) {
          continue;
        }
        if (!/\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(text)) {
          continue;
        }
        if (!/hide/i.test(text) || !/save/i.test(text)) {
          continue;
        }
        const hasNestedCard = Array.from(
          el.querySelectorAll<HTMLElement>('div, article, li'),
        ).some((child) => {
          const childText = (child.innerText || '').trim();
          return (
            childText.length >= 60 &&
            /\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(childText) &&
            /hide/i.test(childText) &&
            /save/i.test(childText)
          );
        });
        if (hasNestedCard) {
          continue;
        }
        cards.push(el);
      }

      let selected = 0;
      for (const card of cards) {
        if (selected >= wanted.length) {
          break;
        }
        const cardText = normalize(card.innerText || '');
        const matched = wanted.some(
          (title) => cardText.includes(title) || title.includes(cardText.slice(0, 40)),
        );
        if (!matched) {
          continue;
        }

        const explicit =
          card.querySelector<HTMLElement>('input[type="checkbox"]') ||
          card.querySelector<HTMLElement>('[role="checkbox"]') ||
          card.querySelector<HTMLElement>('[class*="check" i]');

        let target = explicit;
        if (!target) {
          const candidates = Array.from(card.querySelectorAll<HTMLElement>('*'));
          target =
            candidates.find((el) => {
              const rect = el.getBoundingClientRect();
              return (
                rect.width >= 10 &&
                rect.width <= 28 &&
                rect.height >= 10 &&
                rect.height <= 28 &&
                rect.left < (card.getBoundingClientRect().left + 48)
              );
            }) || null;
        }

        if (!target) {
          continue;
        }

        target.click();
        selected += 1;
      }

      return selected;
    }, titles)
    .catch(() => 0);
}

async function clickNaukriBulkApply(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
) {
  // Prefer the Apply control near "You can select up to 5 jobs".
  const nearHelper = page
    .locator('button, [role="button"], div, span, a')
    .filter({ hasText: /^Apply$/i })
    .first();

  const helper = page.getByText(/You can select up to 5 jobs/i).first();
  if ((await helper.count()) > 0) {
    const inHeader = helper
      .locator(
        'xpath=ancestor::*[self::div or self::section][1]//button | ancestor::*[self::div or self::section][1]//*[@role="button"]',
      )
      .filter({ hasText: /^Apply$/i })
      .first();
    if ((await inHeader.count()) > 0) {
      const visible = await inHeader.isVisible().catch(() => false);
      if (visible) {
        await inHeader.click({ timeout: 5000 }).catch(() => undefined);
        logs.push(createApplyLog('info', 'Clicked Naukri bulk Apply (near helper text)'));
        return true;
      }
    }
  }

  if ((await nearHelper.count()) > 0) {
    const visible = await nearHelper.isVisible().catch(() => false);
    if (visible) {
      await nearHelper.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(createApplyLog('info', 'Clicked Naukri Apply'));
      return true;
    }
  }

  return false;
}

async function dismissNaukriApplyChatIfNeeded(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
) {
  // Chat-apply / confirmation flows sometimes need an extra Apply / Submit / Done.
  const confirmSelectors = [
    'button:has-text("Apply")',
    'button:has-text("Submit")',
    'button:has-text("Send")',
    'button:has-text("Done")',
    'button:has-text("Continue")',
    'button:has-text("Confirm")',
  ];
  for (const selector of confirmSelectors) {
    const locator = page.locator(selector).last();
    if ((await locator.count()) === 0) {
      continue;
    }
    const visible = await locator.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }
    await locator.click({ timeout: 3000 }).catch(() => undefined);
    logs.push(createApplyLog('info', `Clicked Naukri follow-up (${selector})`));
    await page.waitForTimeout(800).catch(() => undefined);
    break;
  }
}

async function scrapeNaukriRecommendedCards(page: Page, limit: number) {
  const raw = await page
    .evaluate(() => {
      const skipLine =
        /^(hide|save|apply|days ago|not disclosed|preferred|preferences|recommended jobs|you can select|search jobs|\d+(\.\d+)?\s+\d+\s*reviews?)$/i;
      const results: Array<{
        title: string;
        company: string;
        href: string;
        externalId?: string;
      }> = [];

      // Modern Naukri often uses custom checkboxes, not input[type=checkbox].
      // Job cards consistently contain experience ("Yrs") plus Hide/Save actions.
      const all = Array.from(document.querySelectorAll<HTMLElement>('div, article, li'));
      const cards: HTMLElement[] = [];
      for (const el of all) {
        const text = (el.innerText || '').trim();
        if (text.length < 60 || text.length > 2500) {
          continue;
        }
        if (!/\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(text)) {
          continue;
        }
        if (!/hide/i.test(text) || !/save/i.test(text)) {
          continue;
        }
        // Prefer the innermost matching card.
        if (el.querySelector('div, article, li') &&
          Array.from(el.querySelectorAll('div, article, li')).some((child) => {
            const childText = (child as HTMLElement).innerText || '';
            return (
              /\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(childText) &&
              /hide/i.test(childText) &&
              /save/i.test(childText) &&
              childText.length >= 60
            );
          })
        ) {
          continue;
        }
        cards.push(el);
      }

      for (const card of cards) {
        const lines = (card.innerText || '')
          .split('\n')
          .map((line) => line.replace(/\s+/g, ' ').trim())
          .filter(Boolean);

        const title =
          lines.find(
            (line) =>
              line.length >= 4 &&
              line.length <= 120 &&
              !skipLine.test(line) &&
              !/\bYrs?\b/i.test(line) &&
              !/reviews?/i.test(line) &&
              !/,/.test(line) && // locations often comma-separated
              !/₹|lacs?|lakhs?|pa\b/i.test(line),
          ) || '';
        if (!title) {
          continue;
        }

        const titleIndex = lines.indexOf(title);
        let company = 'Unknown company';
        for (let i = titleIndex + 1; i < Math.min(titleIndex + 5, lines.length); i += 1) {
          const candidate = lines[i];
          if (!candidate || skipLine.test(candidate) || /\bYrs?\b/i.test(candidate)) {
            continue;
          }
          company = candidate
            .replace(/\d+(\.\d+)?\s+\d+\s*Reviews?/i, '')
            .replace(/\d+(\.\d+)?$/, '')
            .trim();
          if (company) {
            break;
          }
        }

        const link =
          card.querySelector<HTMLAnchorElement>(
            'a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"], a[href*="jid="]',
          ) ||
          Array.from(card.querySelectorAll<HTMLAnchorElement>('a[href]')).find((anchor) => {
            const label = (anchor.innerText || '').trim();
            return label === title || label.startsWith(title.slice(0, 12));
          });

        const href = link?.getAttribute('href') || '';
        const externalId =
          card.getAttribute('data-job-id') ||
          card.getAttribute('data-id') ||
          undefined;

        results.push({ title, company: company || 'Unknown company', href, externalId });
      }

      return results;
    })
    .catch(
      () =>
        [] as Array<{
          title: string;
          company: string;
          href: string;
          externalId?: string;
        }>,
    );

  const listings: ApplyListingCandidate[] = [];
  for (const item of raw) {
    if (listings.length >= limit) {
      break;
    }
    let url = item.href?.trim() || '';
    if (url && !url.startsWith('http')) {
      url = `https://www.naukri.com${url.startsWith('/') ? '' : '/'}${url}`;
    }
    if (!url && item.externalId) {
      const digits = item.externalId.replace(/\D+/g, '');
      if (digits) {
        url = `https://www.naukri.com/job-listings-${digits}`;
      }
    }
    if (!url) {
      url = `https://www.naukri.com/mnjuser/recommendedjobs#${encodeURIComponent(item.title)}`;
    }
    if (
      listings.some(
        (listing) =>
          listing.title === item.title && listing.company === item.company,
      )
    ) {
      continue;
    }
    listings.push({
      title: item.title,
      company: item.company,
      url,
      externalId: item.externalId,
      easyApply: true,
      description: `${item.title} at ${item.company}`,
    });
  }
  return listings;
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
