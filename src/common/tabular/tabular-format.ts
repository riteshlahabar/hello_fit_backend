/**
 * The three spreadsheet formats every admin list imports and exports
 * (global standard: CSV, XLSX and XLS). Shared by `tabular-writer` and
 * `tabular-reader`, so a new list reuses both and adds only its columns.
 */
export const TABULAR_FORMATS = ['csv', 'xlsx', 'xls'] as const;
export type TabularFormat = (typeof TABULAR_FORMATS)[number];

export const CONTENT_TYPES: Record<TabularFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
};

/**
 * MIME types a browser actually sends for each extension. Windows labels a
 * `.csv` as `application/vnd.ms-excel` when Excel is installed, so that one
 * is accepted for CSV too; `application/octet-stream` is not accepted for any.
 */
export const ACCEPTED_MIME: Record<TabularFormat, string[]> = {
  csv: ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  xls: ['application/vnd.ms-excel'],
};

/** First bytes of the two binary formats, so a renamed file is caught. */
const MAGIC: Partial<Record<TabularFormat, number[]>> = {
  xlsx: [0x50, 0x4b, 0x03, 0x04], // a zip
  xls: [0xd0, 0xcf, 0x11, 0xe0], // an OLE2 compound file
};

export function formatFromName(name: string): TabularFormat | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return (TABULAR_FORMATS as readonly string[]).includes(ext)
    ? (ext as TabularFormat)
    : null;
}

export function hasMagic(format: TabularFormat, buffer: Buffer): boolean {
  const magic = MAGIC[format];
  if (!magic) return true;
  return magic.every((byte, i) => buffer[i] === byte);
}

/** A cell a person reads: what one export column turns a row into. */
export type Cell = string | number | boolean | null;

/** One export column: its header and how to read it off a row. */
export interface TabularColumn<T> {
  header: string;
  value: (row: T) => Cell;
}
