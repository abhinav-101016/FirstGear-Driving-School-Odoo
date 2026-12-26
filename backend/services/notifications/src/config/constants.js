export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  OFFICE_STAFF: 'OFFICE_STAFF',
  FIELD_STAFF: 'FIELD_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  LEARNER_CHILD: 'LEARNER_CHILD',
  LEARNER_SELF: 'LEARNER_SELF',
  SYSTEM: 'SYSTEM',
});

export const CHANNELS = Object.freeze(['SMS', 'EMAIL', 'WHATSAPP', 'IN_APP']);
export const PRIORITIES = Object.freeze(['HIGH', 'NORMAL', 'LOW']);
export const NOTIFICATION_STATUSES = Object.freeze([
  'PENDING',
  'PROCESSING',
  'SENT',
  'RETRYING',
  'FAILED',
  'DEAD_LETTER',
  'READ',
]);

export const EVENT_QUEUE_NAME = 'firstgear-notification-events';
