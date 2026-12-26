import { asyncHandler } from '../../middleware/error.middleware.js';
import * as documentService from './document.service.js';

export const uploadDocument = asyncHandler(async (req, res) => {
  const data = await documentService.saveUploadedDocument({
    learnerId: req.body.learnerId,
    docType: req.body.docType,
    signedByName: req.body.signedByName,
    file: req.file,
    reqMeta: {
      ip: req.ip,
      userAgent: req.get('user-agent') || null,
    },
    userId: req.user.userId,
  });
  res.status(201).json({ success: true, data });
});

export const submitESign = asyncHandler(async (req, res) => {
  const data = await documentService.saveMobileESignature({
    learnerId: req.body.learnerId,
    signedByName: req.body.signedByName,
    signatureData: req.body.signatureData,
    reqMeta: {
      ip: req.ip,
      userAgent: req.get('user-agent') || null,
    },
    userId: req.user.userId,
  });
  res.status(201).json({ success: true, data });
});

export const listByLearner = asyncHandler(async (req, res) => {
  const data = await documentService.getLearnerDocuments(req.params.learnerId);
  res.status(200).json({ success: true, count: data.length, data });
});

export const verifyDocument = asyncHandler(async (req, res) => {
  const data = await documentService.verifyDocument(
    req.params.id,
    req.body.verified,
    req.user.userId
  );
  res.status(200).json({ success: true, data });
});
