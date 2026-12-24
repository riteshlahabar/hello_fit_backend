import { formatDateTime } from '../../common/dates/format';
import type { TabularColumn } from '../../common/tabular/tabular-format';
import type {
  SupportMessageStatus,
  SupportTopic,
} from '../../generated/prisma/enums';
import { messageNumber, STATUS_LABELS, TOPIC_LABELS } from './support.rules';

/** What the repository reads for the admin table and the export. */
export interface SupportMessageRow {
  id: string;
  number: number;
  name: string;
  mobile: string | null;
  email: string | null;
  topic: SupportTopic;
  bookingRef: string | null;
  message: string;
  status: SupportMessageStatus;
  createdAt: Date;
  booking: { code: string } | null;
}

export function supportMessageView(row: SupportMessageRow) {
  return {
    id: row.id,
    number: messageNumber(row.number),
    /** `dd-mm-yyyy HH:mm:ss`, India. */
    createdAt: formatDateTime(row.createdAt),
    name: row.name,
    mobile: row.mobile,
    email: row.email,
    topic: row.topic,
    booking: row.booking?.code ?? row.bookingRef,
    /** False for an ID the sender only typed: nobody checked it is theirs. */
    bookingVerified: row.booking !== null,
    message: row.message,
    status: row.status,
  };
}

/** The export, in the order the screen shows the columns. */
export const SUPPORT_COLUMNS: TabularColumn<SupportMessageRow>[] = [
  { header: 'Date', value: (r) => formatDateTime(r.createdAt) },
  { header: 'Message number', value: (r) => messageNumber(r.number) },
  { header: 'Name', value: (r) => r.name },
  { header: 'Mobile', value: (r) => r.mobile },
  { header: 'Email', value: (r) => r.email },
  { header: 'Topic', value: (r) => TOPIC_LABELS[r.topic] },
  {
    header: 'Booking',
    value: (r) =>
      r.booking?.code ?? (r.bookingRef ? `${r.bookingRef} (not checked)` : null),
  },
  { header: 'Message', value: (r) => r.message },
  { header: 'Status', value: (r) => STATUS_LABELS[r.status] },
];
