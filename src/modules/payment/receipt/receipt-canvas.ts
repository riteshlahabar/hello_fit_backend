import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { printable, scriptRuns, wrap } from './receipt-text';

const asset = (name: string): Buffer =>
  readFileSync(join(__dirname, 'assets', name));

/** Poppins is the website's own font, and one file holds English, Marathi,
 * Hindi and the rupee sign. Licence: `assets/OFL.txt`. Read once. */
const FONTS = {
  regular: asset('Poppins-Regular.ttf'),
  bold: asset('Poppins-SemiBold.ttf'),
};
const LOGO = asset('hellofit-logo.png');

export const INK = '#161614';
export const MUTED = '#7d766f';
export const ORANGE = '#E33E29';
export const IVORY = '#FFF6EC';
export const LINE = '#eee4da';

export const MARGIN = 48;
const LINE_HEIGHT = 1.5;

export interface TextStyle {
  font?: keyof typeof FONTS;
  size?: number;
  color?: string;
  align?: 'left' | 'right';
}

/** pdfkit keeps the open font on a field its types leave out. */
interface WithFont {
  _font: { font: { hasGlyphForCodePoint(codePoint: number): boolean } };
}

/** An A4 page with a cursor. Text is always drawn as text: nothing passed in
 * is read as markup. */
export class ReceiptCanvas {
  readonly doc: PDFKit.PDFDocument;
  readonly width: number;
  y = MARGIN;

  constructor(title: string) {
    this.doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: { Title: title, Author: 'HelloFit' },
    });
    this.doc.registerFont('regular', FONTS.regular);
    this.doc.registerFont('bold', FONTS.bold);
    this.width = this.doc.page.width - MARGIN * 2;
  }

  /** Starts a new page when `height` does not fit on this one. */
  ensure(height: number): void {
    if (this.y + height <= this.doc.page.height - MARGIN) return;
    this.doc.addPage();
    this.y = MARGIN;
  }

  logo(x: number, y: number, size: number): void {
    this.doc.image(LOGO, x, y, { width: size, height: size });
  }

  /** Wrapped lines, and the height they take. Leaves the font set. */
  layout(text: string, width: number, style: TextStyle = {}) {
    const size = style.size ?? 9.5;
    this.doc.font(style.font ?? 'regular').fontSize(size);

    const { font } = (this.doc as unknown as WithFont)._font;
    const clean = printable(text, (code) => font.hasGlyphForCodePoint(code));
    const lines = wrap(clean, width, (part) => this.measure(part));
    return { lines, height: lines.length * size * LINE_HEIGHT };
  }

  /** Draws at a fixed place and returns the height used. */
  text(
    text: string,
    x: number,
    y: number,
    width: number,
    style: TextStyle = {},
  ): number {
    const { lines, height } = this.layout(text, width, style);
    const step = height / lines.length;
    this.doc.fillColor(style.color ?? INK);

    lines.forEach((line, index) => {
      let at = style.align === 'right' ? x + width - this.measure(line) : x;
      for (const run of scriptRuns(line)) {
        this.doc.text(run, at, y + index * step, { lineBreak: false });
        at += this.doc.widthOfString(run);
      }
    });
    return height;
  }

  band(height: number, color: string): void {
    this.doc.rect(MARGIN, this.y, this.width, height).fill(color);
  }

  rule(): void {
    this.doc
      .moveTo(MARGIN, this.y)
      .lineTo(MARGIN + this.width, this.y)
      .lineWidth(0.7)
      .strokeColor(LINE)
      .stroke();
  }

  finish(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      this.doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      this.doc.on('end', () => resolve(Buffer.concat(chunks)));
      this.doc.on('error', reject);
      this.doc.end();
    });
  }

  private measure(line: string): number {
    return scriptRuns(line).reduce(
      (sum, run) => sum + this.doc.widthOfString(run),
      0,
    );
  }
}
