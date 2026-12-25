import { Module } from '@nestjs/common';
import { AdminCustomerController } from './admin-customer.controller';
import { AdminCustomerReadService } from './admin-customer-read.service';
import { AdminCustomerWriteService } from './admin-customer-write.service';
import { CustomerController } from './customer.controller';
import { CustomerService } from './customer.service';
import { CustomerAddressRepository } from './customer-address.repository';
import { CustomerAddressService } from './customer-address.service';
import { CustomerPhotoService } from './customer-photo.service';
import { CustomerProfileService } from './customer-profile.service';
import { CustomerSessionRepository } from './customer-session.repository';
import { CustomerRepository } from './customer.repository';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ServiceabilityModule } from '../serviceability/serviceability.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [SettingsModule, AuditModule, ServiceabilityModule, StorageModule],
  controllers: [CustomerController, AdminCustomerController],
  providers: [
    CustomerService,
    CustomerProfileService,
    CustomerAddressService,
    AdminCustomerReadService,
    AdminCustomerWriteService,
    CustomerPhotoService,
    CustomerRepository,
    CustomerAddressRepository,
    CustomerSessionRepository,
  ],
  exports: [CustomerService],
})
export class CustomerModule {}
