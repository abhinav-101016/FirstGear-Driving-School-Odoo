'use strict';

const crypto = require('node:crypto');
const { UnauthorizedError } = require('../../utils/errors');

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new UnauthorizedError('Malformed token encoding', 'INVALID_TOKEN');
  }
  const padLen = (4 - (str.length % 4)) % 4;
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64');
}

function scryptAsync(password, salt, keylen, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLEL,
  });
  return `scrypt$${SCRYPT_COST}$${SCRYPT_BLOCK_SIZE}$${SCRYPT_PARALLEL}$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, nStr, rStr, pStr, salt, expectedHex] = parts;
  const N = Number.parseInt(nStr, 10);
  const r = Number.parseInt(rStr, 10);
  const p = Number.parseInt(pStr, 10);
  if (!N || !r || !p || !salt || !expectedHex) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derived = await scryptAsync(password, salt, expectedBuf.length, { N, r, p });
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

// Precomputed dummy hash to equalize timing when a login identifier is not found
let dummyHashPromise = null;
function getDummyPasswordHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(crypto.randomBytes(24).toString('hex'));
  }
  return dummyHashPromise;
}

function generateTempPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  for (let i = chars.length; i < Math.max(length, 12); i += 1) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function generateOpaqueToken(bytes = 48) {
  return base64UrlEncode(crypto.randomBytes(bytes));
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function generateLoginId(prefix = 'FG') {
  const num = crypto.randomInt(100000, 999999);
  const tag = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${num}-${tag}`;
}

function signJwt(payload, { secret, issuer, audience, ttlSec }) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = {
    ...payload,
    jti: crypto.randomUUID(),
    iss: issuer,
    aud: audience,
    iat: nowSec,
    nbf: nowSec,
    exp: nowSec + ttlSec,
  };

  // Drop undefined keys cleanly
  for (const key of Object.keys(body)) {
    if (body[key] === undefined) {
      delete body[key];
    }
  }

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedBody = base64UrlEncode(JSON.stringify(body));
  const signingInput = `${encodedHeader}.${encodedBody}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest();

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

function verifyJwt(token, { secret, issuer, audience }) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new UnauthorizedError('Missing authentication token', 'MISSING_TOKEN');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Malformed JWT', 'INVALID_TOKEN');
  }

  const [encodedHeader, encodedBody, encodedSig] = parts;

  let header;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
  } catch {
    throw new UnauthorizedError('Invalid JWT header', 'INVALID_TOKEN');
  }

  // Explicitly block alg:none and algorithm confusion attacks
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new UnauthorizedError('Unsupported JWT algorithm or type', 'INVALID_TOKEN_ALG');
  }

  const signingInput = `${encodedHeader}.${encodedBody}`;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest();
  const actualSig = base64UrlDecode(encodedSig);

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw new UnauthorizedError('Invalid JWT signature', 'INVALID_TOKEN_SIGNATURE');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(encodedBody).toString('utf8'));
  } catch {
    throw new UnauthorizedError('Invalid JWT payload', 'INVALID_TOKEN');
  }

  const nowSec = Math.floor(Date.now() / 1000);

  if (typeof payload.exp !== 'number' || nowSec >= payload.exp) {
    throw new UnauthorizedError('Authentication token has expired', 'TOKEN_EXPIRED');
  }
  if (typeof payload.nbf === 'number' && nowSec < payload.nbf) {
    throw new UnauthorizedError('Authentication token is not yet valid', 'TOKEN_NOT_YET_VALID');
  }
  if (issuer && payload.iss !== issuer) {
    throw new UnauthorizedError('Invalid JWT issuer', 'INVALID_TOKEN_ISSUER');
  }
  if (audience && payload.aud !== audience) {
    throw new UnauthorizedError('Invalid JWT audience', 'INVALID_TOKEN_AUDIENCE');
  }
  if (!payload.userId || !payload.role) {
    throw new UnauthorizedError('JWT missing required identity claims', 'INVALID_TOKEN_CLAIMS');
  }

  return payload;
}

module.exports = {
  hashPassword,
  verifyPassword,
  getDummyPasswordHash,
  generateTempPassword,
  generateOpaqueToken,
  hashToken,
  generateLoginId,
  signJwt,
  verifyJwt,
};
