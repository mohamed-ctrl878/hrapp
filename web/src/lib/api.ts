export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

export interface Meta { total: number; page: number; pageSize: number; pages: number }
export interface Envelope<T> { data: T; meta?: Meta }

/** Kept in memory only, so injected scripts cannot read it from storage. */
let accessToken: string | null = null;
let onSessionEnd = () => {};
let refreshing: Promise<boolean> | null = null;

export const setAccessToken = (token: string | null) => void (accessToken = token);
export const getAccessToken = () => accessToken;
export const setSessionEndHandler = (fn: () => void) => void (onSessionEnd = fn);

const send = (path: string, method: string, body?: unknown) => {
  const isForm = body instanceof FormData;
  return fetch(`/api/v1${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, 'NETWORK', 'Network error');
  });
};

const toError = async (res: Response) => {
  const json = await res.json().catch(() => null);
  return new ApiError(res.status, json?.error?.code ?? 'UNKNOWN', json?.error?.message ?? res.statusText, json?.error?.details);
};

/** One refresh at a time, shared by every request that hit a 401. */
const refresh = () =>
  (refreshing ??= send('/auth/refresh', 'POST')
    .then(async (res) => {
      // A server that is restarting has not refused the session.
      if (res.status >= 500) throw await toError(res);
      if (!res.ok) return false;
      accessToken = (await res.json()).data.accessToken;
      return true;
    })
    .finally(() => (refreshing = null)));

const request = async (path: string, method: string, body?: unknown): Promise<Response> => {
  let res = await send(path, method, body);
  if (res.status === 401 && accessToken) {
    if (await refresh()) res = await send(path, method, body);
    else {
      accessToken = null;
      onSessionEnd();
    }
  }
  if (!res.ok) throw await toError(res);
  return res;
};

export const fetchEnvelope = async <T>(path: string, method = 'GET', body?: unknown): Promise<Envelope<T>> => {
  const res = await request(path, method, body);
  return res.status === 204 ? ({ data: undefined } as Envelope<T>) : res.json();
};

export const api = {
  get: async <T>(path: string) => (await fetchEnvelope<T>(path)).data,
  post: async <T>(path: string, body: unknown = {}) => (await fetchEnvelope<T>(path, 'POST', body)).data,
  put: async <T>(path: string, body: unknown) => (await fetchEnvelope<T>(path, 'PUT', body)).data,
  patch: async <T>(path: string, body: unknown) => (await fetchEnvelope<T>(path, 'PATCH', body)).data,
  delete: async (path: string, body?: unknown) => void (await fetchEnvelope(path, 'DELETE', body)),
  blob: async (path: string) => (await request(path, 'GET')).blob(),
  /** Downloads through the authenticated client, since a plain link cannot carry the token. */
  download: async (path: string, filename: string) => {
    const url = URL.createObjectURL(await api.blob(path));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

export const query = (params: Record<string, string | number | undefined | null>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : '';
};
