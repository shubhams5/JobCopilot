import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SentEmailEntity } from './sent-email.entity';
import { EmailDeliveryService } from './email-delivery.service';

@Module({
  imports: [TypeOrmModule.forFeature([SentEmailEntity])],
  providers: [EmailDeliveryService],
  exports: [EmailDeliveryService],
})
export class EmailDeliveryModule {}
