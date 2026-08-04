import { Page } from 'playwright';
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
}

export class LinkedInApplyAdapter extends BrowserJobApplyAdapter {
  readonly source = 'linkedin' as const;

  async collectListings(context: CollectListingsContext) {
    const logs = [createApplyLog('info', 'Opening LinkedIn jobs search')];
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

    const cardSelectors = [
      '.jobs-search-results__list-item',
      '.job-card-container',
      '.base-card',
      'li.scaffold-layout__list-item',
    ];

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
            .locator('.job-card-list__title, a.job-card-container__link, .base-search-card__title')
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const company = (
          await card
            .locator('.job-card-container__primary-description, .base-search-card__subtitle, .artdeco-entity-lockup__subtitle')
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const href =
          (await card
            .locator('a.job-card-container__link, a.base-card__full-link, a')
            .first()
            .getAttribute('href')
            .catch(() => null)) ?? null;
        if (!title || !href) {
          continue;
        }
        listings.push({
          title,
          company: company || 'Unknown company',
          url: href.startsWith('http') ? href : `https://www.linkedin.com${href}`,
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
        `Collected ${listings.length} LinkedIn listings (Easy Apply preferred via f_AL)`,
      ),
    );
    return { listings, logs };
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
    const searchUrl =
      context.naukriMode === 'recommended'
        ? 'https://www.naukri.com/mnjuser/recommendedjobs'
        : buildNaukriSearchUrl(context.query ?? 'software', context.location);

    logs.push(createApplyLog('info', `Opening Naukri page: ${searchUrl}`));
    await context.page.goto(searchUrl, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await context.page
      .waitForLoadState('networkidle', { timeout: getNetworkIdleTimeoutMs() })
      .catch(() => undefined);

    const listings: ApplyListingCandidate[] = [];
    const cards = context.page.locator(
      '.srp-jobtuple-wrapper, .jobTuple, article.jobTuple, .cust-job-tuple',
    );
    const count = await cards.count();
    for (let index = 0; index < count && listings.length < context.limit; index += 1) {
      const card = cards.nth(index);
      const title = (
        await card.locator('.title, a.title, .jobTitle a').first().innerText().catch(() => '')
      ).trim();
      const company = (
        await card.locator('.comp-name, .companyInfo a, .subTitle').first().innerText().catch(() => '')
      ).trim();
      const href =
        (await card
          .locator('a.title, a[href*="job-listings"], a[href*="job"]')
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

    logs.push(createApplyLog('info', `Collected ${listings.length} Naukri listings`));
    return { listings, logs };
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
      'input[type="checkbox"][id*="job" i], .jobTuple input[type="checkbox"], .srp-jobtuple-wrapper input[type="checkbox"]',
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
