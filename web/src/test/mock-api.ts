import { vi } from 'vitest';
import type { Scope } from '../auth/AuthContext';

type Handler = (body: unknown, url: URL) => unknown;
/** Stubs fetch. Keys look like `GET /users`; an unknown call answers 404. Returns the recorded calls. */
export const mockApi = (handlers: Record<string, Handler>) => {
  const calls: { key: string; url: URL; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, 'http://localhost');
    const key = `${init.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, url, body });
    const result = handlers[key]?.(body, url);
    if (result instanceof Response) return result;
    if (result === undefined) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: key } }), { status: 404 });
    return new Response(JSON.stringify(result), { status: 200 });
  }));
  return calls;
};

export const errorResponse = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: code } }), { status });

export const session = (permissions: Record<string, Scope>, role = 'HR_MANAGER') => ({
  data: { accessToken: 'token', user: { id: 'u1', email: 'a@b.c', name: 'Mona', role, language: 'en', branchId: null, employeeId: null, permissions } },
});
export const list = <T>(rows: T[]) => ({ data: rows, meta: { total: rows.length, page: 1, pageSize: 20, pages: 1 } });
