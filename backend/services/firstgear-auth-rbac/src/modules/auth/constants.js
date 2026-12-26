'use strict';

const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  FIELD_STAFF: 'FIELD_STAFF',
  OFFICE_STAFF: 'OFFICE_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  CHILD: 'CHILD',
  SELF: 'SELF',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const SEEDABLE_STAFF_ROLES = Object.freeze([ROLES.FIELD_STAFF, ROLES.OFFICE_STAFF]);

const RELATIONSHIPS = Object.freeze(['PARENT', 'FATHER', 'MOTHER', 'GUARDIAN']);

module.exports = {
  ROLES,
  ALL_ROLES,
  SEEDABLE_STAFF_ROLES,
  RELATIONSHIPS,
};
