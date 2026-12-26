import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { PayoutLookupService } from './payout-lookup.service';
import { PayoutReadRepository } from './payout-read.repository';
import { PayoutRepository } from './payout.repository';
import { AuditService } from '../audit/audit.service';
import { PAYOUT_GATEWAY, type PayoutGateway } from './gateway/payout-gateway';
import { ErrorCode } from '../../common/errors/error-codes';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { payoutBeneficiary } from './payout-beneficiary';
import { assertStillCurrent, assertTransition } from './payout-transition';
import type { AdminActor } from '../instructor/instructor-actor';
import type { PayoutStatus } from '../../generated/prisma/enums';

/** Sends an approved payout to the rail. */
@Injectable()
export class PayoutTransferService {
  constructor(
    private readonly repo: PayoutRepository,
    private readonly reads: PayoutReadRepository,
    private readonly lookup: PayoutLookupService,
    private readonly audit: AuditService,
    @Inject(PAYOUT_GATEWAY) private readonly gateway: PayoutGateway,
    private readonly encryption: FieldEncryptionService,
  ) {}

  /**
   * Hands the approved batch to the payout rail. With the manual rail that
   * means recording the intent — finance moves the money and then calls
   * `markPaid` with the UTR. With an automated rail the gateway returns
   * `PROCESSING` and settlement arrives later.
   *
   * Refused without verified bank details: an approved payout with nowhere to
   * send the money is a batch that will sit in `INITIATED` forever.
   */
  async initiate(payoutId: string, actor: AdminActor) {
    const payout = await this.lookup.requirePayout(payoutId);
    assertTransition(payout.status, 'INITIATED');

    const beneficiary = await this.reads.findBeneficiary(payout.instructorId);
    if (!beneficiary) {
      throw new ConflictException({
        code: ErrorCode.PAYOUT_NO_BENEFICIARY,
        message:
          'This teacher has no verified bank details. Verify their BANK_DETAILS document first.',
      });
    }

    const result = await this.gateway.transfer({
      reference: payout.id,
      amount: Number(payout.net),
      currency: 'INR',
      beneficiary: payoutBeneficiary(
        payout.instructor.name,
        beneficiary,
        this.encryption,
      ),
      narration: `HelloFit payout ${payout.cycleFrom.toISOString().slice(0, 10)}`,
    });

    assertTransition(payout.status, result.status as PayoutStatus);

    const updated = assertStillCurrent(
      await this.repo.updatePayout(payoutId, payout.status, {
        status: result.status,
        ...(result.utr && { utr: result.utr }),
        ...(result.status === 'PAID' && { paidAt: new Date() }),
        ...(result.failureReason && { failureReason: result.failureReason }),
      }),
    );

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'payout.initiated',
      entityType: 'Payout',
      entityId: payoutId,
      before: { status: payout.status },
      after: {
        status: updated.status,
        gateway: this.gateway.name,
        transferId: result.transferId,
      },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    return {
      ...updated,
      gateway: this.gateway.name,
      requiresManualTransfer: !this.gateway.isAutomated,
    };
  }
}
