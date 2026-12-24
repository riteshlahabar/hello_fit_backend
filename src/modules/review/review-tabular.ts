import { formatDate } from '../../common/dates/format';
import type { TabularColumn } from '../../common/tabular/tabular-format';

/** The only fields the export reads. The private note is not one of them. */
export interface ReviewExportRow {
  createdAt: Date;
  booking: { code: string } | null;
  customerName: string | null;
  instructorName: string | null;
  serviceName: string | null;
  overallRating: number;
  comment: string | null;
  state: string;
  onHomePage: boolean;
}

const sentence = (state: string) => state[0] + state.slice(1).toLowerCase();

/** Admin -> Customer Reviews export, in the order the screen shows them. */
export const REVIEW_COLUMNS: TabularColumn<ReviewExportRow>[] = [
  { header: 'Date', value: (r) => formatDate(r.createdAt) },
  { header: 'Booking', value: (r) => r.booking?.code ?? null },
  { header: 'Customer', value: (r) => r.customerName },
  { header: 'Trainer', value: (r) => r.instructorName },
  { header: 'Service', value: (r) => r.serviceName },
  { header: 'Rating', value: (r) => r.overallRating },
  { header: 'Comment', value: (r) => r.comment },
  { header: 'State', value: (r) => sentence(r.state) },
  { header: 'On home page', value: (r) => (r.onHomePage ? 'Yes' : 'No') },
];
