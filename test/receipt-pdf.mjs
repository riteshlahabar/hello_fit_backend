/**
 * Fetches a receipt and reads the words back out of it, for
 * `smoke-receipt.mjs`. `pdftotext` comes with Git for Windows and with
 * `poppler-utils` on Linux.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE } from './smoke-harness.mjs';

export async function fetchReceipt(bookingId, token) {
  const res = await fetch(`${BASE}/app/customer/invoices/${bookingId}/pdf`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()) };
}

/** The words in the order they were drawn (a row's label, its note, its
 * amount), single-spaced, and the page count. */
export function receiptText(body) {
  const dir = mkdtempSync(join(tmpdir(), 'hf-receipt-'));
  try {
    const file = join(dir, 'receipt.pdf');
    writeFileSync(file, body);
    const raw = execFileSync('pdftotext', ['-raw', '-enc', 'UTF-8', file, '-']).toString('utf8');
    return { text: raw.replace(/\s+/g, ' '), pages: raw.split('\f').length - 1 };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** `1234.5` as the receipt writes it. The smoke's own copy of the rule, so a
 * fault in the API's formatter is not hidden by using it here. */
export const inr = (amount) =>
  `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
