/** Band arithmetic on minutes from midnight, for `slot.calculator.ts`. */

export interface TimeBand {
  startMinute: number;
  endMinute: number;
}

/** Merges overlapping or touching bands so gap maths stays simple. */
export function mergeBands(bands: TimeBand[]): TimeBand[] {
  if (bands.length === 0) return [];

  const sorted = [...bands].sort((a, b) => a.startMinute - b.startMinute);
  const merged: TimeBand[] = [{ ...sorted[0] }];

  for (const band of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (band.startMinute <= last.endMinute) {
      last.endMinute = Math.max(last.endMinute, band.endMinute);
    } else {
      merged.push({ ...band });
    }
  }

  return merged;
}

/** Removes the blocked bands from the available bands. */
export function subtractBands(
  available: TimeBand[],
  blocked: TimeBand[],
): TimeBand[] {
  if (blocked.length === 0) return available;

  const blockedMerged = mergeBands(blocked);
  const result: TimeBand[] = [];

  for (const band of available) {
    let segments: TimeBand[] = [{ ...band }];

    for (const block of blockedMerged) {
      const next: TimeBand[] = [];

      for (const segment of segments) {
        // No overlap: keep the segment whole.
        if (
          block.endMinute <= segment.startMinute ||
          block.startMinute >= segment.endMinute
        ) {
          next.push(segment);
          continue;
        }

        // Keep whatever lies before and after the block.
        if (block.startMinute > segment.startMinute) {
          next.push({
            startMinute: segment.startMinute,
            endMinute: block.startMinute,
          });
        }
        if (block.endMinute < segment.endMinute) {
          next.push({
            startMinute: block.endMinute,
            endMinute: segment.endMinute,
          });
        }
      }

      segments = next;
    }

    result.push(...segments);
  }

  return result;
}

/** True when two bands overlap once the break between sessions is applied. */
export function clashesWithBuffer(
  a: TimeBand,
  b: TimeBand,
  bufferMin: number,
): boolean {
  return (
    a.startMinute - bufferMin < b.endMinute &&
    b.startMinute - bufferMin < a.endMinute
  );
}

export const formatMinute = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
