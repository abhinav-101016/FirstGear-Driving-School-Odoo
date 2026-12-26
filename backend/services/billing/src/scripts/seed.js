'use strict';

const { createApp } = require('../app');

async function seed() {
  const app = createApp();
  const packages = await app.billingService.seedDefaultPackages();
  console.log('Seeded FirstGear course packages:');
  for (const pkg of packages) {
    console.log(
      `- ${pkg.code}: ${pkg.name} | school=₹${pkg.schoolFeeInr} | rto=₹${pkg.rtoFeeInr} | gst=₹${pkg.gstAmountInr} | total=₹${pkg.totalInr}`
    );
  }
}

if (require.main === module) {
  seed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { seed };
