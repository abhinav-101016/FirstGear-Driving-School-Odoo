import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { withTransaction } from '../../config/db.js';
import { ROLES } from '../../config/constants.js';
import { AppError, asyncHandler } from '../../middleware/error.middleware.js';
import { baseUploadDir } from '../../middleware/upload.middleware.js';
import { isCloudinaryConfigured, uploadToCloudinary } from '../../utils/cloudinary.js';
import * as instructorRepo from './instructor.repo.js';

const ALLOWED_INSTRUCTOR_DOC_TYPES = new Set([
  'DRIVING_LICENCE',
  'ID_PROOF',
  'ADDRESS_PROOF',
  'PHOTO',
]);

async function unlinkSafe(filePath) {
  if (filePath) await fs.unlink(filePath).catch(() => {});
}

export const uploadInstructorDocument = asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) {
    throw new AppError(400, 'Document file is required in multipart field "file"', 'FILE_REQUIRED');
  }

  const targetUserId =
    req.user.role === ROLES.INSTRUCTOR ? req.user.userId : req.body?.userId || req.user.userId;

  // Prevent instructors from uploading documents onto someone else's account
  if (req.user.role === ROLES.INSTRUCTOR && req.body?.userId && req.body.userId !== req.user.userId) {
    await unlinkSafe(file.path);
    throw new AppError(403, 'Instructors can only upload their own documents', 'FORBIDDEN');
  }

  const docType = String(req.body?.docType || '').trim().toUpperCase();
  if (!ALLOWED_INSTRUCTOR_DOC_TYPES.has(docType)) {
    await unlinkSafe(file.path);
    throw new AppError(
      400,
      `docType must be one of: ${[...ALLOWED_INSTRUCTOR_DOC_TYPES].join(', ')}`,
      'INVALID_DOC_TYPE'
    );
  }

  const docNumber = req.body?.docNumber ? String(req.body.docNumber).trim() : null;
  const expiryDate = req.body?.expiryDate ? String(req.body.expiryDate).trim() : null;
  if (docType === 'DRIVING_LICENCE' && (!docNumber || !expiryDate)) {
    await unlinkSafe(file.path);
    throw new AppError(400, 'DRIVING_LICENCE requires docNumber and expiryDate (YYYY-MM-DD)', 'LICENCE_META_REQUIRED');
  }

  const profile = await instructorRepo.findByUserId(targetUserId);
  if (!profile) {
    await unlinkSafe(file.path);
    throw new AppError(404, 'Instructor profile not found. Complete profile first.', 'PROFILE_NOT_FOUND');
  }

  const buf = await fs.readFile(file.path);
  const checksumSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  let storagePath = path.relative(baseUploadDir, file.path).replaceAll('\\', '/');
  if (isCloudinaryConfigured()) {
    const uploaded = await uploadToCloudinary({
      buffer: buf,
      mimeType: file.mimetype,
      fileName: file.originalname,
      subFolder: `instructors/${targetUserId}`,
      publicPrefix: docType,
    });
    if (uploaded?.secureUrl) {
      storagePath = uploaded.secureUrl;
      await unlinkSafe(file.path);
    }
  }

  const saved = await withTransaction((client) =>
    instructorRepo.upsertInstructorDocument(client, {
      instructorProfileId: profile.id,
      userId: targetUserId,
      docType,
      docNumber,
      expiryDate,
      fileName: file.originalname,
      storagePath,
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      checksumSha256,
      uploadedBy: req.user.userId,
    })
  );

  res.status(201).json({ success: true, data: saved });
});

export const listInstructorDocuments = asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.INSTRUCTOR && req.params.userId !== req.user.userId) {
    throw new AppError(403, 'Instructors can only view their own documents', 'FORBIDDEN');
  }
  const docs = await instructorRepo.listInstructorDocumentsByUserId(req.params.userId);
  res.status(200).json({ success: true, data: docs });
});

export const verifyInstructorDocument = asyncHandler(async (req, res) => {
  const existing = await instructorRepo.findInstructorDocumentById(req.params.id);
  if (!existing) throw new AppError(404, 'Instructor document not found', 'DOCUMENT_NOT_FOUND');
  const updated = await instructorRepo.setInstructorDocumentVerified(
    req.params.id,
    req.body?.verified === true,
    req.user.userId
  );
  res.status(200).json({ success: true, data: updated });
});
