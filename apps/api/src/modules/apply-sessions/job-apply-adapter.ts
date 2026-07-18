import { Page } from 'playwright';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { AutomationFieldResult } from '../application-automation/automation-run.entity';
import {
  ApplySessionLogEntry,
  ApplySessionSource,
  NaukriApplyMode,
} from './apply-session.entity';
import { ApplySessionQuestionResult } from './apply-session-item.entity';

export type ApplyListingCandidate = {
  title: string;
  company: string;
  url: string;
  externalId?: string;
  description?: string;
  location?: string;
  easyApply: boolean;
};

export type ApplyFormOutcome = {
  fields: AutomationFieldResult[];
  questions: ApplySessionQuestionResult[];
  unansweredRequired: boolean;
  submitted: boolean;
  logs: ApplySessionLogEntry[];
  screenshotPath?: string;
};

export type CollectListingsContext = {
  page: Page;
  query?: string;
  location?: string;
  limit: number;
  naukriMode?: NaukriApplyMode;
};

export type ApplyToListingContext = {
  page: Page;
  listing: ApplyListingCandidate;
  profile: CandidateProfileDto;
  answerBank: Record<string, string>;
  screenshotDir: string;
  sessionItemId: string;
};

export type BulkApplyContext = {
  page: Page;
  listings: ApplyListingCandidate[];
};

export interface JobApplyAdapter {
  readonly source: ApplySessionSource;
  collectListings(context: CollectListingsContext): Promise<{
    listings: ApplyListingCandidate[];
    logs: ApplySessionLogEntry[];
  }>;
  applyToListing(context: ApplyToListingContext): Promise<ApplyFormOutcome>;
  tryBulkApply?(context: BulkApplyContext): Promise<{
    applied: boolean;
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
