import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Min,
} from 'class-validator';
import {
  JobLeadMetadata,
  JobLeadSource,
  JobLeadStatus,
} from './job-lead.entity';

export const JOB_LEAD_SOURCES: JobLeadSource[] = [
  'linkedin',
  'indeed',
  'naukri',
  'greenhouse',
  'lever',
  'manual',
];

export const JOB_LEAD_STATUSES: JobLeadStatus[] = [
  'Discovered',
  'Qualified',
  'Rejected',
  'Applied',
  'Ignored',
];

export class CreateJobLeadDto {
  @IsIn(JOB_LEAD_SOURCES)
  source: JobLeadSource;

  @IsOptional()
  @IsString()
  externalId?: string;

  @IsString()
  title: string;

  @IsString()
  company: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsUrl()
  url: string;

  @IsOptional()
  @IsBoolean()
  remote?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  salaryMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  salaryMax?: number;

  @IsOptional()
  @IsObject()
  metadata?: JobLeadMetadata;
}

export class JobLeadFilterDto {
  @IsOptional()
  @IsIn(JOB_LEAD_SOURCES)
  source?: JobLeadSource;

  @IsOptional()
  @IsIn(JOB_LEAD_STATUSES)
  status?: JobLeadStatus;

  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsIn(['recent', 'score'])
  sort?: 'recent' | 'score';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

export class UpdateJobLeadStatusDto {
  @IsIn(JOB_LEAD_STATUSES)
  status: JobLeadStatus;
}

export class DeleteJobLeadsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids: string[];
}

export class FitScoreCriteriaDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetRoles?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedKeywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  locations?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minimumSalary?: number;
}

export class RankJobLeadsDto extends FitScoreCriteriaDto {
  @IsOptional()
  @IsBoolean()
  useLlm?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  topN?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

export class DiscoverJobLeadsDto {
  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsArray()
  @IsIn(['linkedin', 'indeed', 'naukri', 'greenhouse', 'lever'], {
    each: true,
  })
  sources?: Array<Exclude<JobLeadSource, 'manual'>>;

  @IsOptional()
  @IsBoolean()
  includeEmailAlerts?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  greenhouseBoards?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  leverCompanies?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

export class FetchJobLeadsDto extends DiscoverJobLeadsDto {}
