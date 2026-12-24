import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  writeTable,
  type TabularFile,
} from '../../common/tabular/tabular-writer';
import type { SupportMessageStatus } from '../../generated/prisma/enums';
import { AuditService, type AuditEntry } from '../audit/audit.service';
import type {
  ExportSupportMessagesQueryDto,
  ListSupportMessagesQueryDto,
} from './dto/admin-support.dto';
import { supportMessageWhere } from './support-message.query';
import { SupportMessageRepository } from './support-message.repository';
import {
  SUPPORT_COLUMNS,
  supportMessageView,
  type SupportMessageRow,
} from './support-message.view';

const EXPORT_BATCH = 500;

export type Actor = Pick<AuditEntry, 'adminUserId' | 'ipAddress' | 'requestId'>;

/** Admin -> Support Messages: the table, the export and the status. */
@Injectable()
export class AdminSupportService {
  constructor(
    private readonly messages: SupportMessageRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListSupportMessagesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { rows, total } = await this.messages.page(
      supportMessageWhere(query),
      (page - 1) * limit,
      limit,
    );
    return {
      rows: rows.map(supportMessageView),
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /** Every message the filters match, not only the open page. */
  async export(query: ExportSupportMessagesQueryDto): Promise<TabularFile> {
    const where = supportMessageWhere(query);
    const rows: SupportMessageRow[] = [];
    let batch: SupportMessageRow[];
    do {
      batch = await this.messages.below(
        where,
        rows.at(-1)?.number ?? null,
        EXPORT_BATCH,
      );
      rows.push(...batch);
    } while (batch.length === EXPORT_BATCH);

    return writeTable(query.format, 'support-messages', SUPPORT_COLUMNS, rows);
  }

  /** Audited with the two statuses only, never the message or the sender. */
  async setStatus(id: string, status: SupportMessageStatus, actor: Actor) {
    const changed = await this.messages.setStatus(id, status);
    const row = await this.messages.byId(id);
    if (!row) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Message not found',
      });
    }
    if (changed) {
      await this.audit.record({
        ...actor,
        action: 'support_message.status_changed',
        entityType: 'SupportMessage',
        entityId: id,
        before: { status: status === 'SOLVED' ? 'NEW' : 'SOLVED' },
        after: { status },
      });
    }
    return supportMessageView(row);
  }
}
