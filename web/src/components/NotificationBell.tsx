import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, fetchEnvelope, getAccessToken, type Meta } from '../lib/api';
import { formatDateTime, formatNumber } from '../lib/format';
import { Button, useToast } from './ui';

interface Item { id: string; type: string; data: Record<string, string>; readAt: string | null; createdAt: string }

/** Where each kind of notification leads. */
const LINKS: [prefix: string, path: string][] = [['DEVICE', '/devices'], ['PAYROLL', '/payroll'], ['PAYSLIP', '/me?tab=payslips'], ['LEAVE', '/leaves'], ['PENALTY', '/penalties'], ['PERMISSION', '/leaves?tab=permissions']];

export const NotificationBell = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: () => fetchEnvelope<Item[]>('/notifications') });
  const unread = (data?.meta as (Meta & { unread: number }) | undefined)?.unread ?? 0;
  const text = (n: Item) => t(`notifications.types.${n.type}`, n.data);

  const latest = useRef({ text, toast });
  useEffect(() => { latest.current = { text, toast }; });

  useEffect(() => {
    const socket = io({ auth: (cb) => cb({ token: getAccessToken() }) });
    socket.on('notification', (n: Item) => {
      latest.current.toast(latest.current.text(n));
      // The event also means that some list on screen is out of date.
      void client.invalidateQueries();
    });
    socket.on('connect_error', () => {
      if (socket.active) return; // a network problem; the client retries by itself
      // Refused, most likely by an expired token. Any API call renews it.
      void api.get('/auth/me').then(() => socket.connect()).catch(() => undefined);
    });
    return () => void socket.close();
  }, [client]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const refresh = () => client.invalidateQueries({ queryKey: ['notifications'] });
  const visit = async (n: Item) => {
    setOpen(false);
    const link = LINKS.find(([prefix]) => n.type.startsWith(prefix));
    if (link) void navigate(link[1]);
    if (!n.readAt) await api.post(`/notifications/${n.id}/read`).then(refresh).catch(() => undefined);
  };

  return (
    <div className="bell" ref={box}>
      <Button variant="ghost" aria-label={t('notifications.open', { count: unread })} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={18} />{unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : formatNumber(unread)}</span>}
      </Button>
      {open && (
        <div className="bell-panel">
          <div className="bell-head"><strong>{t('notifications.title')}</strong>{unread > 0 && <Button variant="ghost" onClick={() => void api.post('/notifications/read-all').then(refresh)}>{t('notifications.readAll')}</Button>}</div>
          {data?.data.length ? data.data.map((n) => (
            <button key={n.id} type="button" className={n.readAt ? 'bell-item' : 'bell-item unread'} onClick={() => void visit(n)}>
              {text(n)}<small className="muted">{formatDateTime(n.createdAt)}</small>
            </button>
          )) : <p className="empty">{t('notifications.empty')}</p>}
        </div>
      )}
    </div>
  );
};
