import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../../common/errors/error-codes';
import { SettingsService } from '../../settings/settings.service';
import { BillingRepository } from '../billing.repository';
import { drawReceipt } from './receipt.pdf';
import { ReceiptRepository } from './receipt.repository';
import { receiptFileName, toReceipt } from './receipt.view';

/**
 * A booking's receipt, drawn when it is asked for (client, 24-12-2026).
 *
 * Nothing is stored: the file is the invoice, payment and refund rows as they
 * stand, so a refund made later is on the next download.
 */
@Injectable()
export class ReceiptService {
  constructor(
    private readonly billing: BillingRepository,
    private readonly receipts: ReceiptRepository,
    private readonly settings: SettingsService,
  ) {}

  async forBooking(
    userId: string,
    bookingId: string,
  ): Promise<{ fileName: string; body: Buffer }> {
    const customer = await this.billing.customerByUserId(userId);
    const record = customer
      ? await this.receipts.findForCustomer(customer.id, bookingId)
      : null;

    // One answer for "not yours", "not paid" and "no such booking".
    if (!record) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'No receipt for this booking',
      });
    }

    const receipt = toReceipt(record, this.settings.get('support'));
    return {
      fileName: receiptFileName(record.invoiceNo),
      body: await drawReceipt(receipt),
    };
  }
}
