import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import i18n from '../i18n';
import { api, setAccessToken, setSessionEndHandler } from '../lib/api';

export type Scope = 'all' | 'branch' | 'self';
export interface SessionUser {
  id: string; email: string; name: string; role: string; language: string;
  branchId: string | null; employeeId: string | null; permissions: Record<string, Scope | undefined>;
}
interface Session { accessToken: string; user: SessionUser }

interface AuthValue {
  user: SessionUser | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  can: (permission: string) => boolean;
}

export const AuthContext = createContext<AuthValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const client = useQueryClient();

  useEffect(() => {
    const end = () => {
      setAccessToken(null);
      setUser(null);
      client.clear(); // never show one user's data to the next
    };
    setSessionEndHandler(end);
    api.post<Session>('/auth/refresh')
      .then((s) => {
        setAccessToken(s.accessToken);
        setUser(s.user);
        void i18n.changeLanguage(s.user.language);
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [client]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      ready,
      can: (p) => Boolean(user?.permissions[p]),
      signIn: async (email, password) => {
        const s = await api.post<Session>('/auth/login', { email, password });
        setAccessToken(s.accessToken);
        setUser(s.user);
        await i18n.changeLanguage(s.user.language);
      },
      signOut: async () => {
        await api.post('/auth/logout').catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        client.clear();
      },
    }),
    [user, ready, client],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth needs AuthProvider');
  return value;
};
