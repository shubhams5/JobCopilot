import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { JdRecommendation } from './jd-analysis.entity';

export const JD_ANALYSIS_SOURCES = [
  'LinkedIn',
  'Naukri',
  'Company Portal',
] as const;

export class CreateJdAnalysisDto {
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsString()
  jobDescription: string;

  @IsIn(JD_ANALYSIS_SOURCES)
  source: (typeof JD_ANALYSIS_SOURCES)[number];
}

export class JdExtractResultDto {
  @IsString()
  summary: string;

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  requiredSkills: string[];

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  preferredSkills: string[];

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  responsibilities: string[];

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  yearsOfExperience: string | null;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  education: string | null;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  location: string | null;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  salary: string | null;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  employmentType: string | null;

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  technologies: string[];
}

export class JdAnalyzeResultDto extends JdExtractResultDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  fitScore: number;

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  missingSkills: string[];

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  strengths: string[];

  @IsIn(['Apply', 'Maybe', 'Skip'])
  recommendation: JdRecommendation;
}
