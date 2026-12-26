import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from './error.middleware.js';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const baseUploadDir = path.resolve(env.UPLOAD_DIR);

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const rawId = req.body?.learnerId || req.params?.learnerId || req.body?.userId || req.user?.userId || 'general';
    const safeDirName = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '');
    const targetDir = path.join(baseUploadDir, safeDirName || 'general');
    fs.mkdir(targetDir, { recursive: true }, (err) => cb(err, targetDir));
  },
  filename: (_req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || path.extname(file.originalname).toLowerCase() || '';
    const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

function fileFilter(_req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(
      new AppError(
        400,
        'Unsupported file type. Allowed: JPEG, PNG, WEBP, PDF.',
        'INVALID_FILE_TYPE'
      )
    );
  }
  return cb(null, true);
}

export const uploadSingleDocument = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
  },
}).single('file');

export { baseUploadDir };
