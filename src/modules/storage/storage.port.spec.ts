import { isPublicKey, isSafeKey } from './storage.port';

const ID = '3f0c9a52-6d1b-4c7e-9a53-1f2e3d4c5b6a';

describe('which keys are served without a signature', () => {
  it('serves what this code writes under public/', () => {
    expect(isPublicKey(`public/instructors/${ID}/photo/${ID}.png`)).toBe(true);
    expect(isPublicKey(`public/cms/home-hero/${ID}.webp`)).toBe(true);
  });

  it('never a private document', () => {
    expect(isPublicKey(`instructors/${ID}/pan/${ID}.pdf`)).toBe(false);
    expect(isSafeKey(`instructors/${ID}/pan/${ID}.pdf`)).toBe(true);
  });

  it.each([
    'public/../instructors/x.pdf',
    'public/a/../../instructors/x.pdf',
    'public/./x.pdf',
    'public//x.pdf',
    'public/..\\instructors\\x.pdf',
    'public/%2e%2e/instructors/x.pdf',
    'public/.. /x.pdf',
    'public/C:/x.pdf',
    'public/x.pdf\0.png',
    'public/',
  ])('refuses %j', (key) => {
    expect(isSafeKey(key)).toBe(false);
    expect(isPublicKey(key)).toBe(false);
  });
});
