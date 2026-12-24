/**
 * What `smoke-trainer-rules-signature` needs before it can assert anything:
 * trainers who have done every step but the signature, and an admin whose role
 * may not open trainers. Kept out of the suite so that file is its assertions.
 */
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as bcrypt from 'bcryptjs';
import { BASE } from './smoke-harness.mjs';

export const STORAGE = resolve(process.env.STORAGE_ROOT ?? 'storage');

const DOCUMENTS = [
  'ID_PROOF',
  'ADDRESS_PROOF',
  'PAN',
  'BANK_DETAILS',
  'YOGA_CERTIFICATION',
  'PERSONAL_TRAINER_CERT',
];

/**
 * A trainer with a full profile, every document verified and the code of
 * conduct accepted, signed in by OTP. The harness's instructor token becomes
 * theirs. `made` collects the mobiles for `removeAll`.
 */
export async function makeApplicant(s, db, made, stage = 'APPLIED') {
  const mobile = s.randomMobile();
  made.push(mobile);
  const user = await db.user.create({
    data: {
      mobile,
      status: 'ACTIVE',
      roles: ['CUSTOMER', 'INSTRUCTOR'],
      instructorProfile: {
        create: {
          name: 'Rules Smoke',
          bio: 'Six years of teaching yoga in customers homes.',
          experienceYears: 6,
          specialisations: ['Yoga'],
          experienceOption: 'PT_UPTO_2Y',
          codeOfConductAt: new Date(),
          onboardingStage: stage,
          kycStatus: 'VERIFIED',
          registeredAt: stage === 'APPLIED' ? null : new Date(),
        },
      },
    },
    include: { instructorProfile: true },
  });
  const id = user.instructorProfile.id;
  await db.document.createMany({
    data: DOCUMENTS.map((docType) => ({
      ownerType: 'INSTRUCTOR',
      ownerId: id,
      docType,
      fileUrl: `instructors/${id}/none/${randomUUID()}.pdf`,
      verifyStatus: 'VERIFIED',
    })),
  });

  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const code = sent?.data?.devCode;
  const login = await s.call('POST', '/auth/otp/verify', { mobile, code }, 200, 'none');
  const token = login?.data?.accessToken ?? '';
  s.setToken('instructor', token);
  return { id, mobile, token };
}

/** Runs `body` with the token of an admin whose role only sees customers. */
export async function withLimitedAdmin(db, body) {
  const stamp = randomUUID().slice(0, 8);
  const password = `Smoke!${randomUUID()}`;
  const permission = await db.permission.findFirstOrThrow({
    where: { module: 'customers', action: 'view' },
  });
  const role = await db.role.create({
    data: {
      name: `Rules Smoke ${stamp}`,
      slug: `rules-smoke-${stamp}`,
      rolePermissions: { create: { permissionId: permission.id } },
    },
  });
  const admin = await db.adminUser.create({
    data: {
      email: `rules-smoke-${stamp}@hellofit.test`,
      name: 'Rules Smoke',
      passwordHash: await bcrypt.hash(password, 10),
      roleId: role.id,
    },
  });
  try {
    const login = await fetch(`${BASE}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: admin.email, password }),
    }).then((r) => r.json());
    return await body(login?.data?.accessToken ?? '');
  } finally {
    await db.refreshToken.deleteMany({ where: { adminUserId: admin.id } });
    await db.adminUser.delete({ where: { id: admin.id } });
    await db.role.delete({ where: { id: role.id } });
  }
}

/** Removes the people a suite made, their documents and their stored files. */
export async function removeAll(db, mobiles) {
  for (const mobile of mobiles) {
    const user = await db.user.findUnique({
      where: { mobile },
      include: { instructorProfile: true },
    });
    if (!user) continue;
    const id = user.instructorProfile?.id;
    if (id) {
      rmSync(join(STORAGE, 'instructors', id), { recursive: true, force: true });
      await db.document.deleteMany({
        where: { ownerType: 'INSTRUCTOR', ownerId: id },
      });
    }
    await db.user.delete({ where: { id: user.id } });
  }
}
