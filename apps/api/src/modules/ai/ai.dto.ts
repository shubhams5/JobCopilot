import { IsIn, IsOptional, IsString } from 'class-validator';

export class GenerateEmailDto {
  @IsString()
  company: string;

  @IsString()
  role: string;

  @IsOptional()
  @IsIn(['formal', 'casual'])
  tone?: 'formal' | 'casual';
}

export class SummarizeJobDto {
  @IsString()
  description: string;
}

export class SuggestResumeDto {
  @IsOptional()
  @IsString()
  resume?: string;

  @IsString()
  job: string;
}
