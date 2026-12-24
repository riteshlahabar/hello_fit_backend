import { deflateSync } from 'node:zlib';
import {
  assertSignatureImage,
  MAX_SIGNATURE_BYTES,
} from './signature-image';
import { withSignature, SIGN_RULES_REASON } from './rules-signature.gate';
import { RULES } from './rules-text';

const chunk = (type: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body, Buffer.alloc(4)]);
};

function png(
  isInk: (x: number, y: number) => boolean,
  { width = 200, height = 100, alpha = 255 } = {},
) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height, 255);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x++) {
      const at = y * stride + 1 + x * 4;
      if (isInk(x, y)) raw.fill(20, at, at + 3);
      else raw[at + 3] = alpha;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const file = (buffer: Buffer) => ({
  originalname: 'signature.png',
  mimetype: 'image/png',
  size: buffer.length,
  buffer,
});
const check = (buffer: Buffer) => () => assertSignatureImage(file(buffer));
const line = (x: number, y: number) => x > 20 && x < 150 && y > 48 && y < 52;

describe('assertSignatureImage', () => {
  it('takes a drawn line, on a white or a see-through page', () => {
    expect(check(png(line))).not.toThrow();
    expect(check(png(line, { alpha: 0 }))).not.toThrow();
  });

  it('refuses a missing file, a blank page, a dot and a solid block', () => {
    expect(() => assertSignatureImage(undefined)).toThrow('Sign in the box');
    expect(check(png(() => false))).toThrow('empty');
    expect(check(png((x, y) => x < 10 && y < 10))).toThrow('empty');
    expect(check(png(() => true))).toThrow('empty');
  });

  it('judges the bytes, not the name', () => {
    const real = png(line);
    expect(check(Buffer.from('%PDF-1.7 '.repeat(20)))).toThrow('PNG');
    expect(check(real.subarray(0, real.length - 20))).toThrow('PNG');
    expect(check(Buffer.concat([real, Buffer.from('<script>')]))).toThrow('PNG');
  });

  it('refuses a size that would not fit, by bytes or by pixels', () => {
    expect(check(Buffer.alloc(MAX_SIGNATURE_BYTES + 1))).toThrow('smaller');
    expect(check(png(line, { width: 2001, height: 20 }))).toThrow('PNG');
  });

  it('refuses data that inflates past what the header promises', () => {
    const lying = png(line);
    lying.writeUInt32BE(10, 20); // IHDR height
    expect(check(lying)).toThrow('PNG');
  });
});

describe('the submit gate', () => {
  it('adds one reason, after the others, only when unsigned', () => {
    const gate = { ok: false, reasons: ['Accept the code of conduct'] };
    expect(withSignature(gate, true)).toBe(gate);
    expect(withSignature(gate, false)).toEqual({
      ok: false,
      reasons: ['Accept the code of conduct', SIGN_RULES_REASON],
    });
    expect(withSignature({ ok: true, reasons: [] }, false).ok).toBe(false);
  });
});

it('the rules version fits its column', () => {
  expect(RULES.version.length).toBeGreaterThan(0);
  expect(RULES.version.length).toBeLessThanOrEqual(40);
});
