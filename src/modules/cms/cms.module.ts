import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { StorageModule } from '../storage/storage.module';
import { AdminCmsController } from './admin-cms.controller';
import { CmsController } from './cms.controller';
import { CmsImageService } from './cms-image.service';
import { CmsRepository } from './cms.repository';
import { CmsService } from './cms.service';

/**
 * Content Management (PDF 6.11) — today, the website's home banner and
 * nothing else. 6.11 grants "selected promotional text or banners **if
 * included in the approved design**", and the banner is the one block the
 * client named (02-12-2026). Another block arrives when they name one.
 *
 * `StorageModule` for the banner photograph, `AuditModule` because editing
 * the public home page is an administrative act and spec 10.1 wants the
 * before/after.
 */
@Module({
  imports: [StorageModule, AuditModule],
  controllers: [CmsController, AdminCmsController],
  providers: [CmsService, CmsImageService, CmsRepository],
  exports: [CmsService],
})
export class CmsModule {}
