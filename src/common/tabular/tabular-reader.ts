import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { parseCsv } from './csv';
import { xlsUnavailable } from './tabular-writer';
import { ErrorCode } from '../errors/error-codes';
import {
  ACCEPTED_MIME,
  formatFromName,
  hasMagic,
} from './tabular-format';

export interface UploadedSheet {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** One per-row refusal — the shape every import answers its 400 with. */
export interface RowError {
  /** Spreadsheet line number (header = 1), or null for the file itself. */
  row: number | null;
  field: string;
  message: string;
}

/** One data row: header (lower-cased, trimmed) -> cell text, plus its line number. */
export interface SheetRow {
  row: number;
  cells: Record<string, string>;
}

export function rowErrors(errors: RowError[]): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message: errors[0]?.message ?? 'Import failed',
    details: errors,
  });
}

/** Takes off the `'` the writer puts before a cell that Excel would run. */
const unguard = (text: string) => text.replace(/^'(?=[=+\-@\t\r])/, '');

const fileError = (message: string) => rowErrors([{ row: null, field: 'file', message }]);

/**
 * Reads the first sheet of an uploaded CSV / XLSX / XLS. Refuses by extension
 * AND MIME AND (for the binary two) the first bytes, then by size and row
 * count. Every cell comes back as text — the caller's DTO does the typing.
 */
export async function readTable(
  file: UploadedSheet | undefined,
  limits: { maxBytes: number; maxRows: number },
): Promise<SheetRow[]> {
  if (!file?.buffer?.length) throw fileError('Choose a CSV, XLSX or XLS file');

  const format = formatFromName(file.originalname);
  if (!format) throw fileError('Only .csv, .xlsx or .xls files can be imported');
  if (!ACCEPTED_MIME[format].includes(file.mimetype.split(';')[0].trim())) {
    throw fileError(`The file type does not match a .${format} file`);
  }
  if (file.size > limits.maxBytes) {
    throw fileError(`The file must be at most ${Math.floor(limits.maxBytes / 1024 / 1024)} MB`);
  }
  if (!hasMagic(format, file.buffer)) {
    throw fileError(`The file content is not a real .${format} file`);
  }

  if (format === 'xls') throw xlsUnavailable();

  let grid: string[][];
  try {
    grid = format === 'csv' ? parseCsv(file.buffer.toString('utf8')) : await xlsxGrid(file.buffer);
  } catch {
    throw fileError('The file could not be read');
  }

  const [head, ...body] = grid;
  if (!head?.length) throw fileError('The file has no header row');
  if (body.length === 0) throw fileError('The file has no data rows');
  if (body.length > limits.maxRows) {
    throw fileError(`At most ${limits.maxRows} rows can be imported at once`);
  }

  const keys = head.map((h) => String(h).replace(/^﻿/, '').trim().toLowerCase());
  return body.map((cells, index) => ({
    row: index + 2,
    cells: Object.fromEntries(keys.map((k, i) => [k, unguard(String(cells[i] ?? '').trim())])),
  }));
}

/** First sheet of an .xlsx as cell text. `cell.text` is the shown value; no formula runs. */
async function xlsxGrid(buffer: Buffer): Promise<string[][]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = book.worksheets[0];
  if (!sheet) return [];
  const grid: string[][] = [];
  for (let r = 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c += 1) cells.push(row.getCell(c).text ?? '');
    if (cells.some((v) => v.trim() !== '')) grid.push(cells);
  }
  return grid;
}
