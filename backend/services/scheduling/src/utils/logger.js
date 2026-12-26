const format = (level, msg, meta) => {
  const entry = {
    ts: new Date().toISOString(),
    service: 'scheduling-service',
    level,
    msg,
    ...(meta !== undefined ? { meta } : {}),
  };
  return JSON.stringify(entry);
};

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
