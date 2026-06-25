import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailTemplatesService } from './email-templates.service';
import { EmailTemplatesController } from './email-templates.controller';
import { EmailTemplateEntity } from './email-template.entity';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailDeliveryModule } from '../email/email-delivery.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([EmailTemplateEntity, ApplicationEntity]),
    EmailDeliveryModule,
  ],
  controllers: [EmailTemplatesController],
  providers: [EmailTemplatesService],
})
export class EmailTemplatesModule {}
