'use strict';

const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  FIELD_STAFF: 'FIELD_STAFF',
  FLEET_STAFF: 'FLEET_STAFF',
  OFFICE_STAFF: 'OFFICE_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  CHILD: 'CHILD',
  SELF: 'SELF',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const SEEDABLE_STAFF_ROLES = Object.freeze([ROLES.FIELD_STAFF, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF]);

const RELATIONSHIPS = Object.freeze(['PARENT', 'FATHER', 'MOTHER', 'GUARDIAN']);

const DOCUMENT_TYPES = Object.freeze([
  'ID_PROOF',
  'ADDRESS_PROOF',
  'PHOTO',
  'DRIVING_LICENCE',
  'LEARNERS_LICENCE',
]);

const LEARNER_REQUIRED_DOC_TYPES = Object.freeze(['ID_PROOF', 'ADDRESS_PROOF']);

const ALLOWED_DOC_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

module.exports = {
  ROLES,
  ALL_ROLES,
  SEEDABLE_STAFF_ROLES,
  RELATIONSHIPS,
  DOCUMENT_TYPES,
  LEARNER_REQUIRED_DOC_TYPES,
  ALLOWED_DOC_MIME_TYPES,
  MAX_DOC_BYTES,
};
