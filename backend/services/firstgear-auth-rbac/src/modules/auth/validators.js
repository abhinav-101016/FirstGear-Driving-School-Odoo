'use strict';

const { BadRequestError } = require('../../utils/errors');
const { RELATIONSHIPS, SEEDABLE_STAFF_ROLES } = require('./constants');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[1-9]\d{9,14}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeEmail(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new BadRequestError('Email must be a string', 'INVALID_EMAIL');
  }
  const normalized = value.trim().toLowerCase();
  if (!EMAIL_RE.test(normalized) || normalized.length > 254) {
    throw new BadRequestError('Invalid email address format', 'INVALID_EMAIL');
  }
  return normalized;
}

function normalizePhone(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new BadRequestError('Phone must be a string', 'INVALID_PHONE');
  }
  // Strip spaces, dashes, and parentheses while preserving optional leading +
  const cleaned = value.trim().replace(/[\s\-()]/g, '');
  if (!PHONE_RE.test(cleaned)) {
    throw new BadRequestError('Invalid phone number format (expected 10-15 digits)', 'INVALID_PHONE');
  }
  return cleaned;
}

function normalizeFullName(value, label = 'Full name') {
  if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 120) {
    throw new BadRequestError(`${label} must be between 2 and 120 characters`, 'INVALID_NAME');
  }
  return value.trim();
}

function normalizeLoginId(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim();
}

function validatePasswordStrength(password, label = 'Password') {
  if (typeof password !== 'string') {
    throw new BadRequestError(`${label} is required`, 'WEAK_PASSWORD');
  }
  if (password.length < 8) {
    throw new BadRequestError(`${label} must be at least 8 characters long`, 'WEAK_PASSWORD');
  }
  if (password.length > 128) {
    throw new BadRequestError(`${label} must not exceed 128 characters`, 'WEAK_PASSWORD');
  }
  if (!/[A-Z]/.test(password)) {
    throw new BadRequestError(`${label} must include at least one uppercase letter`, 'WEAK_PASSWORD');
  }
  if (!/[a-z]/.test(password)) {
    throw new BadRequestError(`${label} must include at least one lowercase letter`, 'WEAK_PASSWORD');
  }
  if (!/[0-9]/.test(password)) {
    throw new BadRequestError(`${label} must include at least one digit`, 'WEAK_PASSWORD');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    throw new BadRequestError(`${label} must include at least one special character`, 'WEAK_PASSWORD');
  }
  return password;
}

function requireContact(email, phone, label = 'Account') {
  if (!email && !phone) {
    throw new BadRequestError(`${label} requires either an email or a phone number`, 'CONTACT_REQUIRED');
  }
}

function validateSeedStaffRole(role) {
  if (typeof role !== 'string' || !SEEDABLE_STAFF_ROLES.includes(role)) {
    throw new BadRequestError(
      `Invalid staff role. Allowed values: ${SEEDABLE_STAFF_ROLES.join(', ')}`,
      'INVALID_ROLE'
    );
  }
  return role;
}

function validateRelationship(relationship) {
  if (relationship === undefined || relationship === null || relationship === '') {
    return 'PARENT';
  }
  const normalized = String(relationship).trim().toUpperCase();
  if (!RELATIONSHIPS.includes(normalized)) {
    throw new BadRequestError(
      `Invalid relationship. Allowed values: ${RELATIONSHIPS.join(', ')}`,
      'INVALID_RELATIONSHIP'
    );
  }
  return normalized;
}

function validateUuid(value, label = 'ID') {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new BadRequestError(`Invalid ${label} format`, 'INVALID_ID');
  }
  return value.toLowerCase();
}

module.exports = {
  normalizeEmail,
  normalizePhone,
  normalizeFullName,
  normalizeLoginId,
  validatePasswordStrength,
  requireContact,
  validateSeedStaffRole,
  validateRelationship,
  validateUuid,
};
