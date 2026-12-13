import { canonicalizeJobUrl, formatSlugAsName } from './email-alert-parsers';
import {
  DiscoveredJobLead,
  JobDiscoveryCriteria,
  JobDiscoveryResult,
} from './job-source-adapter';

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

type GreenhouseJob = {
  id: number | string;
  title?: string;
  absolute_url?: string;
  location?: { name?: string };
  content?: string;
  updated_at?: string;
  departments?: Array<{ name?: string }>;
};

type GreenhouseResponse = {
  jobs?: GreenhouseJob[];
};

type LeverPosting = {
  id: string;
  text?: string;
  hostedUrl?: string;
  applyUrl?: string;
  workplaceType?: string;
  descriptionPlain?: string;
  additionalPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
  categories?: {
    location?: string;
    team?: string;
    department?: string;
    commitment?: string;
  };
  createdAt?: number;
};

export class GreenhouseBoardAdapter {
  readonly source = 'greenhouse' as const;

  constructor(private readonly fetchFn: FetchLike = globalThis.fetch) {}

  async fetchBoard(
    boardToken: string,
    criteria: JobDiscoveryCriteria,
  ): Promise<JobDiscoveryResult> {
    const token = boardToken.trim();
    if (!token) {
      return {
        source: this.source,
        board: token,
        leads: [],
        errors: ['Empty Greenhouse board token'],
      };
    }

    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;

    try {
      const response = await this.fetchFn(url, {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        return {
          source: this.source,
          board: token,
          leads: [],
          errors: [
            `Greenhouse board "${token}" returned HTTP ${response.status}`,
          ],
        };
      }

      const payload = (await response.json()) as GreenhouseResponse;
      const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
      const companyName = formatSlugAsName(token);

      const leads: DiscoveredJobLead[] = [];

      for (const job of jobs) {
        if (leads.length >= criteria.limit) {
          break;
        }

        const title = (job.title ?? '').trim();
        const jobUrl = canonicalizeJobUrl(job.absolute_url ?? '');
        if (!title || !jobUrl) {
          continue;
        }

        const location = job.location?.name?.trim() || undefined;
        const description = stripHtmlTags(job.content ?? '').slice(0, 6000);
        const remote = isRemoteText(`${title} ${location ?? ''}`);

        if (
          !matchesCriteria(
            { title, company: companyName, location, description, remote },
            criteria,
          )
        ) {
          continue;
        }

        leads.push({
          source: this.source,
          externalId: String(job.id),
          title,
          company: companyName,
          location,
          description: description || undefined,
          remote,
          url: jobUrl,
          metadata: {
            boardToken: token,
            department: job.departments?.[0]?.name ?? null,
            updatedAt: job.updated_at ?? null,
          },
        });
      }

      return {
        source: this.source,
        board: token,
        leads,
        errors: [],
      };
    } catch (error) {
      return {
        source: this.source,
        board: token,
        leads: [],
        errors: [
          `Greenhouse board "${token}" failed: ${readErrorMessage(error)}`,
        ],
      };
    }
  }
}

export class LeverBoardAdapter {
  readonly source = 'lever' as const;

  constructor(private readonly fetchFn: FetchLike = globalThis.fetch) {}

  async fetchBoard(
    companySlug: string,
    criteria: JobDiscoveryCriteria,
  ): Promise<JobDiscoveryResult> {
    const slug = companySlug.trim();
    if (!slug) {
      return {
        source: this.source,
        board: slug,
        leads: [],
        errors: ['Empty Lever company slug'],
      };
    }

    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;

    try {
      const response = await this.fetchFn(url, {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        return {
          source: this.source,
          board: slug,
          leads: [],
          errors: [`Lever board "${slug}" returned HTTP ${response.status}`],
        };
      }

      const postings = (await response.json()) as LeverPosting[];
      if (!Array.isArray(postings)) {
        return {
          source: this.source,
          board: slug,
          leads: [],
          errors: [`Lever board "${slug}" returned unexpected payload`],
        };
      }

      const companyName = formatSlugAsName(slug);
      const leads: DiscoveredJobLead[] = [];

      for (const posting of postings) {
        if (leads.length >= criteria.limit) {
          break;
        }

        const title = (posting.text ?? '').trim();
        const jobUrl = canonicalizeJobUrl(
          posting.hostedUrl ?? posting.applyUrl ?? '',
        );
        if (!title || !jobUrl) {
          continue;
        }

        const location = posting.categories?.location?.trim() || undefined;
        const listText = (posting.lists ?? [])
          .map((item) =>
            `${item.text ?? ''}\n${stripHtmlTags(item.content ?? '')}`.trim(),
          )
          .filter(Boolean)
          .join('\n\n');
        const description = [
          posting.descriptionPlain?.trim(),
          listText,
          posting.additionalPlain?.trim(),
        ]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 6000);

        const remote =
          posting.workplaceType?.toLowerCase() === 'remote' ||
          isRemoteText(`${title} ${location ?? ''}`);

        if (
          !matchesCriteria(
            { title, company: companyName, location, description, remote },
            criteria,
          )
        ) {
          continue;
        }

        leads.push({
          source: this.source,
          externalId: posting.id,
          title,
          company: companyName,
          location,
          description: description || undefined,
          remote,
          url: jobUrl,
          metadata: {
            companySlug: slug,
            team: posting.categories?.team ?? null,
            commitment: posting.categories?.commitment ?? null,
            workplaceType: posting.workplaceType ?? null,
          },
        });
      }

      return {
        source: this.source,
        board: slug,
        leads,
        errors: [],
      };
    } catch (error) {
      return {
        source: this.source,
        board: slug,
        leads: [],
        errors: [`Lever board "${slug}" failed: ${readErrorMessage(error)}`],
      };
    }
  }
}

function matchesCriteria(
  job: {
    title: string;
    company: string;
    location?: string;
    description?: string;
    remote: boolean;
  },
  criteria: JobDiscoveryCriteria,
): boolean {
  if (criteria.query?.trim()) {
    const terms = criteria.query
      .toLowerCase()
      .split(/\s+/)
      .filter((term) => term.length > 1);
    const haystack =
      `${job.title} ${job.company} ${job.description ?? ''}`.toLowerCase();
    const matchesAll = terms.every((term) => haystack.includes(term));
    if (!matchesAll) {
      return false;
    }
  }

  if (criteria.location?.trim()) {
    const locNeedle = criteria.location.toLowerCase().trim();
    const locHaystack =
      `${job.location ?? ''} ${job.remote ? 'remote' : ''}`.toLowerCase();
    if (!locHaystack.includes(locNeedle)) {
      return false;
    }
  }

  return true;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isRemoteText(text: string): boolean {
  return /\bremote\b/i.test(text);
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown ATS adapter error';
}
