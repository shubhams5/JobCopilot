import { Type } from 'class-transformer';
import {
  IsIn,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateFollowupDto {
  @IsUUID()
  applicationId: string;

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsDateString()
  scheduledAt: string;

  @IsOptional()
  @IsEmail()
  recipientEmail?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateFollowupStatusDto {
  @IsIn(['Scheduled', 'Completed', 'Cancelled', 'Sent'])
  status: 'Scheduled' | 'Completed' | 'Cancelled' | 'Sent';
}
