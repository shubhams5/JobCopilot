import { Page } from 'playwright';
import {
  ApplySessionLogEntry,
  ApplySessionSource,
  NaukriApplyMode,
} from './apply-session.entity';

export type ApplyListingCandidate = {
  title: string;
  company: string;
  url: string;
  externalId?: string;
  description?: string;
  location?: string;
  easyApply: boolean;
  /** Naukri recommended cluster: apply | profile | preference | similar_jobs */
  clusterId?: string;
  /** UI tab label, e.g. Applies / Profile */
  clusterName?: string;
};

export type CollectListingsContext = {
  page: Page;
  query?: string;
  location?: string;
  /** Years of experience for Naukri search `experience=` filter. */
  experienceYears?: number;
  /** Max jobs to eventually apply in this session. */
  limit: number;
  /**
   * How many candidates to scrape before apply filtering.
   * Must be >> limit so already-applied / low-fit skips still leave enough to apply.
   */
  discoverLimit?: number;
  naukriMode?: NaukriApplyMode;
  jobUrl?: string;
  /** Skip homepage/feed warm-up (use after the first collect in a multi-query run). */
  skipSessionWarmup?: boolean;
  /** Persist/stream a log line immediately (do not wait until collect finishes). */
  onLog?: (entry: ApplySessionLogEntry) => void | Promise<void>;
};

export type OpenApplyUiContext = {
  page: Page;
  listing: ApplyListingCandidate;
};

export interface JobApplyAdapter {
  readonly source: ApplySessionSource;
  collectListings(context: CollectListingsContext): Promise<{
    listings: ApplyListingCandidate[];
    logs: ApplySessionLogEntry[];
  }>;
  openApplyUi(context: OpenApplyUiContext): Promise<{
    logs: ApplySessionLogEntry[];
  }>;
  tryBulkApply?(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }): Promise<{
    applied: boolean;
    logs: ApplySessionLogEntry[];
    matchedListings?: Array<{ title: string; company: string }>;
  }>;
  /** Naukri recommended dashboard: select card(s) + top Apply (no form Submit). */
  applyOnRecommendedPage?(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }): Promise<{
    results: Array<{ title: string; applied: boolean; message: string }>;
    logs: ApplySessionLogEntry[];
  }>;
}

export function createApplyLog(
  level: ApplySessionLogEntry['level'],
  message: string,
): ApplySessionLogEntry {
  return {
    level,
    message,
    timestamp: new Date().toISOString(),
  };
}
