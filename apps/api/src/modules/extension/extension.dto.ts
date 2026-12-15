import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  ValidateNested,
} from 'class-validator';
import { APPLY_SESSION_SOURCES } from '../apply-sessions/apply-session.dto';
import { JD_ANALYSIS_SOURCES } from '../jd-analysis/jd-analysis.dto';
import {
  ApplyFieldAnswer,
  NormalizedField,
  NormalizedFieldType,
} from '../apply-sessions/form-engine/normalized-field';

export class ExtensionJobDto {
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

export class ExtensionSummarizeDto {
  @IsString()
  description: string;
}

export class ExtensionNormalizedFieldDto implements NormalizedField {
  @IsString()
  id: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsString()
  selector: string;

  @IsString()
  type: NormalizedFieldType;

  @IsString()
  label: string;

  @IsBoolean()
  required: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];
}

export class ExtensionMapFieldsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExtensionNormalizedFieldDto)
  fields: ExtensionNormalizedFieldDto[];

  @IsOptional()
  @IsObject()
  jobContext?: Record<string, unknown>;
}

export class ExtensionAssistSessionDto {
  @IsIn(APPLY_SESSION_SOURCES)
  source: (typeof APPLY_SESSION_SOURCES)[number];

  @IsUrl()
  jobUrl: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  jobDescription?: string;
}

export class ExtensionAssistFieldsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExtensionNormalizedFieldDto)
  fields: ExtensionNormalizedFieldDto[];
}

export class ExtensionConfirmFillDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtensionAnswerDto)
  answers: ExtensionAnswerDto[];

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsOptional()
  @IsBoolean()
  overwriteConflicts?: boolean;
}

export class ExtensionResolveAnswersDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  questions: string[];
}

export class ExtensionAnswerDto implements ApplyFieldAnswer {
  @IsString()
  fieldId: string;

  @IsString()
  label: string;

  @IsString()
  value: string;

  @IsIn(['memory', 'ai', 'user', 'lexicon'])
  source: 'memory' | 'ai' | 'user' | 'lexicon';

  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}

export class ExtensionSaveJobDto {
  @IsString()
  title: string;

  @IsString()
  company: string;

  @IsUrl()
  url: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  site?: string;
}

export class ExtensionTrackDto {
  @IsString()
  company: string;

  @IsString()
  role: string;

  @IsOptional()
  @IsUrl()
  jobLink?: string;

  @IsOptional()
  @IsIn(['Applied', 'HR', 'Interview', 'Offer', 'Rejected'])
  status?: 'Applied' | 'HR' | 'Interview' | 'Offer' | 'Rejected';

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  portal?: string;

  @IsOptional()
  @IsString()
  resumeVersion?: string;

  @IsOptional()
  @IsString()
  appliedOn?: string;
}
