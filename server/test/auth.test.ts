import * as argon2 from '@node-rs/argon2';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { as, createUser } from './helpers.js';

const PASSWORD = 'correct-horse-battery';
const email = 'hr@test.local';
let app = createApp();
const login = (body: object = { email, password: PASSWORD }) => request(app).post('/api/v1/auth/login').send(body);
const cookieOf = (res: request.Response) => String(res.headers['set-cookie']).split(';')[0]!;
const refresh = (cookie: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);

beforeAll(async () => {
  await prisma.user.create({ data: { email, name: 'HR', role: 'HR_MANAGER', passwordHash: await argon2.hash(PASSWORD) } });
});

describe('login', () => {
  it('returns an access token and an httpOnly refresh cookie, and no password hash', async () => {
    const res = await login({ email: ' HR@test.local ', password: PASSWORD }).expect(200);
    expect(res.body.data.user.permissions['payroll.manage']).toBe('all');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly.*SameSite=Strict/);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.data.accessToken}`).expect(200);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const a = await login({ email, password: 'wrong' }).expect(401);
    const b = await login({ email: 'ghost@test.local', password: 'wrong' }).expect(401);
    expect(a.body).toEqual(b.body);
  });

  it('blocks repeated failures', async () => {
    app = createApp(); // fresh limiter
    for (let i = 0; i < 10; i++) await login({ email, password: 'wrong' }).expect(401);
    await login().expect(429);
    app = createApp();
  });
});

describe('sessions', () => {
  it('rotates refresh tokens, and ends every session when an old one is replayed', async () => {
    const first = cookieOf(await login());
    const second = cookieOf(await refresh(first).expect(200));
    expect(second).not.toBe(first);
    await refresh(first).expect(200); // two tabs racing, inside the grace period
    await prisma.refreshToken.updateMany({ where: { revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - 60_000) } });
    const replay = await refresh(first).expect(401);
    expect(replay.body.error.code).toBe('SESSION_REVOKED');
    await refresh(second).expect(401);
  });

  it('cannot be revived after logout', async () => {
    const cookie = cookieOf(await login());
    await request(app).post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    await refresh(cookie).expect(401);
  });

  it('rejects missing, forged, and expired access tokens', async () => {
    const me = (t?: string) => request(app).get('/api/v1/auth/me').set(t ? { Authorization: `Bearer ${t}` } : {});
    await me().expect(401);
    await me(jwt.sign({}, 'x'.repeat(32), { subject: 'a' })).expect(401);
    await me(jwt.sign({}, process.env.JWT_SECRET!, { subject: 'a', expiresIn: -1 })).expect(401);
  });

  it('locks a deactivated user out at once', async () => {
    const user = await createUser('HR_MANAGER');
    await as(user).get('/auth/me').expect(200);
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await as(user).get('/auth/me').expect(401);
  });

  it('changes the password only with the current one, and ends other sessions', async () => {
    const res = await login();
    const auth = { Authorization: `Bearer ${res.body.data.accessToken}` };
    const change = (currentPassword: string) =>
      request(app).post('/api/v1/auth/change-password').set(auth).send({ currentPassword, newPassword: 'another-long-password' });
    await change('wrong').expect(400);
    await change(PASSWORD).expect(200);
    await refresh(cookieOf(res)).expect(401);
    await login().expect(401);
    await login({ email, password: 'another-long-password' }).expect(200);
  });

  it('remembers the preferred language', async () => {
    const user = await createUser('EMPLOYEE');
    await as(user).patch('/auth/me', { language: 'en' }).expect(200);
    expect((await as(user).get('/auth/me')).body.data.language).toBe('en');
    await as(user).patch('/auth/me', { language: 'fr' }).expect(400);
  });
});
