import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { UploadedFileLike } from '../instructor-actor';
import { readPng, type PngPixels } from './png-pixels';

/** A drawn line on a small canvas is a few KB; this leaves plenty of room. */
export const MAX_SIGNATURE_BYTES = 300 * 1024;
const MAX_WIDTH = 2000;
const MAX_HEIGHT = 1000;

/** Under this many dark pixels, or this short, it is a dot and not a sign. */
const MIN_INK_PIXELS = 50;
const MIN_INK_SPAN = 20;

/**
 * Everything that can refuse a signature image, judged on the bytes. The
 * file's name and declared type come from the caller, so neither is trusted.
 */
export function assertSignatureImage(
  file: UploadedFileLike | undefined,
): asserts file is UploadedFileLike {
  if (!file) {
    throw refuse(ErrorCode.VALIDATION_FAILED, 'Sign in the box');
  }
  if (file.size > MAX_SIGNATURE_BYTES) {
    throw refuse(
      ErrorCode.DOCUMENT_TOO_LARGE,
      `The signature must be ${MAX_SIGNATURE_BYTES / 1024} KB or smaller`,
    );
  }
  const pixels = readPng(file.buffer, MAX_WIDTH, MAX_HEIGHT);
  if (!pixels) {
    throw refuse(
      ErrorCode.DOCUMENT_TYPE_NOT_ALLOWED,
      'The signature must be a PNG image',
    );
  }
  if (!hasInk(pixels)) {
    throw refuse(
      ErrorCode.VALIDATION_FAILED,
      'The signature is empty. Sign in the box',
    );
  }
}

/** Dark strokes on a light page: not blank, not a dot, not one solid block. */
export function hasInk({ width, height, channels, data }: PngPixels): boolean {
  let ink = 0;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let i = 0; i < width * height; i++) {
    const at = i * channels;
    const alpha = channels === 4 ? data[at + 3] / 255 : 1;
    const grey =
      data[at] * 0.299 + data[at + 1] * 0.587 + data[at + 2] * 0.114;
    // A see-through pixel reads as the white page behind it.
    if (grey * alpha + 255 * (1 - alpha) >= 160) continue;

    const x = i % width;
    const y = Math.floor(i / width);
    ink += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return (
    ink >= MIN_INK_PIXELS &&
    ink <= (width * height) / 2 &&
    Math.max(maxX - minX, maxY - minY) + 1 >= MIN_INK_SPAN
  );
}

const refuse = (code: string, message: string) =>
  new BadRequestException({ code, message });
