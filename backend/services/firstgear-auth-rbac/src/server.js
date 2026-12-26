'use strict';

const { createApp } = require('./app');

async function main() {
  const app = createApp();

  // Optional dev bootstrap admin from environment variables
  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
    await app.authService.seedAdmin({
      email: process.env.SEED_ADMIN_EMAIL,
      phone: process.env.SEED_ADMIN_PHONE || '+919800000001',
      fullName: process.env.SEED_ADMIN_NAME || 'FirstGear Owner',
      password: process.env.SEED_ADMIN_PASSWORD,
    });
  }

  app.server.listen(app.config.port, () => {
    console.log(`FirstGear Auth & RBAC gateway listening on http://localhost:${app.config.port}`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { main };
