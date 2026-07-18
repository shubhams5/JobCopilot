import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { CreateApplicationFollowupDto } from '../applications/application.dto';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import {
  ApplyRelevanceMode,
  ApplySessionSource,
  NaukriApplyMode,
} from './apply-session.entity';

export class CreateApplySessionDto {
  @IsIn(['linkedin', 'naukri'])
  source: ApplySessionSource;

  @ValidateIf(
    (dto: CreateApplySessionDto) =>
      dto.source === 'linkedin' || dto.naukriMode !== 'recommended',
  )
  @IsString()
  query?: string;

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

  @ValidateNested()
  @Type(() => CandidateProfileDto)
  profile: CandidateProfileDto;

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
