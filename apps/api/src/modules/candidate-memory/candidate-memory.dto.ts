import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

type JsonObject = Record<string, unknown>;

const isPresentValue = (_obj: unknown, value: unknown) =>
  value !== undefined && value !== null && value !== '';

export class UpdateCandidateMemoryDto {
  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  fullName?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  phone?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsUrl()
  linkedinUrl?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsUrl()
  githubUrl?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsUrl()
  portfolioUrl?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  location?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsDateString()
  dateOfBirth?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  currentCompany?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  currentDesignation?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsNumber()
  totalExperienceMonths?: number | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsNumber()
  noticePeriodDays?: number | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsNumber()
  currentCTC?: number | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsNumber()
  expectedCTC?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredLocations?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredRoles?: string[];

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  professionalSummary?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  backendSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  frontendSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  databaseSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cloudSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  devopsSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  aiSkills?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  softSkills?: string[];

  @IsOptional()
  @IsArray()
  workHistory?: JsonObject[];

  @IsOptional()
  @IsArray()
  education?: JsonObject[];

  @IsOptional()
  @IsArray()
  achievements?: JsonObject[];

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  resumeFileId?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  resumeText?: string | null;

  @IsOptional()
  @ValidateIf(isPresentValue)
  @IsString()
  resumeVersion?: string | null;

  @IsOptional()
  @IsObject()
  screeningAnswers?: Record<string, string>;

  @IsOptional()
  @IsBoolean()
  allowRemote?: boolean;

  @IsOptional()
  @IsBoolean()
  allowHybrid?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRelocation?: boolean;

  @IsOptional()
  @IsBoolean()
  autoGenerateCoverLetter?: boolean;

  @IsOptional()
  @IsBoolean()
  autoGenerateRecruiterMessage?: boolean;
}

export class ImportResumeDto {
  @IsOptional()
  @IsString()
  resumeText?: string;

  @IsOptional()
  @IsString()
  resumeVersion?: string;
}

export class SaveScreeningAnswerDto {
  @IsString()
  question: string;

  @IsString()
  answer: string;

  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;

  @IsOptional()
  @IsIn(['user', 'naukri-manual'])
  source?: 'user' | 'naukri-manual';

  @IsOptional()
  @IsObject()
  context?: {
    jobTitle?: string;
    company?: string;
    jobUrl?: string;
    capturedAt?: string;
  };
}

export class BulkScreeningAnswerItemDto {
  @IsString()
  question: string;

  @IsString()
  answer: string;
}

export class ImportScreeningAnswersDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkScreeningAnswerItemDto)
  screeningAnswers: BulkScreeningAnswerItemDto[];
}

export class VerifyCandidateFactsDto {
  @IsOptional()
  @IsArray()
  @IsIn(
    ['profile', 'compensation', 'notice', 'experience', 'relocation', 'resume'],
    { each: true },
  )
  sections?: Array<
    'profile' | 'compensation' | 'notice' | 'experience' | 'relocation' | 'resume'
  >;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  screeningKeys?: string[];
}

export class DeleteScreeningAnswerDto {
  @IsString()
  question: string;
}
