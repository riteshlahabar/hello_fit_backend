import { DEFAULT_COPY } from './default-copy';
import { ALL_EVENT_KEYS, channelsFor, eventDefinition } from './events';
import { render, unknownPlaceholders } from './render';

describe('default copy agrees with the matrix', () => {
  it('has copy for every (event, audience) the matrix routes', () => {
    const gaps: string[] = [];
    for (const key of ALL_EVENT_KEYS) {
      for (const audience of ['CUSTOMER', 'INSTRUCTOR', 'ADMIN'] as const) {
        if (channelsFor(key, audience).length === 0) continue;
        if (!DEFAULT_COPY[key]?.[audience]) gaps.push(`${key}/${audience}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it('has no copy for an audience the matrix does not route', () => {
    const extras: string[] = [];
    for (const [key, byAudience] of Object.entries(DEFAULT_COPY)) {
      for (const audience of Object.keys(byAudience) as Array<
        'CUSTOMER' | 'INSTRUCTOR' | 'ADMIN'
      >) {
        if (channelsFor(key, audience).length === 0) {
          extras.push(`${key}/${audience}`);
        }
      }
    }
    expect(extras).toEqual([]);
  });

  it('references only variables the event declares', () => {
    const bad: string[] = [];
    for (const [key, byAudience] of Object.entries(DEFAULT_COPY)) {
      const declared = eventDefinition(key)?.variables ?? [];
      for (const [audience, copy] of Object.entries(byAudience)) {
        const text = [copy.title ?? '', copy.body, copy.deepLink ?? ''].join(' ');
        const unknown = unknownPlaceholders(text, declared);
        if (unknown.length > 0) bad.push(`${key}/${audience}: ${unknown.join(', ')}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('renders every default body with no placeholders left behind', () => {
    for (const [key, byAudience] of Object.entries(DEFAULT_COPY)) {
      const declared = eventDefinition(key)?.variables ?? [];
      // Supply a value for every declared variable.
      const data = Object.fromEntries(declared.map((v) => [v, 'X']));
      for (const copy of Object.values(byAudience)) {
        const body = render(copy.body, data);
        expect(body.missing).toEqual([]);
        expect(body.text).not.toContain('{{');
      }
    }
  });

  it('keeps bodies short enough to survive as an SMS', () => {
    const tooLong: string[] = [];
    for (const [key, byAudience] of Object.entries(DEFAULT_COPY)) {
      for (const [audience, copy] of Object.entries(byAudience)) {
        // Rendered length with realistic values, not the template length.
        const declared = eventDefinition(key)?.variables ?? [];
        const data = Object.fromEntries(
          declared.map((v) => [v, 'Lakshmi Narayan']),
        );
        const text = render(copy.body, data).text;
        if (text.length > 320) tooLong.push(`${key}/${audience} (${text.length})`);
      }
    }
    expect(tooLong).toEqual([]);
  });
});
