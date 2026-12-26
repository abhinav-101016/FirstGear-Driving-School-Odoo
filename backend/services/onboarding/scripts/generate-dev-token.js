import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const role = process.argv[2] || 'OFFICE_STAFF';
const userId = process.argv[3] || '00000000-0000-0000-0000-000000000001';
const linkedLearnerId = process.argv[4] || undefined;

const token = jwt.sign(
  {
    userId,
    role,
    ...(linkedLearnerId ? { linkedLearnerId } : {}),
  },
  env.JWT_SECRET,
  {
    issuer: env.JWT_ISSUER,
    expiresIn: '8h',
  }
);

console.log(token);
