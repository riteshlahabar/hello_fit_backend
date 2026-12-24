/**
 * Draws the PNG the trainer app's sign box sends, and signs with it. Its own
 * file because three suites now have to sign before they can submit.
 */
import { deflateSync } from 'node:zlib';
import { uploadTo } from './multipart-upload.mjs';

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([head.subarray(4), body])) {
    crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([head, body, tail]);
}

/** A white RGBA page; `isInk(x, y)` says which pixels are dark. */
export function drawPng(isInk, width = 600, height = 300, level = 9) {
  const raw = Buffer.alloc((width * 4 + 1) * height, 255);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      if (!isInk(x, y)) continue;
      raw.fill(20, y * (width * 4 + 1) + 1 + x * 4, y * (width * 4 + 1) + 4 + x * 4);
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
    chunk('IDAT', deflateSync(raw, { level })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A wave across the box, the shape of a quick signature. */
export const signaturePng = () =>
  drawPng(
    (x, y) =>
      x > 100 && x < 460 && Math.abs(y - 150 - 60 * Math.sin(x / 25)) < 5,
  );

/** Signs the current rules. Returns the upload's status and body. */
export async function signRules(s, token, { body, version, ...file } = {}) {
  const rules = await s.call('GET', '/app/instructor/rules', undefined, 200, 'instructor');
  return uploadTo(
    '/app/instructor/rules-signature',
    token,
    { rulesVersion: version ?? rules?.data?.version },
    { filename: 'signature.png', body: body ?? signaturePng(), ...file },
  );
}
