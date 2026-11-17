import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';

type JsonObject = Record<string, unknown>;

export class UpdateCandidateMemoryDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsUrl()
  linkedinUrl?: string;

  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @IsOptional()
  @IsUrl()
  portfolioUrl?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  currentCompany?: string;

  @IsOptional()
  @IsString()
  currentDesignation?: string;

  @IsOptional()
  @IsNumber()
  totalExperienceMonths?: number;

  @IsOptional()
  @IsNumber()
  noticePeriodDays?: number;

  @IsOptional()
  @IsNumber()
  currentCTC?: number;

  @IsOptional()
  @IsNumber()
  expectedCTC?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredLocations?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredRoles?: string[];

  @IsOptional()
  @IsString()
  professionalSummary?: string;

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
  @IsString()
  resumeFileId?: string;

  @IsOptional()
  @IsString()
  resumePath?: string;

  @IsOptional()
  @IsString()
  resumeText?: string;

  @IsOptional()
  @IsString()
  resumeVersion?: string;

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
  resumePath?: string;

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
}
