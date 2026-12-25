import {
  placeholdersIn,
  render,
  unknownPlaceholders,
} from './render';

describe('render', () => {
  it('substitutes a placeholder', () => {
    expect(render('Hi {{name}}', { name: 'Asha' }).text).toBe('Hi Asha');
  });

  it('tolerates spaces inside the braces', () => {
    expect(render('Hi {{  name  }}', { name: 'Asha' }).text).toBe('Hi Asha');
  });

  it('substitutes every occurrence', () => {
    expect(render('{{a}}-{{a}}', { a: 'x' }).text).toBe('x-x');
  });

  it('reports a missing variable and renders it empty, not as braces', () => {
    const r = render('Hi {{name}}, your session is {{when}}', { name: 'Asha' });
    expect(r.text).toBe('Hi Asha, your session is ');
    expect(r.missing).toEqual(['when']);
  });

  it('reports a missing variable only once', () => {
    expect(render('{{x}} {{x}}').missing).toEqual(['x']);
  });

  it('treats null as missing, but not empty string or zero', () => {
    expect(render('{{a}}', { a: null }).missing).toEqual(['a']);
    expect(render('{{a}}', { a: '' }).missing).toEqual([]);
    expect(render('{{a}}', { a: 0 }).text).toBe('0');
  });

  it('resolves a dotted path', () => {
    expect(render('{{user.name}}', { user: { name: 'Asha' } }).text).toBe('Asha');
  });

  it('reports a dotted path whose parent is missing', () => {
    expect(render('{{user.name}}', {}).missing).toEqual(['user.name']);
  });

  it('renders a Date as a calendar date, never an ISO instant', () => {
    const text = render('{{d}}', { d: new Date('2026-11-07T18:30:00Z') }).text;
    expect(text).toBe('2026-11-07');
  });

  it('leaves text with no placeholders untouched', () => {
    expect(render('Plain text.').text).toBe('Plain text.');
  });

  it('ignores a single brace pair', () => {
    expect(render('{name}', { name: 'x' }).text).toBe('{name}');
  });
});

describe('placeholdersIn', () => {
  it('lists each placeholder once, in order', () => {
    expect(placeholdersIn('{{b}} {{a}} {{b}}')).toEqual(['b', 'a']);
  });

  it('is empty for plain text', () => {
    expect(placeholdersIn('nothing here')).toEqual([]);
  });
});

describe('unknownPlaceholders', () => {
  it('passes a template using only declared variables', () => {
    expect(unknownPlaceholders('{{a}} {{b}}', ['a', 'b'])).toEqual([]);
  });

  it('catches copy referencing a variable the event never emits', () => {
    expect(unknownPlaceholders('{{a}} {{nope}}', ['a'])).toEqual(['nope']);
  });

  it('allows a dotted path whose root is declared', () => {
    expect(unknownPlaceholders('{{user.name}}', ['user'])).toEqual([]);
  });
});
