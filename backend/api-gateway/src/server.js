'use strict';

const { createGatewayApp } = require('./gateway');

const { server, config } = createGatewayApp();

server.listen(config.port, () => {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      service: 'firstgear-api-gateway',
      msg: `API Gateway listening on http://localhost:${config.port}`,
      services: config.services,
    })
  );
});

const shutdown = (signal) => {
  console.log(JSON.stringify({ ts: new Date().toISOString(), service: 'firstgear-api-gateway', msg: `Received ${signal}, shutting down...` }));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
