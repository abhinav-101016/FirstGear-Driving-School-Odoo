'use strict';

const crypto = require('node:crypto');

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new Error('Malformed token encoding');
  }
  const pad = (4 - (str.length % 4)) % 4;
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad), 'base64');
}

/**
 * Verify HS256 JWT tokens matching firstgear-auth-rbac.
 * Blocks alg:none, invalid signatures, expired tokens, and issuer/audience mismatches.
 */
function verifyHs256Jwt(token, { secret, issuer, audience }) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT structure');
  }
  const [encodedHeader, encodedBody, encodedSig] = parts;

  let header;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
  } catch {
    throw new Error('Invalid JWT header');
  }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new Error('Unsupported JWT algorithm or type');
  }

  const signingInput = `${encodedHeader}.${encodedBody}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  const actualSig = base64UrlDecode(encodedSig);
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw new Error('Invalid JWT signature');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(encodedBody).toString('utf8'));
  } catch {
    throw new Error('Invalid JWT payload');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || nowSec >= payload.exp) {
    throw new Error('Token expired');
  }
  if (typeof payload.nbf === 'number' && nowSec < payload.nbf) {
    throw new Error('Token not yet valid');
  }
  if (issuer && payload.iss !== issuer) {
    throw new Error('Invalid token issuer');
  }
  if (audience && payload.aud !== audience) {
    throw new Error('Invalid token audience');
  }
  if (!payload.userId || !payload.role) {
    throw new Error('Token missing userId or role');
  }
  return payload;
}

function signHs256Jwt(claims, { secret, issuer, audience, ttlSec = 3600 }) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...claims,
      jti: crypto.randomUUID(),
      iss: issuer,
      aud: audience,
      iat: nowSec,
      nbf: nowSec,
      exp: nowSec + ttlSec,
    })
  );
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

module.exports = { verifyHs256Jwt, signHs256Jwt };
