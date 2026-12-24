import { describePermissions, missingPermissions } from './role-access.rules';

const p = (module: string, action = 'view') => ({
  id: `${module}:${action}`,
  module,
  action,
});

describe('missingPermissions', () => {
  const admin = {
    isSuperAdmin: false,
    permissions: [p('admins'), p('bookings')],
  };

  it('is empty when every permission is held', () => {
    expect(missingPermissions(admin, [p('bookings')])).toEqual([]);
    expect(missingPermissions(admin, [])).toEqual([]);
  });

  it('names what the admin does not have', () => {
    expect(
      missingPermissions(admin, [p('bookings'), p('earnings')]),
    ).toEqual([p('earnings')]);
  });

  it('tells the same module with another action apart', () => {
    expect(missingPermissions(admin, [p('bookings', 'edit')])).toHaveLength(1);
  });

  it('never stops a super admin, whatever their role lists', () => {
    expect(
      missingPermissions({ isSuperAdmin: true, permissions: [] }, [p('x')]),
    ).toEqual([]);
  });
});

describe('describePermissions', () => {
  it('names up to three', () => {
    expect(describePermissions([p('earnings'), p('audit-logs')])).toBe(
      'earnings view, audit logs view',
    );
  });

  it('counts the rest', () => {
    expect(
      describePermissions([p('a'), p('b'), p('c'), p('d'), p('e')]),
    ).toBe('a view, b view, c view and 2 more');
  });
});
