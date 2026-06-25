import { Page } from 'playwright';
import { CreateJobLeadDto } from './job-lead.dto';
import { JobLeadSource } from './job-lead.entity';

export type JobDiscoveryCriteria = {
  query: string;
  location?: string;
  limit: number;
};

export type DiscoveredJobLead = Omit<CreateJobLeadDto, 'metadata'> & {
  metadata?: Record<string, string | number | boolean | null>;
};

export type JobDiscoveryResult = {
  source: JobLeadSource;
  leads: DiscoveredJobLead[];
  errors: string[];
};

export interface JobSourceAdapter {
  readonly source: JobLeadSource;
  search(page: Page, criteria: JobDiscoveryCriteria): Promise<JobDiscoveryResult>;
}
