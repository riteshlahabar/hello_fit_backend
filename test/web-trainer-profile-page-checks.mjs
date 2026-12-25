/** The rendered profile page, without and with a photo, for `smoke-web-trainer-profile.mjs`. */

export async function checkProfilePage(s, { get, status, provider, detail }) {
  s.section('the profile renders that provider');

  const page = await get(`/trainer-profile?id=${provider.id}`);

  /**
   * **`length > 1000` is not "served".** Next's own error page is ~19 KB, so a
   * 500 sailed past that check on 21-11-2026 while the page was completely
   * broken — a server component had passed a *function* prop to a client
   * component (`Functions cannot be passed directly to Client Components`),
   * which `tsc`, `eslint` and `next build` all miss because this route is
   * dynamic and never rendered at build time. The status and the error-page
   * marker are what actually prove it rendered.
   */
  s.check('page status is 200', await status(`/trainer-profile?id=${provider.id}`), 200);
  s.check('not Next\'s error page', page.includes('__next_error__'), false);
  s.check('page served', page.length > 1000, true);
  s.check('keeps its scope', page.includes('data-hf-page="trainer-profile"'), true);
  s.check('real name on the page', page.includes(provider.name), true);
  s.check('breadcrumb names them', page.includes(`<span>${provider.name}</span>`), true);
  s.check('verified badge, not "Sample profile"', page.includes('Verified'), true);
  s.check('services band kept for #services', page.includes('id="services"'), true);
  s.check('all four tabs', page.includes('id="tab-reviews"'), true);

  for (const service of detail.data.services) {
    s.check(`service "${service.name}" listed`, page.includes(service.name), true);
    s.check(
      `service ${service.name} links to booking`,
      page.includes(`service=${service.id}`),
      true,
    );
  }

  for (const area of detail.data.areas) {
    s.check(`area ${area.name} listed`, page.includes(area.name), true);
  }

  s.section('the invented person is gone');

  for (const fake of [
    'Sneha Patil',
    'Sample profile',
    '120 sample reviews',
    '320+',
    'Based on 120',
    'sample reviews',
    'illustrative for this prototype',
    'Priya S.',
    'Anjali K.',
    'Sample review',
    'demonstration options',
    '↗ Share',
  ]) {
    s.check(`no "${fake}"`, page.includes(fake), false);
  }

  s.section('the sixteen fake day and time buttons are gone');

  for (const fake of [
    'class="day selected"',
    'class="day"',
    'time-slots',
    '9:00 AM',
    '11:00 AM',
    '5:30 PM',
    'Continue with selected time',
    'Sample availability',
    'Available sample times',
  ]) {
    s.check(`no "${fake}"`, page.includes(fake), false);
  }

  s.check('availability tab kept', page.includes('id="tab-availability"'), true);
  s.check('and says where instead', page.includes('Areas served'), true);

  s.section('every book button points somewhere real');

  s.check(
    'book link carries the trainer',
    page.includes(`/booking?trainer=${provider.id}`),
    true,
  );
  s.check('Book a Session kept', page.includes('Book a Session'), true);
  s.check('Check Availability kept', page.includes('Check Availability'), true);
  s.check('Select kept', page.includes('>Select<'), true);
  s.check('Choose this service kept', page.includes('Choose this service'), true);
}

export async function checkProfilePhoto(s, { get, status, provider }) {
  s.section('a provider WITH a photo — the path no fixture ever took');

  /**
   * **Why this section exists.** Every fixture provider is created without a
   * photo, so nothing in any suite ever rendered the image branch. On the review
   * VPS the one provider who *had* uploaded a photo made the profile 500 and the
   * search card blank, and no test anywhere could have caught it.
   *
   * Two things are asserted, and the first is the one that matters: the URL the
   * page serves must be **same-origin**. The API stores an absolute link built
   * from `PUBLIC_BASE_URL` at upload time, which on the VPS was
   * `http://localhost:4000/...` — a URL that resolves to the *visitor's own
   * machine*. A smoke test that merely fetched the stored URL would pass, since
   * on the server loopback is real; only the rendered `src` tells the truth.
   */
  const photoPath = `/api/v1/files/public/instructors/${provider.id}/photo/smoke-${Date.now()}.jpg`;

  await s.cleanup((db) =>
    db.instructorProfile.update({
      where: { id: provider.id },
      // Deliberately the broken shape the VPS stores, so the assertion proves
      // the rewrite rather than a URL that was already fine.
      data: { photoUrl: `http://localhost:4000${photoPath}` },
    }),
  );

  const withPhoto = await get(`/trainer-profile?id=${provider.id}`);

  s.check('still 200 with a photo', await status(`/trainer-profile?id=${provider.id}`), 200);
  s.check('not Next\'s error page', withPhoto.includes('__next_error__'), false);
  s.check('the photo is served same-origin', withPhoto.includes(`src="${photoPath}"`), true);
  s.check('no loopback host reaches the browser', /src="http:\/\/(localhost|127\.0\.0\.1)/.test(withPhoto), false);
  s.check(
    'and not through the image optimizer, which cannot reach the API',
    withPhoto.includes('/_next/image?url=%2Fapi%2Fv1%2Ffiles'),
    false,
  );

  const cards = await get('/find-a-trainer');
  s.check('the search card serves it the same way', cards.includes(`src="${photoPath}"`), true);

  await s.cleanup((db) =>
    db.instructorProfile.update({ where: { id: provider.id }, data: { photoUrl: null } }),
  );
}
