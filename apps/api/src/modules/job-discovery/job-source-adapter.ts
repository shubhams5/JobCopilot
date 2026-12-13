import { CreateJobLeadDto } from './job-lead.dto';
import { JobLeadSource } from './job-lead.entity';

export type JobDiscoveryCriteria = {
  query?: string;
  location?: string;
  limit: number;
};

export type DiscoveredJobLead = Omit<CreateJobLeadDto, 'metadata'> & {
  metadata?: Record<string, string | number | boolean | null>;
};

export type JobDiscoveryResult = {
  source: JobLeadSource;
  board?: string;
  leads: DiscoveredJobLead[];
  errors: string[];
};
