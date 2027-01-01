import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { unauthorized } from './errors.js';

export const signAccessToken = (userId: string) =>
  jwt.sign({}, config.JWT_SECRET, { subject: userId, expiresIn: config.ACCESS_TOKEN_MINUTES * 60, algorithm: 'HS256' });

export const verifyAccessToken = (token: string): string => {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'object' && payload.sub) return payload.sub;
  } catch {
    // fall through
  }
  throw unauthorized('TOKEN_INVALID', 'The access token is invalid or has expired');
};

export const randomToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
