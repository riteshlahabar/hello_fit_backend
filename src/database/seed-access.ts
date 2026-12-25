/** The RBAC matrix and the super admin. Called from `seed.ts`; see `npm run db:seed`. */
import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '../generated/prisma/client';

/** Admin sidebar groups (spec 5.2) — the module half of each permission. */
const MODULES = [
  'dashboard',
  'bookings',
  'customers',
  'instructors',
  'catalog',
  'scheduling',
  'reviews',
  'finance',
  'memberships',
  'cms',
  'support',
  'marketing',
  'reports',
  'masters',
  // Admin accounts, roles and permissions. Super Admin only by default —
  // creating an admin is creating a way into every customer record.
  'admins',
] as const;

const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;

/** Deleting an account or a booking is Super Admin only (client, 16-12-2026). */
const SUPER_ADMIN_ONLY = [
  { module: 'customers', action: 'delete' },
  { module: 'instructors', action: 'delete' },
  { module: 'bookings', action: 'delete' },
];

/** Role to module mapping from spec 5.8. */
const ROLES: Array<{
  name: string;
  slug: string;
  description: string;
  modules: 'ALL' | Array<(typeof MODULES)[number]>;
  /** Actions this role gets on its modules; defaults to all. */
  actions?: Array<(typeof ACTIONS)[number]>;
}> = [
  {
    name: 'Super Admin',
    slug: 'super-admin',
    description: 'Full control over configuration, roles, pricing and all modules.',
    modules: 'ALL',
  },
  {
    name: 'Operations Manager',
    slug: 'operations-manager',
    description:
      'Daily booking board, assignment queue, reschedules, cancellations, escalations.',
    modules: ['dashboard', 'bookings', 'customers', 'instructors', 'scheduling', 'support', 'reports'],
  },
  {
    name: 'Teacher Manager',
    slug: 'teacher-manager',
    description:
      'Teacher recruitment, document verification, rate cards, leave approval, performance.',
    modules: ['dashboard', 'instructors', 'scheduling', 'reviews', 'reports'],
  },
  {
    name: 'Accounts',
    slug: 'accounts',
    description:
      'Transactions, invoices, refunds, commission, payouts, GST and reconciliation.',
    modules: ['dashboard', 'finance', 'memberships', 'reports'],
  },
  {
    name: 'Support Agent',
    slug: 'support-agent',
    description: 'Tickets, chat queue, disputes, SOS alerts, review moderation requests.',
    modules: ['dashboard', 'bookings', 'customers', 'support', 'reviews'],
    actions: ['view', 'create', 'edit'],
  },
  {
    name: 'Content Editor',
    slug: 'content-editor',
    description: 'Banners, workout plans, blogs, FAQs, static pages, notification templates.',
    modules: ['dashboard', 'cms', 'marketing'],
    actions: ['view', 'create', 'edit', 'delete'],
  },
];

export async function seedPermissions(prisma: PrismaClient) {
  for (const module of MODULES) {
    for (const action of ACTIONS) {
      await prisma.permission.upsert({
        where: { module_action: { module, action } },
        create: { module, action, description: `${action} ${module}` },
        update: {},
      });
    }
  }
  const count = await prisma.permission.count();
  console.log(`  permissions: ${count}`);
}

export async function seedRoles(prisma: PrismaClient) {
  for (const definition of ROLES) {
    const role = await prisma.role.upsert({
      where: { slug: definition.slug },
      create: {
        name: definition.name,
        slug: definition.slug,
        description: definition.description,
        isSystem: true,
      },
      update: { name: definition.name, description: definition.description },
    });

    const modules =
      definition.modules === 'ALL' ? [...MODULES] : definition.modules;
    const actions = definition.actions ?? [...ACTIONS];

    const permissions = await prisma.permission.findMany({
      where: {
        module: { in: modules },
        action: { in: actions },
        ...(definition.modules === 'ALL' ? {} : { NOT: SUPER_ADMIN_ONLY }),
      },
      select: { id: true },
    });

    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }

    console.log(`  role ${definition.slug}: ${permissions.length} permissions`);
  }
}

export async function seedSuperAdmin(prisma: PrismaClient) {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@hellofit.local';
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    console.log(
      '  super admin: SKIPPED — set SEED_ADMIN_PASSWORD to create one',
    );
    return;
  }

  const role = await prisma.role.findUniqueOrThrow({
    where: { slug: 'super-admin' },
  });

  await prisma.adminUser.upsert({
    where: { email },
    create: {
      email,
      name: 'Super Admin',
      passwordHash: await bcrypt.hash(password, 12),
      roleId: role.id,
    },
    // Never silently reset an existing admin password.
    update: { roleId: role.id },
  });

  console.log(`  super admin: ${email}`);
}
