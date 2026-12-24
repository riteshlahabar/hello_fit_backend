import { printable, scriptRuns, wrap } from './receipt-text';

/** One unit per character, so a width is a character count. */
const chars = (text: string) => Array.from(text).length;
const all = () => true;

describe('scriptRuns', () => {
  it('splits English from Marathi inside one word', () => {
    expect(scriptRuns('Dr.अनिता Patil')).toEqual(['Dr.', 'अनिता', ' Patil']);
  });

  it('keeps a joiner with the Marathi around it', () => {
    expect(scriptRuns('र्‍या')).toEqual(['र्‍या']);
  });
});

describe('printable', () => {
  it('drops what the font has no letter for and tidies the gap', () => {
    const noEmoji = (code: number) => code < 0x1f000;
    expect(printable('Yoga 🧘 class', noEmoji)).toBe('Yoga class');
    expect(printable('🧘', noEmoji)).toBe('-');
  });

  it('turns line breaks and direction marks into spaces', () => {
    expect(printable('A\nB\u202eC', all)).toBe('A B C');
  });

  it('leaves markup as the text it is', () => {
    expect(printable('<b>Asha</b> & (co)', all)).toBe('<b>Asha</b> & (co)');
  });
});

describe('wrap', () => {
  it('breaks between words', () => {
    expect(wrap('one two three', 7, chars)).toEqual(['one two', 'three']);
  });

  it('breaks a word too long for the line', () => {
    expect(wrap('a bbbbbbbb c', 5, chars)).toEqual(['a', 'bbbbb', 'bbb c']);
  });

  it('never parts a Marathi letter from its vowel sign', () => {
    const lines = wrap('कीकीकीकी', 3, chars);
    expect(lines).toEqual(['की', 'की', 'की', 'की']);
  });

  it('gives one line for nothing', () => {
    expect(wrap('', 5, chars)).toEqual(['']);
  });
});
