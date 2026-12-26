import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { withTransaction } from '../../config/db.js';
import { EVENTS } from '../../config/constants.js';
import { AppError } from '../../middleware/error.middleware.js';
import { baseUploadDir } from '../../middleware/upload.middleware.js';
import { isCloudinaryConfigured, uploadToCloudinary } from '../../utils/cloudinary.js';
import { enqueueOutboxEvent, dispatchOutboxEvent } from '../../events/eventBus.js';
import * as learnerRepo from '../learners/learner.repo.js';
import * as documentRepo from './document.repo.js';

async function computeFileChecksum(filePath) {
  const buffer = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function saveUploadedDocument({ learnerId, docType, signedByName, file, reqMeta, userId }) {
  if (!file) {
    throw new AppError(400, 'Document file is required in multipart field "file"', 'FILE_REQUIRED');
  }

  const learner = await learnerRepo.findLearnerBasic(learnerId);
  if (!learner) {
    await fs.unlink(file.path).catch(() => {});
    throw new AppError(404, 'Learner not found', 'LEARNER_NOT_FOUND');
  }

  const checksumSha256 = await computeFileChecksum(file.path);
  let relativeStoragePath = path.relative(baseUploadDir, file.path).replaceAll('\\', '/');
  if (isCloudinaryConfigured()) {
    const buf = await fs.readFile(file.path);
    const uploaded = await uploadToCloudinary({
      buffer: buf,
      mimeType: file.mimetype,
      fileName: file.originalname,
      subFolder: `learners/${learnerId}`,
      publicPrefix: docType,
    });
    if (uploaded?.secureUrl) {
      relativeStoragePath = uploaded.secureUrl;
      await fs.unlink(file.path).catch(() => {});
    }
  }
  const isESign = docType === 'ENROLLMENT_E_SIGN';

  const { document, outboxEvent } = await withTransaction(async (client) => {
    const saved = await documentRepo.insertDocument(client, {
      learnerId,
      docType,
      fileName: file.originalname,
      storagePath: relativeStoragePath,
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      checksumSha256,
      signedByName: isESign ? signedByName || learner.full_name : null,
      signedIp: isESign ? reqMeta.ip : null,
      signedUserAgent: isESign ? reqMeta.userAgent : null,
      signedAt: isESign ? new Date() : null,
      uploadedBy: userId,
    });

    if (isESign) {
      await documentRepo.markLearnerSigned(client, learnerId);
    }

    const outbox = await enqueueOutboxEvent(client, {
      eventType: isESign ? EVENTS.ENROLLMENT_ESIGNED : EVENTS.DOCUMENT_UPLOADED,
      aggregateType: 'document',
      aggregateId: saved.id,
      payload: {
        documentId: saved.id,
        learnerId,
        docType,
        fileName: saved.file_name,
        uploadedBy: userId,
      },
    });

    return { document: saved, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return document;
}

export async function saveMobileESignature({ learnerId, signedByName, signatureData, reqMeta, userId }) {
  const learner = await learnerRepo.findLearnerBasic(learnerId);
  if (!learner) {
    throw new AppError(404, 'Learner not found', 'LEARNER_NOT_FOUND');
  }

  // Persist signature payload safely under uploads/<learnerId>/
  const isPngDataUri = signatureData.startsWith('data:image/png;base64,');
  const isSvgDataUri = signatureData.startsWith('data:image/svg+xml');
  const ext = isPngDataUri ? '.png' : isSvgDataUri ? '.svg' : '.txt';
  const mimeType = isPngDataUri ? 'image/png' : isSvgDataUri ? 'image/svg+xml' : 'text/plain';

  const rawBody = isPngDataUri
    ? Buffer.from(signatureData.split(',')[1], 'base64')
    : Buffer.from(signatureData, 'utf8');

  const safeDir = path.join(baseUploadDir, learnerId.replace(/[^a-zA-Z0-9_-]/g, ''));
  await fs.mkdir(safeDir, { recursive: true });
  const storedName = `esign-${Date.now()}-${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(safeDir, storedName);
  await fs.writeFile(fullPath, rawBody);

  const checksumSha256 = crypto.createHash('sha256').update(rawBody).digest('hex');
  const relativeStoragePath = path.relative(baseUploadDir, fullPath).replaceAll('\\', '/');

  const targetLearnerId = learner.id;

  const { document, outboxEvent } = await withTransaction(async (client) => {
    const saved = await documentRepo.insertDocument(client, {
      learnerId: targetLearnerId,
      docType: 'ENROLLMENT_E_SIGN',
      fileName: storedName,
      storagePath: relativeStoragePath,
      mimeType,
      fileSizeBytes: rawBody.length,
      checksumSha256,
      signedByName,
      signedIp: reqMeta.ip,
      signedUserAgent: reqMeta.userAgent,
      signedAt: new Date(),
      uploadedBy: userId,
    });

    await documentRepo.markLearnerSigned(client, targetLearnerId);
    const allCoreVerified = await documentRepo.refreshLearnerDocsVerifiedStatus(client, targetLearnerId);

    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.ENROLLMENT_ESIGNED,
      aggregateType: 'learner_profile',
      aggregateId: targetLearnerId,
      payload: {
        documentId: saved.id,
        learnerId: targetLearnerId,
        signedByName,
        allCoreVerified,
      },
    });

    return { document: saved, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return document;
}

export async function getLearnerDocuments(learnerId) {
  return documentRepo.listDocumentsByLearner(learnerId);
}

export async function verifyDocument(docId, verified, verifiedBy) {
  const existing = await documentRepo.findDocumentById(docId);
  if (!existing) throw new AppError(404, 'Document not found', 'DOCUMENT_NOT_FOUND');

  return withTransaction(async (client) => {
    const updated = await documentRepo.setDocumentVerified(client, docId, verified, verifiedBy);
    const allCoreVerified = await documentRepo.refreshLearnerDocsVerifiedStatus(
      client,
      existing.learner_id
    );
    return { document: updated, learnerDocsVerified: allCoreVerified };
  });
}
