import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsPhoneNumber,
  IsString,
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
  resumePath?: string;

  @IsOptional()
  @IsString()
  coverLetter?: string;
}

export class CreateApplySessionDto {
  @IsIn(['linkedin', 'naukri'])
  source: ApplySessionSource;

  @ValidateIf(
    (dto: CreateApplySessionDto) =>
      dto.source === 'linkedin' || dto.naukriMode !== 'recommended',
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

  @IsIn(['fit_score', 'search_only'])
  relevanceMode: ApplyRelevanceMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minFitScore?: number;

  @IsOptional()
  @IsIn(['search', 'recommended'])
  naukriMode?: NaukriApplyMode;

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
