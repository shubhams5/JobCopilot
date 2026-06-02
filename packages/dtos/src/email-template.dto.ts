import { IsString, IsOptional } from "class-validator";

export class EmailTemplateDto {
  @IsString()
  id: string;

  @IsString()
  name: string;

  @IsString()
  subject: string;

  @IsString()
  body: string;

  @IsString()
  @IsOptional()
  description?: string;
}
