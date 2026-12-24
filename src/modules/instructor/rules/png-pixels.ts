import { inflateSync } from 'node:zlib';

/** 8-bit RGB or RGBA pixels, rows top to bottom with no padding. */
export interface PngPixels {
  width: number;
  height: number;
  channels: 3 | 4;
  data: Buffer;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/**
 * Reads a PNG down to its pixels, or returns null for anything that is not one.
 *
 * Deliberately narrow: 8-bit RGB / RGBA, not interlaced, which is what the
 * app's own sign box writes. Everything the bytes claim is checked against the
 * bytes themselves, and `maxOutputLength` stops a small file that inflates
 * into a huge one.
 */
export function readPng(
  file: Buffer,
  maxWidth: number,
  maxHeight: number,
): PngPixels | null {
  if (file.length < 57 || !file.subarray(0, 8).equals(SIGNATURE)) return null;

  let width = 0;
  let height = 0;
  let channels: 3 | 4 = 4;
  const parts: Buffer[] = [];

  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const end = at + 12 + length;
    if (end > file.length) return null;
    const body = file.subarray(at + 8, at + 8 + length);

    if (at === 8) {
      if (type !== 'IHDR' || length !== 13) return null;
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (width < 1 || height < 1) return null;
      if (width > maxWidth || height > maxHeight) return null;
      // 8 bits, colour type 2 (RGB) or 6 (RGBA), and no interlacing.
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6)) return null;
      if (body[10] !== 0 || body[11] !== 0 || body[12] !== 0) return null;
      channels = body[9] === 2 ? 3 : 4;
    } else if (type === 'IDAT') {
      parts.push(body);
    } else if (type === 'IEND') {
      // Nothing may follow: extra bytes are how a second file hides in here.
      if (end !== file.length) return null;
      const data = unpack(Buffer.concat(parts), width, height, channels);
      return data && { width, height, channels, data };
    }
    at = end;
  }
  return null;
}

/** Inflates the image data and undoes the per-row filters. */
function unpack(
  packed: Buffer,
  width: number,
  height: number,
  bpp: number,
): Buffer | null {
  const stride = width * bpp;
  const expected = (stride + 1) * height;
  let raw: Buffer;
  try {
    raw = inflateSync(packed, { maxOutputLength: expected });
  } catch {
    return null;
  }
  if (raw.length !== expected) return null;

  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) return null;
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= bpp ? out[at - bpp] : 0;
      const up = y > 0 ? out[at - stride] : 0;
      const upLeft = y > 0 && x >= bpp ? out[at - stride - bpp] : 0;
      const add =
        filter === 0
          ? 0
          : filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? (left + up) >> 1
                : paeth(left, up, upLeft);
      out[at] = (raw[y * (stride + 1) + 1 + x] + add) & 0xff;
    }
  }
  return out;
}

function paeth(left: number, up: number, upLeft: number): number {
  const guess = left + up - upLeft;
  const dl = Math.abs(guess - left);
  const du = Math.abs(guess - up);
  const dul = Math.abs(guess - upLeft);
  if (dl <= du && dl <= dul) return left;
  return du <= dul ? up : upLeft;
}
