import type { User } from '@prisma/client';
import * as argon2 from '@node-rs/argon2';
import { type CookieOptions, type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { audit } from '../../lib/audit.js';
import { badRequest, unauthorized } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { permissionsOf } from '../../lib/rbac.js';
import { hashToken, randomToken, signAccessToken } from '../../lib/tokens.js';
import { type AuthUser, authenticate } from '../../middleware/auth.js';
import { passwordSchema } from '../users/schemas.js';

const COOKIE = 'hrms_refresh';
/** Two tabs may refresh at once; a token replaced this recently is not treated as stolen. */
const ROTATION_GRACE_MS = 10_000;

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: config.NODE_ENV === 'production',
  path: '/api/v1/auth',
};

const profile = (u: AuthUser | User) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, language: u.language,
  branchId: u.branchId, employeeId: u.employeeId, permissions: permissionsOf(u.role),
});

const startSession = async (res: Response, user: User) => {
  const token = randomToken();
  const maxAge = config.REFRESH_TOKEN_DAYS * 86_400_000;
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + maxAge) } });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge });
  return { accessToken: signAccessToken(user.id), user: profile(user) };
};

const revokeAll = (userId: string) =>
  prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(0) } });

// Verified when the email is unknown, so response time does not reveal which accounts exist.
const dummyHash = argon2.hash('no-such-user');

export const authRoutes = () => {
  const router = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: config.LOGIN_RATE_LIMIT,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts. Try again later.' } });
    },
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const body = z.object({ email: z.string().trim().toLowerCase(), password: z.string() }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const valid = await argon2.verify(user?.passwordHash ?? (await dummyHash), body.password);
    if (!user || !valid || !user.isActive) throw unauthorized('BAD_CREDENTIALS', 'Wrong email or password');
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    res.json({ data: await startSession(res, user) });
  });

  router.post('/refresh', async (req, res) => {
    const token: unknown = req.cookies[COOKIE];
    if (typeof token !== 'string') throw unauthorized();
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!stored || stored.expiresAt < new Date() || !stored.user.isActive) throw unauthorized();
    if (stored.revokedAt && Date.now() - stored.revokedAt.getTime() > ROTATION_GRACE_MS) {
      await revokeAll(stored.userId); // an old token came back: assume it was stolen
      throw unauthorized('SESSION_REVOKED', 'This session has ended');
    }
    if (!stored.revokedAt) await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    res.json({ data: await startSession(res, stored.user) });
  });

  router.post('/logout', async (req, res) => {
    const token: unknown = req.cookies[COOKIE];
    // Epoch, not now, so the rotation grace period cannot revive a session that was logged out.
    if (typeof token === 'string') await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(token) }, data: { revokedAt: new Date(0) } });
    res.clearCookie(COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', authenticate, (req, res) => {
    res.json({ data: profile(req.user) });
  });

  router.patch('/me', authenticate, async (req, res) => {
    const data = z.object({ language: z.enum(['ar', 'en']) }).parse(req.body);
    res.json({ data: profile(await prisma.user.update({ where: { id: req.user.id }, data })) });
  });

  router.post('/change-password', authenticate, async (req, res) => {
    const body = z.object({ currentPassword: z.string(), newPassword: passwordSchema }).parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!(await argon2.verify(user.passwordHash, body.currentPassword))) throw badRequest('WRONG_PASSWORD', 'The current password is wrong');
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(body.newPassword) } });
    await revokeAll(user.id);
    await audit(prisma, req, { action: 'CHANGE_PASSWORD', entity: 'User', entityId: user.id });
    res.json({ data: await startSession(res, user) });
  });

  return router;
};
