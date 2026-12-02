import {
  REGISTERED_INSTRUCTOR,
  isRegistered,
  registrationView,
} from './registration';

/**
 * One definition of "registered", so the admin list, the counts, the session
 * and the trainer app cannot disagree (client, 02-12-2026).
 */
describe('registration', () => {
  it('is false for an applicant who only verified an OTP', () => {
    expect(isRegistered({})).toBe(false);
    expect(isRegistered({ registeredAt: null })).toBe(false);
  });

  it('is true once the wizard stamped a date', () => {
    expect(isRegistered({ registeredAt: new Date() })).toBe(true);
  });

  it('reports the date as dd-mm-yyyy HH:mm:ss, never ISO', () => {
    const view = registrationView({
      registeredAt: new Date('2026-12-02T10:45:09+05:30'),
    });

    expect(view.registered).toBe(true);
    expect(view.registeredAt).toBe('02-12-2026 10:45:09');
  });

  it('reports null rather than a placeholder date when unregistered', () => {
    expect(registrationView({})).toEqual({
      registered: false,
      registeredAt: null,
    });
  });

  it('filters a Prisma where to the rows that finished registration', () => {
    expect(REGISTERED_INSTRUCTOR).toEqual({ registeredAt: { not: null } });
  });
});
