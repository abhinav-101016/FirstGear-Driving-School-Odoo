import crypto from 'node:crypto';
import { AppError } from '../../utils/AppError.js';

export const VEHICLE_DOC_TYPES = Object.freeze([
  'RC',
  'INSURANCE',
  'PUC',
  'FITNESS',
  'DUAL_CONTROL_PERMIT',
]);

export const ALLOWED_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pure validation mirroring firstgear-auth-rbac/src/modules/auth/validators.js
 * (base64 / dataUrl, allowed MIME, <= 5 MB, SHA-256 checksum — zero multer / zero queue).
 */
export function validateVehicleDocument(doc = {}) {
  const docType = String(doc.docType || '').trim().toUpperCase();
  if (!VEHICLE_DOC_TYPES.includes(docType)) {
    throw new AppError(
      `docType must be one of: ${VEHICLE_DOC_TYPES.join(', ')}`,
      400,
      'INVALID_DOC_TYPE'
    );
  }

  const fileName = String(doc.fileName || '').trim().replace(/[\\/]/g, '_');
  if (!fileName || fileName.length > 200) {
    throw new AppError('fileName is required (max 200 chars)', 400, 'INVALID_FILE_NAME');
  }

  const rawData = String(doc.contentBase64 || doc.dataUrl || '').trim();
  if (!rawData) {
    throw new AppError('File content (contentBase64 or dataUrl) is required', 400, 'FILE_REQUIRED');
  }

  let mimeType = doc.mimeType ? String(doc.mimeType).trim().toLowerCase() : '';
  let base64Body = rawData;

  if (rawData.startsWith('data:')) {
    const commaIdx = rawData.indexOf(',');
    if (commaIdx === -1) {
      throw new AppError('Malformed data URL', 400, 'INVALID_FILE_DATA');
    }
    const header = rawData.slice(5, commaIdx);
    const semiIdx = header.indexOf(';');
    if (!mimeType) {
      mimeType = (semiIdx === -1 ? header : header.slice(0, semiIdx)).trim().toLowerCase();
    }
    if (!header.includes(';base64')) {
      throw new AppError('Data URL must be base64 encoded', 400, 'INVALID_FILE_DATA');
    }
    base64Body = rawData.slice(commaIdx + 1);
  }

  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    throw new AppError(
      `Unsupported file type '${mimeType || 'unknown'}'. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      400,
      'INVALID_FILE_TYPE'
    );
  }

  const cleanBase64 = base64Body.replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    throw new AppError('Invalid base64 content', 400, 'INVALID_FILE_DATA');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new AppError('File is empty', 400, 'INVALID_FILE_DATA');
  }
  if (buffer.length > MAX_DOC_BYTES) {
    throw new AppError('File exceeds maximum size of 5 MB', 400, 'FILE_TOO_LARGE');
  }

  const docNumber =
    doc.docNumber || doc.policyOrDocNumber
      ? String(doc.docNumber || doc.policyOrDocNumber).trim()
      : null;
  if (docNumber && docNumber.length > 80) {
    throw new AppError('docNumber must not exceed 80 characters', 400, 'INVALID_DOC_NUMBER');
  }

  const issueDate = doc.issueDate ? String(doc.issueDate).trim() : null;
  const expiryDate = doc.expiryDate ? String(doc.expiryDate).trim() : null;
  if (issueDate && !DATE_RE.test(issueDate)) {
    throw new AppError('issueDate must be in YYYY-MM-DD format', 400, 'INVALID_DATE');
  }
  if (expiryDate && !DATE_RE.test(expiryDate)) {
    throw new AppError('expiryDate must be in YYYY-MM-DD format', 400, 'INVALID_DATE');
  }
  if (issueDate && expiryDate && expiryDate < issueDate) {
    throw new AppError('expiryDate cannot be before issueDate', 400, 'INVALID_DATE_RANGE');
  }

  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    docType,
    docNumber,
    issueDate,
    expiryDate,
    fileName,
    mimeType,
    fileSizeBytes: buffer.length,
    checksumSha256,
  };
}

/**
 * Pure no-queue expiry evaluator used live by GET /documents and GET /documents/alerts.
 */
export function computeExpiryStatus(expiryDate, todayStr = new Date().toISOString().slice(0, 10)) {
  if (!expiryDate) return { daysRemaining: null, expiryStatus: 'NO_EXPIRY' };
  const exp = String(expiryDate).slice(0, 10);
  const diffDays = Math.round(
    (Date.parse(`${exp}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`)) / 86400000
  );
  if (diffDays < 0) return { daysRemaining: diffDays, expiryStatus: 'EXPIRED' };
  if (diffDays <= 7) return { daysRemaining: diffDays, expiryStatus: 'DUE_SOON_7D' };
  if (diffDays <= 30) return { daysRemaining: diffDays, expiryStatus: 'DUE_SOON_30D' };
  return { daysRemaining: diffDays, expiryStatus: 'VALID' };
}
