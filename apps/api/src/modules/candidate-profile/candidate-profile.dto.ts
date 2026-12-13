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
  ValidateNested,
} from 'class-validator';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';

export class UpsertCandidateProfileDto {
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
  @IsString()
  location?: string;

  @IsOptional()
  @IsUrl()
  linkedInUrl?: string;

  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @IsOptional()
  @IsUrl()
  portfolioUrl?: string;

  @IsOptional()
  @IsString()
  resumeFileId?: string;

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsOptional()
  @IsObject()
  answerBank?: Record<string, string>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredSkills?: string[];

  @IsOptional()
  @IsIn(['linkedin', 'naukri'])
  defaultSource?: 'linkedin' | 'naukri';

  @IsOptional()
  @IsString()
  defaultLocation?: string;

  @IsOptional()
  @IsString()
  defaultQuery?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  defaultQueries?: string[];

  @IsOptional()
  @IsIn(['fit_score', 'search_only'])
  defaultRelevanceMode?: 'fit_score' | 'search_only';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  defaultMinFitScore?: number;

  @IsOptional()
  @IsIn(['search', 'recommended'])
  defaultNaukriMode?: 'search' | 'recommended';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  defaultLimit?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => FitScoreCriteriaDto)
  defaultFitCriteria?: FitScoreCriteriaDto;
}
