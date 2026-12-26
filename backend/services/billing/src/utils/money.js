'use strict';

const { BadRequestError } = require('./errors');

/**
 * Converts rupee amount (number or numeric string, max 2 decimals) to exact integer paise.
 */
function inrToPaise(amountInr, label = 'Amount') {
  if (typeof amountInr === 'string') {
    const trimmed = amountInr.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      throw new BadRequestError(`${label} must be a valid non-negative INR amount with up to 2 decimals`, 'INVALID_AMOUNT');
    }
    const [whole, frac = ''] = trimmed.split('.');
    return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, '0'), 10);
  }
  if (typeof amountInr !== 'number' || !Number.isFinite(amountInr) || amountInr < 0) {
    throw new BadRequestError(`${label} must be a valid non-negative number`, 'INVALID_AMOUNT');
  }
  const scaled = amountInr * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new BadRequestError(`${label} supports at most 2 decimal places`, 'INVALID_AMOUNT');
  }
  return Math.round(scaled);
}

function paiseToInr(paise) {
  return Number((Number(paise) / 100).toFixed(2));
}

/**
 * Calculates Indian GST strictly on the SCHOOL's taxable fee while keeping
 * pass-through GOVERNMENT RTO licence fees 100% GST-exempt (0% GST).
 *
 * All calculations use integer paise.
 * - Intrastate (Maharashtra -> Maharashtra): splits GST evenly into CGST + SGST (remainder 1p goes to SGST)
 * - Interstate: full GST under IGST
 * - gstMode === 'EXCLUSIVE': GST added on top of schoolFeePaise
 * - gstMode === 'INCLUSIVE': schoolFeePaise already contains GST; base taxable value extracted accurately
 */
function calculateGstBreakdown({
  schoolAmountPaise,
  rtoFeePaise = 0,
  gstRateBps = 1800,
  gstMode = 'EXCLUSIVE',
  isInterstate = false,
  //dis=10
}) {
  if (!Number.isInteger(schoolAmountPaise) || schoolAmountPaise < 0) {
    throw new BadRequestError('schoolAmountPaise must be a non-negative integer', 'INVALID_AMOUNT');
  }
  if (!Number.isInteger(rtoFeePaise) || rtoFeePaise < 0) {
    throw new BadRequestError('rtoFeePaise must be a non-negative integer', 'INVALID_AMOUNT');
  }
  if (!Number.isInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 2800) {
    throw new BadRequestError('gstRateBps must be between 0 and 2800 (0% - 28%)', 'INVALID_GST_RATE');
  }
  if (gstMode !== 'EXCLUSIVE' && gstMode !== 'INCLUSIVE') {
    throw new BadRequestError('gstMode must be EXCLUSIVE or INCLUSIVE', 'INVALID_GST_MODE');
  }

  let taxableSchoolFeePaise;
  let gstTotalPaise;

  if (gstRateBps === 0 || schoolAmountPaise === 0) {
    taxableSchoolFeePaise = schoolAmountPaise;
    gstTotalPaise = 0;
  } else if (gstMode === 'EXCLUSIVE') {
    taxableSchoolFeePaise = schoolAmountPaise;
    gstTotalPaise = Math.round((schoolAmountPaise * gstRateBps) / 10000);
  } else {
    // Inclusive: gross = taxable * (1 + rate)
    taxableSchoolFeePaise = Math.round((schoolAmountPaise * 10000) / (10000 + gstRateBps));
    gstTotalPaise = schoolAmountPaise - taxableSchoolFeePaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (isInterstate) {
    igstPaise = gstTotalPaise;
  } else {
    cgstPaise = Math.floor(gstTotalPaise / 2);
    sgstPaise = gstTotalPaise - cgstPaise;
  }

  const totalPaise = taxableSchoolFeePaise + gstTotalPaise + rtoFeePaise;
 
 // const discount=Math.floor(totalPaise/100)*dis;
 // totalPaise=totalPaise-discount;

  return {
    schoolFeePaise: taxableSchoolFeePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    gstTotalPaise,
    rtoFeePaise,
    totalPaise,
    gstRateBps,
    gstMode,
    isInterstate,
  };
}

/**
 * Indian Financial Year label (Apr 1 - Mar 31), e.g. 2026-12-26 -> "2026-27".
 */
function getIndianFinancialYear(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1; // 1-12
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

function formatInvoiceNumber(seq, date = new Date()) {
  const fy = getIndianFinancialYear(date);
  return `FG/${fy}/${String(seq).padStart(6, '0')}`;
}

module.exports = {
  inrToPaise,
  paiseToInr,
  calculateGstBreakdown,
  getIndianFinancialYear,
  formatInvoiceNumber,
};
