'use strict';

const crypto = require('node:crypto');
const { BadRequestError } = require('../../utils/errors');
const {
  RELATIONSHIPS,
  SEEDABLE_STAFF_ROLES,
  DOCUMENT_TYPES,
  ALLOWED_DOC_MIME_TYPES,
  MAX_DOC_BYTES,
} = require('./constants');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[1-9]\d{9,14}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

function validateDocument(doc, { label = 'Document' } = {}) {
  if (!doc || typeof doc !== 'object') {
    throw new BadRequestError(`${label} must be an object`, 'INVALID_DOCUMENT');
  }

  const docType = String(doc.docType || '').trim().toUpperCase();
  if (!DOCUMENT_TYPES.includes(docType)) {
    throw new BadRequestError(
      `${label} docType must be one of: ${DOCUMENT_TYPES.join(', ')}`,
      'INVALID_DOC_TYPE'
    );
  }

  const fileName = String(doc.fileName || '').trim().replace(/[\\/]/g, '_');
  if (!fileName || fileName.length > 200) {
    throw new BadRequestError(`${label} fileName is required (max 200 chars)`, 'INVALID_FILE_NAME');
  }

  const rawData = String(doc.contentBase64 || doc.dataUrl || '').trim();
  if (!rawData) {
    throw new BadRequestError(`${label} file content (contentBase64 or dataUrl) is required`, 'FILE_REQUIRED');
  }

  let mimeType = doc.mimeType ? String(doc.mimeType).trim().toLowerCase() : '';
  let base64Body = rawData;

  if (rawData.startsWith('data:')) {
    const commaIdx = rawData.indexOf(',');
    if (commaIdx === -1) {
      throw new BadRequestError(`${label} malformed data URL`, 'INVALID_FILE_DATA');
    }
    const header = rawData.slice(5, commaIdx);
    const semiIdx = header.indexOf(';');
    if (!mimeType) {
      mimeType = (semiIdx === -1 ? header : header.slice(0, semiIdx)).trim().toLowerCase();
    }
    if (!header.includes(';base64')) {
      throw new BadRequestError(`${label} data URL must be base64 encoded`, 'INVALID_FILE_DATA');
    }
    base64Body = rawData.slice(commaIdx + 1);
  }

  if (!ALLOWED_DOC_MIME_TYPES.includes(mimeType)) {
    throw new BadRequestError(
      `${label} unsupported file type '${mimeType || 'unknown'}'. Allowed: ${ALLOWED_DOC_MIME_TYPES.join(', ')}`,
      'INVALID_FILE_TYPE'
    );
  }

  const cleanBase64 = base64Body.replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    throw new BadRequestError(`${label} invalid base64 content`, 'INVALID_FILE_DATA');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new BadRequestError(`${label} file is empty`, 'INVALID_FILE_DATA');
  }
  if (buffer.length > MAX_DOC_BYTES) {
    throw new BadRequestError(`${label} exceeds maximum size of 5 MB`, 'FILE_TOO_LARGE');
  }

  let docNumber = doc.docNumber ? String(doc.docNumber).trim() : null;
  if (docNumber && docNumber.length > 60) {
    throw new BadRequestError(`${label} docNumber must not exceed 60 characters`, 'INVALID_DOC_NUMBER');
  }

  let expiryDate = doc.expiryDate ? String(doc.expiryDate).trim() : null;
  if (expiryDate && !DATE_RE.test(expiryDate)) {
    throw new BadRequestError(`${label} expiryDate must be in YYYY-MM-DD format`, 'INVALID_EXPIRY_DATE');
  }

  if (docType === 'DRIVING_LICENCE') {
    if (!docNumber || docNumber.length < 5) {
      throw new BadRequestError('Driving licence number is required (min 5 chars)', 'LICENCE_NUMBER_REQUIRED');
    }
    if (!expiryDate) {
      throw new BadRequestError('Driving licence expiryDate (YYYY-MM-DD) is required', 'LICENCE_EXPIRY_REQUIRED');
    }
  }

  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    docType,
    docNumber,
    expiryDate,
    fileName,
    mimeType,
    fileSizeBytes: buffer.length,
    checksumSha256,
  };
}

function validateSignupDocuments(documents, { requiredTypes = [], label = 'Signup' } = {}) {
  if (!Array.isArray(documents)) {
    if (requiredTypes.length > 0) {
      throw new BadRequestError(
        `${label} requires documents: ${requiredTypes.join(', ')}`,
        'DOCUMENTS_REQUIRED',
        { requiredTypes }
      );
    }
    return [];
  }

  const seen = new Set();
  const validated = documents.map((doc, idx) => {
    const clean = validateDocument(doc, { label: `${label} document #${idx + 1}` });
    if (seen.has(clean.docType)) {
      throw new BadRequestError(`Duplicate document type '${clean.docType}' in ${label}`, 'DUPLICATE_DOC_TYPE');
    }
    seen.add(clean.docType);
    return clean;
  });

  const missing = requiredTypes.filter((t) => !seen.has(t));
  if (missing.length > 0) {
    throw new BadRequestError(
      `${label} is missing required documents: ${missing.join(', ')}`,
      'DOCUMENTS_REQUIRED',
      { missingTypes: missing }
    );
  }

  return validated;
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
  validateDocument,
  validateSignupDocuments,
};
