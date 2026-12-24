import { importSummary, planImport, sameText } from './import-plan';

interface Row {
  row: number;
  text: string;
  order?: number;
}
interface Stored {
  id: string;
  text: string;
  order: number;
}

const plan = (rows: Row[], existing: Stored[]) =>
  planImport(rows, existing, {
    field: 'question',
    rowKey: (r) => sameText(r.text),
    existingKey: (e) => sameText(e.text),
    unchanged: (e, r) =>
      e.text === r.text && (r.order === undefined || r.order === e.order),
  });

const stored = (id: string, text: string, order: number) => ({ id, text, order });

describe('planImport', () => {
  it('skips everything when an export comes straight back', () => {
    const result = plan(
      [
        { row: 2, text: 'A?', order: 1 },
        { row: 3, text: 'B?', order: 2 },
      ],
      [stored('a', 'A?', 1), stored('b', 'B?', 2)],
    );
    expect(result).toEqual({ add: [], update: [], skipped: 2, repeats: [] });
  });

  it('updates a changed row and adds a new one', () => {
    const result = plan(
      [
        { row: 2, text: 'a?  ', order: 9 },
        { row: 3, text: 'New?' },
      ],
      [stored('a', 'A?', 1)],
    );
    expect(result.update.map((u) => u.existing.id)).toEqual(['a']);
    expect(result.add.map((r) => r.row)).toEqual([3]);
  });

  it('pairs a list that already holds duplicates one to one', () => {
    const twice = [stored('a1', 'A?', 1), stored('a2', 'A?', 5)];
    expect(
      plan(
        [
          { row: 2, text: 'A?', order: 5 },
          { row: 3, text: 'A?', order: 1 },
        ],
        twice,
      ),
    ).toEqual({ add: [], update: [], skipped: 2, repeats: [] });

    const moved = plan(
      [
        { row: 2, text: 'A?', order: 7 },
        { row: 3, text: 'A?', order: 1 },
      ],
      twice,
    );
    expect(moved.skipped).toBe(1);
    expect(moved.update[0].existing.id).toBe('a2');
  });

  it('refuses a question the file itself repeats, naming the first row', () => {
    const fresh = plan(
      [
        { row: 2, text: 'A?' },
        { row: 4, text: ' a? ' },
      ],
      [],
    );
    expect(fresh.add).toHaveLength(1);
    expect(fresh.repeats).toEqual([
      { row: 4, field: 'question', message: 'The same question is already in row 2' },
    ]);
    expect(
      plan(
        [
          { row: 2, text: 'A?', order: 1 },
          { row: 3, text: 'A?', order: 8 },
        ],
        [stored('a', 'A?', 1)],
      ).repeats,
    ).toHaveLength(1);
  });
});

describe('importSummary', () => {
  it('says what happened to the rows', () => {
    expect(importSummary({ added: 2, updated: 0, skipped: 3 })).toBe(
      '2 added, 0 updated, 3 skipped (no change)',
    );
    expect(importSummary({ added: 1, updated: 0, skipped: 0 })).toBe(
      '1 added, 0 updated, 0 skipped',
    );
  });
});
