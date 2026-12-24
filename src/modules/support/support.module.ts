import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditModule } from '../audit/audit.module';
import { NotificationModule } from '../notification/notification.module';
import { AdminSupportController } from './admin-support.controller';
import { AdminSupportService } from './admin-support.service';
import { SupportMessageRepository } from './support-message.repository';
import { SupportMessageService } from './support-message.service';
import { SupportSenderService } from './support-sender.service';
import { SupportMessageController } from './support.controller';

@Module({
  imports: [AuditModule, NotificationModule, JwtModule.register({})],
  controllers: [SupportMessageController, AdminSupportController],
  providers: [
    SupportMessageRepository,
    SupportMessageService,
    SupportSenderService,
    AdminSupportService,
  ],
})
export class SupportModule {}
