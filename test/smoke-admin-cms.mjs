/**
 * Smoke test for the home banner — PDF 6.11 Content Management, the one
 * content block the client named (02-12-2026).
 *
 * Proves the three things a green build cannot: the Prisma queries run, a
 * replace really clears a field the administrator emptied, and the uploaded
 * image comes back as a URL the website can put in an `<img>`.
 *
 * Leaves the row on the default copy — the last call is the reset.
 *
 *   npm run build && node -r dotenv/config dist/main.js &
 *   npm run smoke:admin-cms
 */
import { readFileSync } from 'node:fs';
import { smoke } from './smoke-harness.mjs';
import { uploadTo, PNG } from './multipart-upload.mjs';

const s = smoke();

const DDMMYYYY_HHMMSS = /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/;

/** A complete, valid body. Overrides let one assertion change one field. */
const body = (overrides = {}) => ({
  subTitle: 'Smoke sub title',
  titleLine1: 'Smoke line one.',
  titleLine2: 'Smoke line two.',
  titleHighlight: 'Smoke highlight.',
  description: 'A description long enough to pass the ten-character floor.',
  primaryLabel: 'Find your trainer',
  primaryHref: '/find-a-trainer',
  secondaryLabel: 'Explore services',
  secondaryHref: '#categories',
  reviewText: 'Smoke review line',
  reviewStars: 4,
  sideSubTitle: 'Smoke side kicker',
  sideTitleLine1: 'Side one.',
  sideTitleLine2: 'Side two.',
  sideDescription: 'Smoke side description.',
  isActive: true,
  ...overrides,
});

s.section('public read — anonymous, this is a home page');

const open = await s.call('GET', '/content/home-banner', undefined, 200, 'none');
s.check('subTitle is a string', typeof open?.data?.subTitle, 'string');
s.check('titleLine1 is a string', typeof open?.data?.titleLine1, 'string');
s.check('description is a string', typeof open?.data?.description, 'string');
s.check('reviewStars is a number', typeof open?.data?.reviewStars, 'number');
s.check('isActive is a boolean', typeof open?.data?.isActive, 'boolean');
s.check('imageKey never leaves the server', open?.data?.imageKey, undefined);
s.check(
  'updatedAt is dd-mm-yyyy HH:mm:ss',
  DDMMYYYY_HHMMSS.test(open?.data?.updatedAt ?? ''),
  true,
);

await s.noToken('GET', '/admin/content/home-banner');

await s.withAdmin(async () => {
  s.section('save — a replace, not a patch');

  const saved = await s.call('PUT', '/admin/content/home-banner', body());
  s.check('subTitle saved', saved?.data?.subTitle, 'Smoke sub title');
  s.check('highlight saved', saved?.data?.titleHighlight, 'Smoke highlight.');
  s.check('stars saved', saved?.data?.reviewStars, 4);
  s.check('the editor is named', typeof saved?.data?.updatedByName, 'string');

  // An optional field left out means the administrator cleared it. A merge
  // here would keep publishing a line they had just deleted.
  const cleared = await s.call(
    'PUT',
    '/admin/content/home-banner',
    body({ titleLine2: '', titleHighlight: undefined, sideDescription: '' }),
  );
  s.check('an emptied line clears', cleared?.data?.titleLine2, null);
  s.check('an omitted line clears', cleared?.data?.titleHighlight, null);
  s.check('an emptied side line clears', cleared?.data?.sideDescription, null);

  // The website reads the same record through its own public route.
  const echoed = await s.call(
    'GET',
    '/content/home-banner',
    undefined,
    200,
    'none',
  );
  s.check('the public read sees the edit', echoed?.data?.subTitle, 'Smoke sub title');

  s.section('validation — the message names the field');

  const missing = await s.call(
    'PUT',
    '/admin/content/home-banner',
    body({ subTitle: '' }),
    400,
  );
  s.check(
    'an empty sub title is refused by name',
    JSON.stringify(missing).includes('Sub title is required'),
    true,
  );

  for (const bad of [
    { titleLine1: '' },
    { description: 'short' },
    { subTitle: 'x'.repeat(61) },
    { reviewStars: 9 },
    { reviewStars: 0 },
    { secondaryHref: 'not a link' },
  ]) {
    await s.call('PUT', '/admin/content/home-banner', body(bad), 400);
  }

  // The leading character is the guard that keeps `javascript:` out of an
  // href the website renders.
  const scripted = await s.call(
    'PUT',
    '/admin/content/home-banner',
    body({ primaryHref: 'javascript:alert(1)' }),
    400,
  );
  s.check(
    'a javascript: link is refused',
    JSON.stringify(scripted).includes('Button 1 link is invalid'),
    true,
  );
  // The three shapes the design actually uses are all accepted.
  for (const href of ['/packages', '#trainers', 'https://hellofit.in']) {
    await s.call('PUT', '/admin/content/home-banner', body({ primaryHref: href }));
  }

  s.section('image — upload, serve, replace, remove');

  const token = s.getToken('admin');
  const up = await uploadTo('/admin/content/home-banner/image', token, {}, {
    filename: 'banner.png',
    body: PNG,
    type: 'image/png',
  });
  s.check('upload accepted', up.status, 200);
  const imageUrl = up.json?.data?.imageUrl ?? '';
  s.check(
    'the URL is public, unsigned and under cms/',
    /\/files\/public\/cms\/home-hero\/[0-9a-f-]{36}\.png$/.test(imageUrl),
    true,
  );

  // And the bytes really come back — an unsigned key means no `sig` query.
  const fetched = await fetch(imageUrl);
  s.check('the image is served', fetched.status, 200);
  s.check('as a PNG', fetched.headers.get('content-type'), 'image/png');

  const wrongType = await uploadTo('/admin/content/home-banner/image', token, {}, {
    filename: 'scan.pdf',
    body: PNG,
    type: 'application/pdf',
  });
  s.check('a PDF is refused', wrongType.status, 400);
  s.check(
    'and says what is allowed',
    JSON.stringify(wrongType.json).includes('JPG, PNG or WEBP'),
    true,
  );

  const noFile = await uploadTo('/admin/content/home-banner/image', token, {}, {
    body: null,
  });
  s.check('an empty upload is refused', noFile.status, 400);

  const removed = await s.call('DELETE', '/admin/content/home-banner/image');
  s.check('the image clears', removed?.data?.imageUrl, null);

  s.section('reset — back to the copy the site shipped with');

  const reset = await s.call('POST', '/admin/content/home-banner/reset');
  s.check('copy is the default', reset?.data?.subTitle, 'Fitness that fits your life');
  s.check('and so is the highlight', reset?.data?.titleHighlight, 'Your HelloFit.');
  s.check('stars are back to five', reset?.data?.reviewStars, 5);
});

s.section('the website fallback must not drift from the seed');

// `src/data/home.ts` holds the copy the site renders when the API is down.
// Two files, one wording — this is the only thing that notices when they part.
try {
  const mirror = readFileSync(
    new URL('../../hellofit_customer_web/src/data/home.ts', import.meta.url),
    'utf8',
  );
  for (const line of ['Fitness that fits your life', 'Your HelloFit.', 'Move better.']) {
    s.check(`the site's fallback still says "${line}"`, mirror.includes(line), true);
  }
} catch {
  console.log('note: hellofit_customer_web not beside the API — mirror not checked');
}

s.done();
