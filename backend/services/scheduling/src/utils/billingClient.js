import { env } from '../config/env.js';
import { AppError } from './AppError.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeCourseToPackageCode(code) {
  const upper = String(code || '').trim().toUpperCase();
  if (upper === 'CAR_PLUS_LICENCE') return 'CAR_LICENCE';
  return upper;
}

/**
 * Verify a paid course invoice directly against the Billing service via HTTP
 * (preserving strict schema isolation — zero cross-schema SQL queries).
 */
export async function verifyPaidInvoice({ invoiceId, learnerId, courseType, authorization }) {
  if (!invoiceId) {
    throw new AppError(
      'Payment is required before unlocking this course. Please complete the payment checkout first.',
      402,
      'PAYMENT_REQUIRED'
    );
  }
  if (!UUID_RE.test(String(invoiceId))) {
    throw new AppError('Invalid payment invoice ID format.', 400, 'INVALID_INVOICE_ID');
  }

  let res;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authorization) headers.Authorization = authorization;
    res = await fetch(
      `${env.billingServiceUrl}/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}`,
      { headers, signal: AbortSignal.timeout(5000) }
    );
  } catch (err) {
    throw new AppError(
      `Unable to verify payment with Billing service: ${err.message}`,
      503,
      'BILLING_UNAVAILABLE'
    );
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || 'Could not verify payment invoice.';
    const status = res.status === 404 ? 402 : res.status;
    throw new AppError(msg, status, body?.error?.code || 'PAYMENT_VERIFICATION_FAILED');
  }

  const invoice = body?.invoice;
  if (!invoice) {
    throw new AppError('Payment invoice not found.', 402, 'PAYMENT_REQUIRED');
  }

  if (String(invoice.learnerId || '').toLowerCase() !== String(learnerId || '').toLowerCase()) {
    throw new AppError(
      'Payment invoice does not belong to this learner.',
      403,
      'INVOICE_LEARNER_MISMATCH'
    );
  }

  if (!['COURSE', 'REFRESHER'].includes(String(invoice.invoiceType || '').toUpperCase())) {
    throw new AppError(
      'This invoice is not for a course package.',
      400,
      'INVALID_INVOICE_TYPE'
    );
  }

  if (invoice.status === 'VOID') {
    throw new AppError('This invoice has been voided. Please initiate a new payment.', 402, 'INVOICE_VOID');
  }

  const balanceDue = Number(invoice.balanceDuePaise ?? invoice.balanceDueInr ?? 0);
  if (invoice.status !== 'PAID' || balanceDue > 0) {
    throw new AppError(
      `Payment incomplete for invoice ${invoice.invoiceNumber || invoiceId}. Remaining balance: ₹${invoice.balanceDueInr ?? balanceDue / 100}.`,
      402,
      'PAYMENT_REQUIRED'
    );
  }

  if (courseType) {
    const expectedCode = normalizeCourseToPackageCode(courseType);
    const items = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];
    const matchesPackage = items.some(
      (item) => normalizeCourseToPackageCode(item?.code) === expectedCode
    );
    if (items.length > 0 && !matchesPackage) {
      throw new AppError(
        `This paid invoice does not match the selected course (${courseType}).`,
        400,
        'INVOICE_PACKAGE_MISMATCH'
      );
    }
  }

  return invoice;
}
