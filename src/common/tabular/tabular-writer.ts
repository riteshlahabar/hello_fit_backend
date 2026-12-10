import ExcelJS from 'exceljs';
import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '../errors/error-codes';
import { formatDate } from '../dates/format';
import { toCsv } from './csv';
import {
  CONTENT_TYPES,
  type Cell,
  type TabularColumn,
  type TabularFormat,
} from './tabular-format';

export interface TabularFile {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

/**
 * A cell starting with = + - @ (or a tab / carriage return) is run as a
 * formula by Excel — CSV/formula injection. Prefixed with `'` so it is text.
 */
function safe(cell: Cell): string {
  if (cell === null) return '';
  const text = String(cell);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** `.xls` (BIFF) needs SheetJS, which this machine could not fetch — see `state/backend/questionnaire.md`. */
export function xlsUnavailable(): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message: 'XLS is not available yet — use XLSX or CSV',
    details: [{ row: null, field: 'format', message: 'XLS is not available yet — use XLSX or CSV' }],
  });
}

/**
 * Rows -> one sheet in the asked format. Every cell is written as text, dates
 * already `dd-mm-yyyy HH:mm:ss` from the caller, so Excel reformats nothing.
 * Filename carries today's IST date: `questions-10-12-2026.xlsx`.
 */
export async function writeTable<T>(
  format: TabularFormat,
  baseName: string,
  columns: TabularColumn<T>[],
  rows: T[],
): Promise<TabularFile> {
  if (format === 'xls') throw xlsUnavailable();

  const grid = [
    columns.map((c) => c.header),
    ...rows.map((row) => columns.map((c) => safe(c.value(row)))),
  ];

  let buffer: Buffer;
  if (format === 'csv') {
    // BOM so Excel opens UTF-8 text (₹, Hindi names) correctly.
    buffer = Buffer.from(`﻿${toCsv(grid)}`, 'utf8');
  } else {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(baseName.slice(0, 31));
    sheet.addRows(grid);
    sheet.getRow(1).font = { bold: true };
    buffer = Buffer.from(await book.xlsx.writeBuffer());
  }

  return {
    buffer,
    contentType: CONTENT_TYPES[format],
    filename: `${baseName}-${formatDate(new Date())}.${format}`,
  };
}
