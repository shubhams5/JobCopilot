import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import {
  RecruiterResponseOutcome,
  RecruiterResponseType,
} from './recruiter-response.entity';

const RESPONSE_TYPES: RecruiterResponseType[] = [
  'Email',
  'Phone',
  'LinkedIn',
  'In person',
  'Other',
];

const RESPONSE_OUTCOMES: RecruiterResponseOutcome[] = [
  'Positive',
  'Interview scheduled',
  'Rejection',
  'Offer',
  'Negotiation',
  'Request for info',
  'Other',
];

export class CreateRecruiterResponseDto {
  @IsUUID()
  applicationId: string;

  @IsOptional()
  @IsUUID()
  recruiterId?: string;

  @IsOptional()
  @IsUUID()
  sentEmailId?: string;

  @IsIn(RESPONSE_TYPES)
  responseType: RecruiterResponseType;

  @IsDateString()
  receivedAt: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsIn(RESPONSE_OUTCOMES)
  outcome: RecruiterResponseOutcome;
}

export class RecruiterResponseFilterDto {
  @IsOptional()
  @IsUUID()
  applicationId?: string;

  @IsOptional()
  @IsIn(RESPONSE_OUTCOMES)
  outcome?: RecruiterResponseOutcome;

  @IsOptional()
  @Type(() => Number)
  limit?: number;
}
