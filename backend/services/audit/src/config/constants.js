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

export const ANALYTICS_RANGES = Object.freeze({
  daily: 1,
  weekly: 7,
  monthly: 30,
});

export const NOTIFICATION_CHANNELS = Object.freeze(['SMS', 'EMAIL', 'WHATSAPP', 'IN_APP']);

export const REPEAT_BREAKDOWN_THRESHOLD = 2;

export const EVENT_QUEUE_NAME = 'firstgear-domain-events';
