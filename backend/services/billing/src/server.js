'use strict';

const { createApp } = require('./app');

async function main() {
  const app = createApp();
  await app.billingService.seedDefaultPackages();
  app.server.listen(app.config.port, () => {
    console.log(`FirstGear Billing service listening on http://localhost:${app.config.port}`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start billing service:', err);
    process.exit(1);
  });
}

module.exports = { main };
