import { Module } from '@nestjs/common';
import { FieldEncryptionService } from './field-encryption.service';

/** Imported by the modules that store or read an encrypted column. */
@Module({
  providers: [FieldEncryptionService],
  exports: [FieldEncryptionService],
})
export class FieldEncryptionModule {}
