'use strict';

const crypto = require('node:crypto');

function getCloudinaryConfig() {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
  const folder = String(process.env.CLOUDINARY_FOLDER || 'firstgear/documents').trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret, folder };
}

function isCloudinaryConfigured() {
  return Boolean(getCloudinaryConfig());
}

/**
 * Signed upload to Cloudinary REST API using built-in crypto + fetch (zero extra dependencies).
 * Supports JPG, PNG, WEBP, and PDF via resource_type='auto'.
 */
async function uploadToCloudinary({ dataUrl, mimeType, fileName, userId, docType }) {
  const cfg = getCloudinaryConfig();
  if (!cfg || !dataUrl) return null;

  const normalizedDataUrl = dataUrl.startsWith('data:')
    ? dataUrl
    : `data:${mimeType || 'application/octet-stream'};base64,${dataUrl}`;

  const isPdf = String(mimeType || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(fileName || ''));
  const resourceType = isPdf ? 'raw' : 'image';
  const timestamp = Math.floor(Date.now() / 1000);
  const safeDoc = String(docType || 'doc').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const folder = `${cfg.folder}/${userId}`;
  const publicId = isPdf ? `${safeDoc}-${Date.now()}.pdf` : `${safeDoc}-${Date.now()}`;

  // Cloudinary signature = sha1("folder=...&public_id=...&timestamp=..." + apiSecret)
  const paramsToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}`;
  const signature = crypto
    .createHash('sha1')
    .update(`${paramsToSign}${cfg.apiSecret}`)
    .digest('hex');

  const form = new FormData();
  form.append('file', normalizedDataUrl);
  form.append('api_key', cfg.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('public_id', publicId);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${resourceType}/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const json = await res.json().catch(() => ({}));

  if (!res.ok || !json.secure_url) {
    const reason = json?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Cloudinary upload failed for ${fileName}: ${reason}`);
  }

  return {
    secureUrl: json.secure_url,
    publicId: json.public_id,
  };
}

/**
 * Resolve storagePath: upload to Cloudinary when credentials are configured,
 * otherwise fall back gracefully to local path metadata.
 */
async function resolveDocumentStoragePath({ rawDoc, validatedDoc, userId }) {
  const dataUrl = rawDoc?.dataUrl || rawDoc?.contentBase64 || '';
  if (isCloudinaryConfigured() && dataUrl) {
    const uploaded = await uploadToCloudinary({
      dataUrl,
      mimeType: validatedDoc.mimeType,
      fileName: validatedDoc.fileName,
      userId,
      docType: validatedDoc.docType,
    });
    if (uploaded?.secureUrl) {
      return uploaded.secureUrl;
    }
  }
  return `uploads/${userId}/${validatedDoc.docType.toLowerCase()}-${validatedDoc.fileName}`;
}

module.exports = {
  getCloudinaryConfig,
  isCloudinaryConfigured,
  uploadToCloudinary,
  resolveDocumentStoragePath,
};
