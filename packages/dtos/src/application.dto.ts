import { IsString, IsOptional, IsEnum, IsUrl, IsNumber, IsArray } from "class-validator";

export enum ApplicationStatus {
  APPLIED = "Applied",
  HR = "HR",
  INTERVIEW = "Interview",
  OFFER = "Offer",
  REJECTED = "Rejected",
}

export class ApplicationDto {
  @IsString()
  id: string;

  @IsString()
  company: string;

  @IsString()
  role: string;

  @IsEnum(ApplicationStatus)
  status: ApplicationStatus;

  @IsUrl()
  @IsOptional()
  jobLink?: string;

  @IsNumber()
  @IsOptional()
  salaryMin?: number;

  @IsNumber()
  @IsOptional()
  salaryMax?: number;

  @IsString()
  @IsOptional()
  recruiter?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
