import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SentEmailEntity } from './sent-email.entity';
import { SentEmailsController } from './sent-emails.controller';
import { SentEmailsService } from './sent-emails.service';

@Module({
  imports: [TypeOrmModule.forFeature([SentEmailEntity])],
  controllers: [SentEmailsController],
  providers: [SentEmailsService],
})
export class SentEmailsModule {}
