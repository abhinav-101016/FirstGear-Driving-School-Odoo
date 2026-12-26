'use strict';

const { createApp } = require('../app');
const { ROLES } = require('../modules/auth/constants');

async function seed() {
  const app = createApp();
  const admin = await app.authService.seedAdmin({
    email: process.env.SEED_ADMIN_EMAIL || 'admin@firstgear.in',
    phone: process.env.SEED_ADMIN_PHONE || '+919800000001',
    fullName: process.env.SEED_ADMIN_NAME || 'FirstGear Owner',
    password: process.env.SEED_ADMIN_PASSWORD || 'ChangeMe@2026!',
  });

  const fieldStaff = await app.authService.seedStaff({
    actor: { userId: admin.id, role: ROLES.ADMIN },
    role: ROLES.FIELD_STAFF,
    email: 'field@firstgear.in',
    phone: '+919800000002',
    fullName: 'Vikram Deshmukh (Field Staff)',
  });

  const officeStaff = await app.authService.seedStaff({
    actor: { userId: admin.id, role: ROLES.ADMIN },
    role: ROLES.OFFICE_STAFF,
    email: 'office@firstgear.in',
    phone: '+919800000003',
    fullName: 'Priya Kulkarni (Office Staff)',
  });

  await app.eventBus.flush();

  console.log('Seeded accounts:');
  console.log({
    admin: { loginId: admin.loginId, email: admin.email, role: admin.role },
    fieldStaff: { loginId: fieldStaff.user.loginId, email: fieldStaff.user.email, role: fieldStaff.user.role },
    officeStaff: { loginId: officeStaff.user.loginId, email: officeStaff.user.email, role: officeStaff.user.role },
  });
}

if (require.main === module) {
  seed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { seed };
