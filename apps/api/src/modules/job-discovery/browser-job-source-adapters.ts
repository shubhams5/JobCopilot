import { Page } from 'playwright';
import {
  DiscoveredJobLead,
  JobDiscoveryCriteria,
  JobDiscoveryResult,
  JobSourceAdapter,
} from './job-source-adapter';
import { JobLeadSource } from './job-lead.entity';

type ExtractedLead = {
  title: string;
  company: string;
  location?: string;
  url: string;
  externalId?: string;
  description?: string;
};

type AdapterConfig = {
  source: Exclude<JobLeadSource, 'manual'>;
  baseUrl: string;
  buildSearchUrl: (criteria: JobDiscoveryCriteria) => string;
  selectors: string[];
};

const LINKEDIN_CONFIG: AdapterConfig = {
  source: 'linkedin',
  baseUrl: 'https://www.linkedin.com',
  buildSearchUrl: (criteria) => {
    const params = new URLSearchParams({
      keywords: criteria.query,
    });

    if (criteria.location) {
      params.set('location', criteria.location);
    }

    return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
  },
  selectors: [
    '.jobs-search-results__list-item',
    '.job-card-container',
    '.base-card',
  ],
};

const INDEED_CONFIG: AdapterConfig = {
  source: 'indeed',
  baseUrl: 'https://www.indeed.com',
  buildSearchUrl: (criteria) => {
    const params = new URLSearchParams({
      q: criteria.query,
    });

    if (criteria.location) {
      params.set('l', criteria.location);
    }

    return `https://www.indeed.com/jobs?${params.toString()}`;
  },
  selectors: ['.job_seen_beacon', '.result', '[data-jk]'],
};

const NAUKRI_CONFIG: AdapterConfig = {
  source: 'naukri',
  baseUrl: 'https://www.naukri.com',
  buildSearchUrl: (criteria) => {
    const query = toSlug(criteria.query);
    const location = criteria.location ? `-${toSlug(criteria.location)}` : '';
    return `https://www.naukri.com/${query}-jobs${location}`;
  },
  selectors: ['.srp-jobtuple-wrapper', '.jobTuple', 'article'],
};

class BrowserJobSourceAdapter implements JobSourceAdapter {
  readonly source: Exclude<JobLeadSource, 'manual'>;

  constructor(private readonly config: AdapterConfig) {
    this.source = config.source;
  }

  async search(
    page: Page,
    criteria: JobDiscoveryCriteria,
  ): Promise<JobDiscoveryResult> {
    const errors: string[] = [];
    const searchUrl = this.config.buildSearchUrl(criteria);

    try {
      await page.goto(searchUrl, {
        waitUntil: 'domcontentloaded',
        timeout: getNavigationTimeoutMs(),
      });
      await page.waitForLoadState('networkidle', {
        timeout: getNetworkIdleTimeoutMs(),
      });
    } catch (error) {
      errors.push(
        `${this.source} search page did not fully settle: ${readErrorMessage(
          error,
        )}`,
      );
    }

    const leads = await this.extractLeads(page, criteria, searchUrl, errors);

    return {
      source: this.source,
      leads,
      errors,
    };
  }

  private async extractLeads(
    page: Page,
    criteria: JobDiscoveryCriteria,
    searchUrl: string,
    errors: string[],
  ) {
    try {
      const extractedLeads = await page.evaluate(
        ({ selectors, limit }) => {
          const cards = selectors.flatMap((selector) =>
            Array.from(document.querySelectorAll(selector)),
          );
          const uniqueCards = Array.from(new Set(cards)).slice(0, limit * 2);

          return uniqueCards
            .map((card) => {
              const anchor = card.querySelector<HTMLAnchorElement>(
                'a[href*="/jobs/"], a[href*="viewjob"], a[href*="job-listings"], a[href]',
              );
              const titleElement =
                card.querySelector<HTMLElement>(
                  '[class*="title"], h2, h3, a[aria-label]',
                ) ?? anchor;
              const companyElement = card.querySelector<HTMLElement>(
                '[class*="company"], [data-testid*="company"], .companyName',
              );
              const locationElement = card.querySelector<HTMLElement>(
                '[class*="location"], [data-testid*="location"], .companyLocation',
              );
              const summaryElement = card.querySelector<HTMLElement>(
                '[class*="summary"], [class*="description"], [class*="snippet"]',
              );

              return {
                title:
                  titleElement?.textContent?.trim() ||
                  anchor?.getAttribute('aria-label')?.trim() ||
                  '',
                company: companyElement?.textContent?.trim() || '',
                location: locationElement?.textContent?.trim() || undefined,
                description: summaryElement?.textContent?.trim() || undefined,
                url: anchor?.href || '',
                externalId:
                  card.getAttribute('data-job-id') ||
                  card.getAttribute('data-jk') ||
                  card.getAttribute('data-entity-urn') ||
                  undefined,
              };
            })
            .filter((lead) => lead.title && lead.url)
            .slice(0, limit);
        },
        {
          selectors: this.config.selectors,
          limit: criteria.limit,
        },
      );

      return extractedLeads
        .map((lead) => this.toDiscoveredLead(lead, searchUrl))
        .filter((lead) => lead.company || lead.title)
        .slice(0, criteria.limit);
    } catch (error) {
      errors.push(`${this.source} extraction failed: ${readErrorMessage(error)}`);
      return [];
    }
  }

  private toDiscoveredLead(
    lead: ExtractedLead,
    searchUrl: string,
  ): DiscoveredJobLead {
    return {
      source: this.source,
      externalId: lead.externalId,
      title: normalizeWhitespace(lead.title),
      company: normalizeWhitespace(lead.company) || 'Unknown company',
      location: lead.location ? normalizeWhitespace(lead.location) : undefined,
      description: lead.description
        ? normalizeWhitespace(lead.description)
        : undefined,
      url: normalizeUrl(lead.url, this.config.baseUrl),
      remote: lead.location ? /remote/i.test(lead.location) : undefined,
      metadata: {
        searchUrl,
      },
    };
  }
}

export class LinkedInJobSourceAdapter extends BrowserJobSourceAdapter {
  constructor() {
    super(LINKEDIN_CONFIG);
  }
}

export class IndeedJobSourceAdapter extends BrowserJobSourceAdapter {
  constructor() {
    super(INDEED_CONFIG);
  }
}

export class NaukriJobSourceAdapter extends BrowserJobSourceAdapter {
  constructor() {
    super(NAUKRI_CONFIG);
  }
}

function getNavigationTimeoutMs() {
  return Number(process.env.JOB_DISCOVERY_NAVIGATION_TIMEOUT_MS ?? 30000);
}

function getNetworkIdleTimeoutMs() {
  return Number(process.env.JOB_DISCOVERY_NETWORK_IDLE_TIMEOUT_MS ?? 8000);
}

function normalizeUrl(url: string, baseUrl: string) {
  try {
    return new URL(url, baseUrl).toString();
  } catch {
    return url;
  }
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function toSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown error';
}
