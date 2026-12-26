import { Logger, Module } from '@nestjs/common';
import { AdminEarningController } from './admin-earning.controller';
import { AdminPayoutController } from './admin-payout.controller';
import { EarningHoldService } from './earning-hold.service';
import { InstructorPayoutController } from './instructor-payout.controller';
import { ManualPayoutGateway } from './gateway/manual-payout.gateway';
import { PAYOUT_GATEWAY } from './gateway/payout-gateway';
import { OwnPayoutService } from './own-payout.service';
import { PayoutApprovalService } from './payout-approval.service';
import { PayoutBatchService } from './payout-batch.service';
import { PayoutCycleService } from './payout-cycle.service';
import { PayoutDraftService } from './payout-draft.service';
import { PayoutEarningRepository } from './payout-earning.repository';
import { PayoutGenerationService } from './payout-generation.service';
import { PayoutLookupService } from './payout-lookup.service';
import { PayoutQueryService } from './payout-query.service';
import { PayoutReadRepository } from './payout-read.repository';
import { PayoutRepository } from './payout.repository';
import { PayoutService } from './payout.service';
import { PayoutSettlementService } from './payout-settlement.service';
import { PayoutTransferService } from './payout-transfer.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationModule } from '../notification/notification.module';
import { SettingsModule } from '../settings/settings.module';
import { FieldEncryptionModule } from '../../common/crypto/field-encryption.module';

/**
 * Picks the payout rail.
 *
 * Unlike `PaymentModule`, the manual gateway is a **legitimate production
 * choice**, not a development stand-in: the spec requires finance approval
 * before any transfer, so a human is in the loop regardless, and recording the
 * UTR by hand is how the first release settles. RazorpayX slots in here as a
 * second implementation when the account exists — hence no production guard.
 */
const gatewayProvider = {
  provide: PAYOUT_GATEWAY,
  inject: [ManualPayoutGateway],
  useFactory: (manual: ManualPayoutGateway) => {
    new Logger('PayoutGateway').log(
      'Using manual payouts — finance transfers and records the UTR',
    );
    return manual;
  },
};

@Module({
  imports: [
    FieldEncryptionModule,
    SettingsModule,
    AuditModule,
    NotificationModule,
  ],
  controllers: [
    AdminEarningController,
    AdminPayoutController,
    InstructorPayoutController,
  ],
  providers: [
    PayoutService,
    PayoutGenerationService,
    PayoutCycleService,
    PayoutDraftService,
    PayoutQueryService,
    PayoutLookupService,
    PayoutApprovalService,
    PayoutTransferService,
    PayoutSettlementService,
    EarningHoldService,
    OwnPayoutService,
    PayoutRepository,
    PayoutReadRepository,
    PayoutEarningRepository,
    PayoutBatchService,
    ManualPayoutGateway,
    gatewayProvider,
  ],
  exports: [PayoutService],
})
export class PayoutModule {}
