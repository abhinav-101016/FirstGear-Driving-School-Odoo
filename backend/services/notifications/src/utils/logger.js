const format = (level, msg, meta) =>
  JSON.stringify({
    ts: new Date().toISOString(),
    service: 'notification-service',
    level,
    msg,
    ...(meta !== undefined ? { meta } : {}),
  });

export const logger = {
  info: (msg, meta) => console.log(format('INFO', msg, meta)),
  warn: (msg, meta) => console.warn(format('WARN', msg, meta)),
  error: (msg, meta) => console.error(format('ERROR', msg, meta)),
  debug: (msg, meta) => {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(format('DEBUG', msg, meta));
    }
  },
};
