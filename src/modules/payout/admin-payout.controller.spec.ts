import type { Request } from 'express';
import { AdminPayoutController } from './admin-payout.controller';
import type { PayoutService } from './payout.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const controllerWith = (service: object) =>
  new AdminPayoutController(service as PayoutService);
const req = { headers: {} } as Request;

describe('AdminPayoutController', () => {
  it('does not say a failed payout’s earnings are free again', async () => {
    const controller = controllerWith({ fail: jest.fn().mockResolvedValue({}) });

    const { message } = await controller.fail('p1', { reason: 'bounced' }, 'admin-1', req);
    expect(message).not.toMatch(/pool/);
    expect(message).toMatch(/approve it again to retry/);
  });
});
