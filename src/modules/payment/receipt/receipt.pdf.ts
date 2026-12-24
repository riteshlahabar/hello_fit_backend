import {
  IVORY,
  MARGIN,
  MUTED,
  ORANGE,
  ReceiptCanvas,
  type TextStyle,
} from './receipt-canvas';
import type {
  Fact,
  MoneyLine,
  ReceiptContent,
  RefundRow,
} from './receipt.view';

const GAP = 14;
const PAD = 10;
const AMOUNT_WIDTH = 120;
const LABEL: TextStyle = { size: 8, color: MUTED };
const RIGHT: TextStyle = { align: 'right' };

function header(page: ReceiptCanvas, receipt: ReceiptContent): void {
  const half = page.width / 2 - GAP;
  const right = MARGIN + page.width / 2 + GAP;
  const beside = MARGIN + 62;

  page.logo(MARGIN, page.y, 50);
  let left =
    page.y +
    page.text('HelloFit', beside, page.y, half - 62, {
      font: 'bold',
      size: 17,
    });
  for (const line of receipt.company) {
    left += page.text(line, beside, left, half - 62, LABEL);
  }

  let y = page.y;
  y += page.text('Receipt', right, y, half, {
    ...RIGHT,
    font: 'bold',
    size: 17,
    color: ORANGE,
  });
  y += page.text(`No. ${receipt.number}`, right, y, half, RIGHT);
  y += page.text(`Date ${receipt.date}`, right, y, half, RIGHT);

  page.y = Math.max(left, y, page.y + 50) + GAP;
  page.rule();
  page.y += GAP;
}

/** Label over value, two to a row. */
function factGrid(page: ReceiptCanvas, facts: Fact[]): void {
  const column = (page.width - GAP * 2) / 2;

  for (let i = 0; i < facts.length; i += 2) {
    const row = facts.slice(i, i + 2);
    const heights = row.map((fact) => page.layout(fact.value, column).height);
    const height = 12 + Math.max(...heights);

    page.ensure(height);
    row.forEach((fact, index) => {
      const x = MARGIN + index * (column + GAP * 2);
      page.text(fact.label, x, page.y, column, LABEL);
      page.text(fact.value, x, page.y + 12, column);
    });
    page.y += height + 8;
  }
}

function heading(page: ReceiptCanvas, title: string): void {
  page.ensure(60);
  page.y += 6;
  page.y +=
    page.text(title, MARGIN, page.y, page.width, { font: 'bold', size: 11 }) +
    6;
}

function tableHead(page: ReceiptCanvas, left: string): void {
  page.band(24, IVORY);
  const style: TextStyle = { font: 'bold', size: 9 };
  const inner = page.width - PAD * 2;
  page.text(left, MARGIN + PAD, page.y + 5, inner, style);
  page.text('Amount', MARGIN + PAD, page.y + 5, inner, { ...style, ...RIGHT });
  page.y += 24;
}

function moneyRow(
  page: ReceiptCanvas,
  line: MoneyLine,
  style: TextStyle,
): void {
  const x = MARGIN + PAD;
  const width = page.width - PAD * 2 - AMOUNT_WIDTH;
  const note = line.note ? page.layout(line.note, width, LABEL).height : 0;
  const label = page.layout(line.label, width, style).height;

  page.ensure(label + note + 14);
  page.text(line.label, x, page.y + 7, width, style);
  if (line.note) page.text(line.note, x, page.y + 7 + label, width, LABEL);
  page.text(line.amount, x + width, page.y + 7, AMOUNT_WIDTH, {
    ...style,
    ...RIGHT,
  });

  page.y += label + note + 14;
  page.rule();
}

const refundLine = (refund: RefundRow): MoneyLine => ({
  label: `${refund.status} · ${refund.to}`,
  note: refund.date,
  amount: refund.amount,
});

/** Draws the receipt. Every figure and word comes ready in `receipt`. */
export function drawReceipt(receipt: ReceiptContent): Promise<Buffer> {
  const page = new ReceiptCanvas(`Receipt ${receipt.number}`);

  header(page, receipt);
  factGrid(page, receipt.facts);

  page.y += 6;
  tableHead(page, 'Description');
  receipt.lines.forEach((line) => moneyRow(page, line, {}));
  moneyRow(
    page,
    { label: 'Total', amount: receipt.total },
    { font: 'bold', size: 12 },
  );
  page.y += GAP;

  if (receipt.payment.length) {
    heading(page, 'Payment');
    factGrid(page, receipt.payment);
  }

  if (receipt.refunds.length) {
    heading(page, 'Refunds');
    tableHead(page, 'Refund');
    receipt.refunds.forEach((refund) => moneyRow(page, refundLine(refund), {}));
  }

  return page.finish();
}
