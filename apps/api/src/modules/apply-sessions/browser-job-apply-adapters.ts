import { Locator, Page } from 'playwright';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { AutomationFieldResult } from '../application-automation/automation-run.entity';
import {
  ApplyFormOutcome,
  ApplyListingCandidate,
  ApplyToListingContext,
  CollectListingsContext,
  JobApplyAdapter,
  createApplyLog,
} from './job-apply-adapter';
import {
  hasUnansweredQuestions,
  resolveScreeningQuestions,
} from './screening.util';

type FieldDefinition = {
  field: keyof CandidateProfileDto;
  selectors: string[];
};

const COMMON_FIELDS: FieldDefinition[] = [
  {
    field: 'fullName',
    selectors: [
      'input[name*="name" i]',
      'input[id*="name" i]',
      'input[aria-label*="name" i]',
      'input[placeholder*="name" i]',
    ],
  },
  {
    field: 'email',
    selectors: [
      'input[type="email"]',
      'input[name*="email" i]',
      'input[id*="email" i]',
      'input[aria-label*="email" i]',
    ],
  },
  {
    field: 'phone',
    selectors: [
      'input[type="tel"]',
      'input[name*="phone" i]',
      'input[id*="phone" i]',
      'input[aria-label*="phone" i]',
      'input[placeholder*="phone" i]',
    ],
  },
  {
    field: 'location',
    selectors: [
      'input[name*="location" i]',
      'input[id*="location" i]',
      'input[aria-label*="location" i]',
      'input[placeholder*="location" i]',
    ],
  },
  {
    field: 'linkedInUrl',
    selectors: [
      'input[name*="linkedin" i]',
      'input[id*="linkedin" i]',
      'input[aria-label*="linkedin" i]',
    ],
  },
  {
    field: 'githubUrl',
    selectors: [
      'input[name*="github" i]',
      'input[id*="github" i]',
      'input[aria-label*="github" i]',
    ],
  },
  {
    field: 'portfolioUrl',
    selectors: [
      'input[name*="portfolio" i]',
      'input[id*="portfolio" i]',
      'input[name*="website" i]',
      'input[id*="website" i]',
    ],
  },
  {
    field: 'coverLetter',
    selectors: [
      'textarea[name*="cover" i]',
      'textarea[id*="cover" i]',
      'textarea[aria-label*="cover" i]',
      'textarea[placeholder*="cover" i]',
      'textarea[name*="message" i]',
    ],
  },
];

abstract class BrowserJobApplyAdapter implements JobApplyAdapter {
  abstract readonly source: 'linkedin' | 'naukri';

  abstract collectListings(context: CollectListingsContext): Promise<{
    listings: ApplyListingCandidate[];
    logs: ReturnType<typeof createApplyLog>[];
  }>;

  async applyToListing(context: ApplyToListingContext): Promise<ApplyFormOutcome> {
    const logs = [
      createApplyLog(
        'info',
        `Opening apply flow for ${context.listing.company} - ${context.listing.title}`,
      ),
    ];

    await context.page.goto(context.listing.url, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });

    await this.openApplyModal(context.page, logs);

    const fields: AutomationFieldResult[] = [];
    for (const definition of COMMON_FIELDS) {
      fields.push(await this.fillProfileField(context.page, context.profile, definition));
    }
    fields.push(await this.attachResume(context.page, context.profile));

    const prompts = await this.detectScreeningPrompts(context.page);
    const questions = resolveScreeningQuestions(prompts, context.answerBank);
    await this.fillAnsweredQuestions(context.page, questions);

    const unansweredRequired = hasUnansweredQuestions(questions);
    if (unansweredRequired) {
      logs.push(
        createApplyLog(
          'warning',
          'Screening questions need answers. Pausing before submit.',
        ),
      );
      const screenshotPath = await this.captureScreenshot(
        context.page,
        context.screenshotDir,
        context.sessionItemId,
      );
      return {
        fields,
        questions,
        unansweredRequired: true,
        submitted: false,
        logs,
        screenshotPath,
      };
    }

    const submitted = await this.submitApplication(context.page, logs);
    const screenshotPath = await this.captureScreenshot(
      context.page,
      context.screenshotDir,
      context.sessionItemId,
    );

    return {
      fields,
      questions,
      unansweredRequired: false,
      submitted,
      logs,
      screenshotPath,
    };
  }

  protected abstract openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ): Promise<void>;

  protected abstract submitApplication(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ): Promise<boolean>;

  protected async fillProfileField(
    page: Page,
    profile: CandidateProfileDto,
    definition: FieldDefinition,
  ): Promise<AutomationFieldResult> {
    const value = profile[definition.field];
    if (!value || typeof value !== 'string') {
      return {
        field: definition.field,
        selector: definition.selectors[0],
        status: 'skipped',
        reason: 'No value provided',
      };
    }

    for (const selector of definition.selectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }

      try {
        await locator.fill(value, { timeout: getFillTimeoutMs() });
        return {
          field: definition.field,
          selector,
          status: 'filled',
        };
      } catch {
        continue;
      }
    }

    return {
      field: definition.field,
      selector: definition.selectors[0],
      status: 'missing',
      reason: 'No matching visible input',
    };
  }

  protected async attachResume(
    page: Page,
    profile: CandidateProfileDto,
  ): Promise<AutomationFieldResult> {
    const selector = 'input[type="file"]';
    if (!profile.resumePath) {
      return {
        field: 'resumePath',
        selector,
        status: 'skipped',
        reason: 'No resume path provided',
      };
    }

    const locator = page.locator(selector).first();
    if ((await locator.count()) === 0) {
      return {
        field: 'resumePath',
        selector,
        status: 'missing',
        reason: 'No file input found',
      };
    }

    try {
      await locator.setInputFiles(profile.resumePath);
      return {
        field: 'resumePath',
        selector,
        status: 'filled',
      };
    } catch (error) {
      return {
        field: 'resumePath',
        selector,
        status: 'missing',
        reason: readErrorMessage(error),
      };
    }
  }

  protected async detectScreeningPrompts(page: Page): Promise<string[]> {
    const prompts = new Set<string>();
    const labelLocators = page.locator(
      'label, [data-test-form-element-label], legend, .fb-form-element-label, .jobs-easy-apply-form-element label',
    );
    const count = Math.min(await labelLocators.count(), 40);

    for (let index = 0; index < count; index += 1) {
      const text = (await labelLocators.nth(index).innerText().catch(() => '')).trim();
      if (!text || text.length < 3 || text.length > 200) {
        continue;
      }

      const lower = text.toLowerCase();
      if (
        lower.includes('email') ||
        lower.includes('phone') ||
        lower.includes('resume') ||
        lower.includes('full name') ||
        lower.includes('first name') ||
        lower.includes('last name')
      ) {
        continue;
      }

      prompts.add(text);
    }

    return [...prompts];
  }

  protected async fillAnsweredQuestions(
    page: Page,
    questions: ReturnType<typeof resolveScreeningQuestions>,
  ) {
    for (const question of questions) {
      if (!question.answer) {
        continue;
      }

      const label = page
        .locator('label, legend, [data-test-form-element-label]')
        .filter({ hasText: question.prompt })
        .first();

      if ((await label.count()) === 0) {
        continue;
      }

      const container = label.locator(
        'xpath=ancestor::*[self::div or self::fieldset or self::li][1]',
      );
      const input = container.locator('input, textarea, select').first();
      if ((await input.count()) === 0) {
        continue;
      }

      const tagName = await input.evaluate((element) =>
        element.tagName.toLowerCase(),
      );
      if (tagName === 'select') {
        await input.selectOption({ label: question.answer }).catch(async () => {
          await input.selectOption({ value: question.answer }).catch(() => undefined);
        });
      } else {
        await input.fill(question.answer).catch(() => undefined);
      }
    }
  }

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

      try {
        await locator.click({ timeout: getFillTimeoutMs() });
        logs.push(createApplyLog('info', `Clicked ${label} via ${selector}`));
        return true;
      } catch {
        continue;
      }
    }

    return false;
  }

  protected async captureScreenshot(
    page: Page,
    screenshotDir: string,
    sessionItemId: string,
  ) {
    const path = `${screenshotDir}/apply-session-${sessionItemId}.png`;
    await page.screenshot({ path, fullPage: true }).catch(() => undefined);
    return path;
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

      for (let index = 0; index < count && listings.length < context.limit; index += 1) {
        const card = cards.nth(index);
        const listing = await this.extractLinkedInCard(card);
        if (!listing) {
          continue;
        }
        listings.push(listing);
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

  protected async submitApplication(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    for (let step = 0; step < 6; step += 1) {
      const submitted = await this.clickFirstMatching(
        page,
        [
          'button[aria-label*="Submit application" i]',
          'button:has-text("Submit application")',
          'button:has-text("Submit")',
        ],
        logs,
        'Submit',
      );
      if (submitted) {
        return true;
      }

      const advanced = await this.clickFirstMatching(
        page,
        [
          'button[aria-label*="Continue" i]',
          'button[aria-label*="Next" i]',
          'button:has-text("Next")',
          'button:has-text("Review")',
          'button:has-text("Continue")',
        ],
        logs,
        'Next/Review',
      );

      if (!advanced) {
        break;
      }

      await page.waitForTimeout(800);
    }

    logs.push(
      createApplyLog(
        'warning',
        'Could not complete LinkedIn Easy Apply submit buttons',
      ),
    );
    return false;
  }

  private async extractLinkedInCard(
    card: Locator,
  ): Promise<ApplyListingCandidate | null> {
    const title =
      (
        await card
          .locator(
            '.job-card-list__title, .base-search-card__title, a.job-card-container__link, h3',
          )
          .first()
          .innerText()
          .catch(() => '')
      ).trim() || 'Untitled role';
    const company =
      (
        await card
          .locator(
            '.job-card-container__primary-description, .base-search-card__subtitle, .artdeco-entity-lockup__subtitle',
          )
          .first()
          .innerText()
          .catch(() => '')
      ).trim() || 'Unknown company';
    const href =
      (await card
        .locator('a[href*="/jobs/view/"], a.job-card-container__link, a.base-card__full-link')
        .first()
        .getAttribute('href')
        .catch(() => null)) ?? null;

    if (!href) {
      return null;
    }

    const url = href.startsWith('http')
      ? href.split('?')[0]
      : new URL(href, 'https://www.linkedin.com').toString().split('?')[0];

    const badgeText = (
      await card.locator('text=/easy apply/i').first().innerText().catch(() => '')
    ).toLowerCase();
    const easyApply = badgeText.includes('easy apply') || true;

    return {
      title,
      company,
      url,
      easyApply,
      description: `${title} at ${company}`,
    };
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

    const listings = await this.collectSequentialListings(
      context.page,
      context.limit,
    );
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

  protected async submitApplication(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const submitted = await this.clickFirstMatching(
      page,
      [
        'button:has-text("Submit")',
        'button:has-text("Apply")',
        'button:has-text("Send Application")',
        'button[type="submit"]',
      ],
      logs,
      'Submit/Apply',
    );

    if (!submitted) {
      logs.push(createApplyLog('warning', 'Could not confirm Naukri submit'));
    }

    return submitted;
  }

  private async collectSequentialListings(page: Page, limit: number) {
    const listings: ApplyListingCandidate[] = [];
    const cards = page.locator(
      '.srp-jobtuple-wrapper, .jobTuple, article.jobTuple, .cust-job-tuple',
    );
    const count = await cards.count();

    for (let index = 0; index < count && listings.length < limit; index += 1) {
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

    return listings;
  }
}

export function getJobApplyAdapter(source: 'linkedin' | 'naukri'): JobApplyAdapter {
  if (source === 'linkedin') {
    return new LinkedInApplyAdapter();
  }

  return new NaukriApplyAdapter();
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

function getFillTimeoutMs() {
  return Number(process.env.APPLY_SESSIONS_FILL_TIMEOUT_MS ?? 5000);
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown error';
}
