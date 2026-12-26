import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { isCloudinaryConfigured, uploadToCloudinary } from '../../utils/cloudinary.js';
import {
  VEHICLE_DOC_TYPES,
  ALLOWED_MIME_TYPES,
  MAX_DOC_BYTES,
  validateVehicleDocument,
  computeExpiryStatus,
} from './vehicleDocuments.utils.js';

export { VEHICLE_DOC_TYPES, ALLOWED_MIME_TYPES, MAX_DOC_BYTES, validateVehicleDocument, computeExpiryStatus };

function enrichDoc(row) {
  const { daysRemaining, expiryStatus } = computeExpiryStatus(row.expiry_date);
  return { ...row, daysRemaining, expiryStatus };
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const uploadVehicleDocument = asyncHandler(async (req, res) => {
  const vehicleId = req.params.id;
  const veh = await pool.query(`SELECT vehicle_id FROM fleet.vehicles WHERE vehicle_id = $1`, [vehicleId]);
  if (veh.rowCount === 0) {
    throw new AppError(`Vehicle '${vehicleId}' not found`, 404, 'VEHICLE_NOT_FOUND');
  }

  const doc = validateVehicleDocument(req.body || {});
  const rawDataUrl = req.body?.dataUrl || req.body?.contentBase64 || '';
  let storagePath = `uploads/vehicles/${vehicleId}/${doc.docType.toLowerCase()}-${doc.fileName}`;
  if (isCloudinaryConfigured() && rawDataUrl) {
    const uploaded = await uploadToCloudinary({
      dataUrl: rawDataUrl,
      mimeType: doc.mimeType,
      fileName: doc.fileName,
      subFolder: `vehicles/${vehicleId}`,
      publicPrefix: doc.docType,
    });
    if (uploaded?.secureUrl) {
      storagePath = uploaded.secureUrl;
    }
  }

  const { rows } = await pool.query(
    `INSERT INTO fleet.vehicle_documents
      (vehicle_id, doc_type, doc_number, issue_date, expiry_date, file_name, mime_type, file_size_bytes, storage_path, checksum_sha256, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (vehicle_id, doc_type) DO UPDATE SET
       doc_number = EXCLUDED.doc_number,
       issue_date = EXCLUDED.issue_date,
       expiry_date = EXCLUDED.expiry_date,
       file_name = EXCLUDED.file_name,
       mime_type = EXCLUDED.mime_type,
       file_size_bytes = EXCLUDED.file_size_bytes,
       storage_path = EXCLUDED.storage_path,
       checksum_sha256 = EXCLUDED.checksum_sha256,
       verified = FALSE,
       verified_by = NULL,
       verified_at = NULL,
       uploaded_by = EXCLUDED.uploaded_by
     RETURNING *`,
    [
      vehicleId,
      doc.docType,
      doc.docNumber,
      doc.issueDate,
      doc.expiryDate,
      doc.fileName,
      doc.mimeType,
      doc.fileSizeBytes,
      storagePath,
      doc.checksumSha256,
      req.user?.userId || null,
    ]
  );

  res.status(201).json({ success: true, data: enrichDoc(rows[0]) });
});

export const listVehicleDocuments = asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM fleet.vehicle_documents WHERE vehicle_id = $1 ORDER BY doc_type ASC`,
    [req.params.id]
  );
  res.json({ success: true, data: rows.map(enrichDoc) });
});

export const verifyVehicleDocument = asyncHandler(async (req, res) => {
  const verified = req.body?.verified === true;
  const { rows } = await pool.query(
    `UPDATE fleet.vehicle_documents
     SET verified = $2::boolean,
         verified_by = CASE WHEN $2::boolean THEN $3::text ELSE NULL END,
         verified_at = CASE WHEN $2::boolean THEN NOW() ELSE NULL END
     WHERE id = $1::uuid
     RETURNING *`,
    [req.params.docId, verified, req.user?.userId || null]
  );
  if (rows.length === 0) {
    throw new AppError('Vehicle document not found', 404, 'DOCUMENT_NOT_FOUND');
  }
  res.json({ success: true, data: enrichDoc(rows[0]) });
});

// Pure SQL live expiry check (replaces BullMQ scheduled expiry job!)
export const getDocumentExpiryAlerts = asyncHandler(async (req, res) => {
  const withinDays = Math.min(365, Math.max(1, Number.parseInt(req.query.days, 10) || 30));
  const { rows } = await pool.query(
    `SELECT d.*, v.registration_no, v.label AS vehicle_label, v.vehicle_type
     FROM fleet.vehicle_documents d
     JOIN fleet.vehicles v ON v.vehicle_id = d.vehicle_id
     WHERE d.expiry_date IS NOT NULL
       AND d.expiry_date <= (CURRENT_DATE + ($1 * INTERVAL '1 day'))
     ORDER BY d.expiry_date ASC`,
    [withinDays]
  );
  const items = rows.map(enrichDoc);
  res.json({
    success: true,
    data: {
      withinDays,
      expired: items.filter((d) => d.expiryStatus === 'EXPIRED'),
      dueWithin7Days: items.filter((d) => d.expiryStatus === 'DUE_SOON_7D'),
      dueWithin30Days: items.filter((d) => d.expiryStatus === 'DUE_SOON_30D'),
      all: items,
    },
  });
});

// --- Normalized traffic_fines handlers ---

export const createTrafficFine = asyncHandler(async (req, res) => {
  const vehicleId = req.params.id;
  const { challanNumber, violationTimestamp, amountInr, attributedInstructorId, attributedLearnerId, notes } = req.body || {};

  if (!challanNumber || !violationTimestamp || amountInr === undefined) {
    throw new AppError('challanNumber, violationTimestamp, and amountInr are required', 400, 'INVALID_FINE');
  }
  const amount = Number(amountInr);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new AppError('amountInr must be a non-negative number', 400, 'INVALID_AMOUNT');
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO fleet.traffic_fines
        (vehicle_id, challan_number, violation_timestamp, amount_inr, attributed_instructor_id, attributed_learner_id, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        vehicleId,
        String(challanNumber).trim(),
        violationTimestamp,
        amount,
        attributedInstructorId || null,
        attributedLearnerId || null,
        notes || null,
        req.user?.userId || null,
      ]
    );
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(`Challan '${challanNumber}' already recorded`, 409, 'CHALLAN_EXISTS');
    }
    throw err;
  }
});

export const listTrafficFines = asyncHandler(async (req, res) => {
  const params = [];
  const where = [];
  if (req.query.vehicleId) {
    params.push(req.query.vehicleId);
    where.push(`vehicle_id = $${params.length}`);
  }
  if (req.query.paymentStatus) {
    params.push(String(req.query.paymentStatus).toUpperCase());
    where.push(`payment_status = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT * FROM fleet.traffic_fines ${whereSql} ORDER BY violation_timestamp DESC`,
    params
  );
  res.json({ success: true, data: rows });
});

export const updateTrafficFineStatus = asyncHandler(async (req, res) => {
  const status = String(req.body?.paymentStatus || '').toUpperCase();
  if (status !== 'PAID' && status !== 'UNPAID') {
    throw new AppError('paymentStatus must be PAID or UNPAID', 400, 'INVALID_STATUS');
  }
  const { rows } = await pool.query(
    `UPDATE fleet.traffic_fines SET payment_status = $2 WHERE id = $1 RETURNING *`,
    [req.params.fineId, status]
  );
  if (rows.length === 0) {
    throw new AppError('Traffic fine not found', 404, 'FINE_NOT_FOUND');
  }
  res.json({ success: true, data: rows[0] });
});
