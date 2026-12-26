'use strict';

const crypto = require('node:crypto');

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function createConfig(overrides = {}) {
  const env = process.env.NODE_ENV || 'development';
  const defaultSecret =
    env === 'production'
      ? null
      : crypto.createHash('sha256').update('firstgear-dev-only-jwt-secret').digest('hex');

  const jwtSecret = overrides.jwtSecret || process.env.JWT_SECRET || defaultSecret;

  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long');
  }

  return Object.freeze({
    env,
    port: parsePositiveInt(overrides.port ?? process.env.PORT, 3004),
    jwtSecret,
    jwtIssuer: overrides.jwtIssuer || process.env.JWT_ISSUER || 'firstgear-auth',
    jwtAudience: overrides.jwtAudience || process.env.JWT_AUDIENCE || 'firstgear-api',
    defaultGstRateBps: overrides.defaultGstRateBps ?? parsePositiveInt(process.env.DEFAULT_GST_RATE_BPS, 1800),
    defaultExtraLessonFeePaise:
      overrides.defaultExtraLessonFeePaise ?? parsePositiveInt(process.env.DEFAULT_EXTRA_LESSON_FEE_PAISE, 45000),
    defaultInstructorHourlyRatePaise:
      overrides.defaultInstructorHourlyRatePaise ??
      parsePositiveInt(process.env.DEFAULT_INSTRUCTOR_HOURLY_RATE_PAISE, 30000),
    schoolProfile: Object.freeze({
      legalName: overrides.schoolLegalName || process.env.SCHOOL_LEGAL_NAME || 'FirstGear Driving School Pvt. Ltd.',
      gstin: overrides.schoolGstin || process.env.SCHOOL_GSTIN || '27AABCF1234K1Z5',
      address: overrides.schoolAddress || process.env.SCHOOL_ADDRESS || 'FC Road, Shivajinagar, Pune, Maharashtra 411005',
      stateCode: overrides.schoolStateCode || process.env.SCHOOL_STATE_CODE || '27',
      sacCode: overrides.sacCode || process.env.SAC_CODE || '999293',
    }),
  });
}

module.exports = { createConfig };
