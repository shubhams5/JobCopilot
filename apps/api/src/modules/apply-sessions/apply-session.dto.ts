import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsUUID,
  IsUrl,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CreateApplicationFollowupDto } from '../applications/application.dto';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import {
  ApplyRelevanceMode,
  ApplySessionSource,
  NaukriApplyMode,
} from './apply-session.entity';
import { ApplyFieldAnswer } from './form-engine/normalized-field';

export const APPLY_SESSION_SOURCES = [
  'linkedin',
  'naukri',
  'greenhouse',
  'lever',
  'workday',
  'ashby',
  'custom',
] as const;

export class PartialCandidateProfileDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsPhoneNumber()
  phone?: string;

  @IsOptional()
  @IsUrl()
  portfolioUrl?: string;

  @IsOptional()
  @IsUrl()
  linkedInUrl?: string;

  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  resumeFileId?: string;

  @IsOptional()
  @IsString()
  coverLetter?: string;
}

export class CreateApplySessionDto {
  @IsIn(APPLY_SESSION_SOURCES)
  source: ApplySessionSource;

  @IsOptional()
  @IsIn(['discovery', 'direct'])
  mode?: 'discovery' | 'direct';

  @ValidateIf(
    (dto: CreateApplySessionDto) =>
      (dto.mode ?? defaultMode(dto.source)) === 'direct',
  )
  @IsUrl()
  jobUrl?: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  jobDescription?: string;

  @ValidateIf(
    (dto: CreateApplySessionDto) =>
      (dto.mode ?? defaultMode(dto.source)) === 'discovery' &&
      (dto.source === 'linkedin' || dto.naukriMode !== 'recommended'),
  )
  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  queries?: string[];

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  @IsOptional()
  @IsIn(['fit_score', 'search_only'])
  relevanceMode?: ApplyRelevanceMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minFitScore?: number;

  @IsOptional()
  @IsIn(['search', 'recommended'])
  naukriMode?: NaukriApplyMode;

  @IsOptional()
  @IsIn(['playwright', 'extension'])
  executionMode?: 'playwright' | 'extension';

  @IsOptional()
  @ValidateNested()
  @Type(() => FitScoreCriteriaDto)
  fitCriteria?: FitScoreCriteriaDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PartialCandidateProfileDto)
  profile?: PartialCandidateProfileDto;

  @IsOptional()
  @IsObject()
  answerBank?: Record<string, string>;

  @IsOptional()
  @IsString()
  resumeFileId?: string;

  @IsOptional()
  @IsBoolean()
  requireCoverLetter?: boolean;

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateApplicationFollowupDto)
  autoFollowup?: CreateApplicationFollowupDto;
}

export class ResumeApplySessionDto {
  @IsOptional()
  @IsIn(['submitted', 'skip'])
  pausedItemResolution?: 'submitted' | 'skip';

  @IsOptional()
  @IsObject()
  answerBank?: Record<string, string>;
}

export class ConfirmApplySessionItemDto {
  @IsIn(['applied', 'not_applied'])
  outcome: 'applied' | 'not_applied';
}

export class DeleteApplySessionItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  itemIds: string[];
}

export class ReviewApplySessionDto {
  @IsOptional()
  @IsArray()
  answers?: ApplyFieldAnswer[];

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsOptional()
  @IsString()
  resumeFileId?: string;
}

function defaultMode(source: ApplySessionSource): 'discovery' | 'direct' {
  return source === 'linkedin' || source === 'naukri' ? 'discovery' : 'direct';
}
