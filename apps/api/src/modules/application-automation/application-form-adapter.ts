import { Page } from 'playwright';
import { JobLeadEntity, JobLeadSource } from '../job-discovery/job-lead.entity';
import { CandidateProfileDto } from './application-automation.dto';
import { AutomationFieldResult, AutomationLogEntry } from './automation-run.entity';

export type ApplicationFormFillContext = {
  page: Page;
  jobLead: JobLeadEntity;
  profile: CandidateProfileDto;
};

export type ApplicationFormFillResult = {
  fields: AutomationFieldResult[];
  logs: AutomationLogEntry[];
};

export interface ApplicationFormAdapter {
  readonly source: JobLeadSource;
  fill(context: ApplicationFormFillContext): Promise<ApplicationFormFillResult>;
}

export function createAutomationLog(
  level: AutomationLogEntry['level'],
  message: string,
): AutomationLogEntry {
  return {
    level,
    message,
    timestamp: new Date().toISOString(),
  };
}
