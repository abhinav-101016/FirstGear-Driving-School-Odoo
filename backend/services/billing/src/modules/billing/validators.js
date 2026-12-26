'use strict';

const { BadRequestError } = require('../../utils/errors');
const { PAYMENT_METHODS, INVOICE_TYPES, VEHICLE_TYPES } = require('./constants');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const CODE_RE = /^[A-Z0-9_]{2,40}$/;

function validateUuid(value, label = 'ID') {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new BadRequestError(`Invalid ${label} format (expected UUID)`, 'INVALID_ID');
  }
  return value.toLowerCase();
}

function validateOptionalUuid(value, label = 'ID') {
  if (value === undefined || value === null || value === '') return null;
  return validateUuid(value, label);
}

function validateDate(value, label = 'Date') {
  if (typeof value !== 'string' || !DATE_RE.test(value)) {
    throw new BadRequestError(`${label} must be in YYYY-MM-DD format`, 'INVALID_DATE');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new BadRequestError(`${label} is not a valid calendar date`, 'INVALID_DATE');
  }
  return value;
}

function validatePaymentMethod(value) {
  const normalized = String(value || '').trim().toUpperCase();
  if (!Object.values(PAYMENT_METHODS).includes(normalized)) {
    throw new BadRequestError(
      `Invalid payment method. Allowed: ${Object.values(PAYMENT_METHODS).join(', ')}`,
      'INVALID_PAYMENT_METHOD'
    );
  }
  return normalized;
}

function validateInvoiceType(value) {
  const normalized = String(value || '').trim().toUpperCase();
  if (!Object.values(INVOICE_TYPES).includes(normalized)) {
    throw new BadRequestError(
      `Invalid invoice type. Allowed: ${Object.values(INVOICE_TYPES).join(', ')}`,
      'INVALID_INVOICE_TYPE'
    );
  }
  return normalized;
}

function validateVehicleType(value) {
  const normalized = String(value || '').trim().toUpperCase();
  if (!VEHICLE_TYPES.includes(normalized)) {
    throw new BadRequestError(`Invalid vehicleType. Allowed: ${VEHICLE_TYPES.join(', ')}`, 'INVALID_VEHICLE_TYPE');
  }
  return normalized;
}

function validatePackageCode(value) {
  const normalized = String(value || '').trim().toUpperCase();
  if (!CODE_RE.test(normalized)) {
    throw new BadRequestError('Package code must be 2-40 chars of A-Z, 0-9, or _', 'INVALID_PACKAGE_CODE');
  }
  return normalized;
}

function validateOptionalGstin(value) {
  if (value === undefined || value === null || value === '') return null;
  const normalized = String(value).trim().toUpperCase();
  if (!GSTIN_RE.test(normalized)) {
    throw new BadRequestError('Invalid GSTIN format', 'INVALID_GSTIN');
  }
  return normalized;
}

function validatePositiveInt(value, label = 'Value', max = 100000) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0 || num > max) {
    throw new BadRequestError(`${label} must be an integer between 1 and ${max}`, 'INVALID_NUMBER');
  }
  return num;
}

function validateOptionalString(value, maxLen = 240) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) {
    throw new BadRequestError(`Text exceeds maximum length of ${maxLen} characters`, 'TEXT_TOO_LONG');
  }
  return trimmed;
}

module.exports = {
  validateUuid,
  validateOptionalUuid,
  validateDate,
  validatePaymentMethod,
  validateInvoiceType,
  validateVehicleType,
  validatePackageCode,
  validateOptionalGstin,
  validatePositiveInt,
  validateOptionalString,
};
