import type { Role } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { signAccessToken } from '../src/lib/tokens.js';

export const app = createApp();
let n = 0;
export const unique = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

export const createUser = (role: Role, data: { branchId?: string; employeeId?: string } = {}) =>
  prisma.user.create({ data: { email: `${unique()}@test.local`, name: role, role, passwordHash: 'not-a-hash', ...data } });

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** A request client signed in as the given user. */
export const as = (user: { id: string }) => {
  const token = signAccessToken(user.id);
  const call = (m: Method) => (path: string, body?: object) => {
    const r = request(app)[m](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    return body ? r.send(body) : r;
  };
  return { get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), delete: call('delete') };
};

export const createBranch = (data: object = {}) => prisma.branch.create({ data: { code: unique(), name: `Branch ${unique()}`, ...data } });

export const createEmployee = async (data: { branchId?: string } & Record<string, unknown> = {}) =>
  prisma.employee.create({
    data: {
      code: unique(), name: `Employee ${unique()}`, nationalId: unique().padEnd(8, '0'), hireDate: new Date('2024-01-01'),
      ...data, branchId: data.branchId ?? (await createBranch()).id,
    },
  });
