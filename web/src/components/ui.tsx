import { X } from 'lucide-react';
import { type ButtonHTMLAttributes, createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, type Meta } from '../lib/api';

export const Button = ({ variant = 'default', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'ghost' }) => (
  <button type="button" {...p} className={`btn btn-${variant} ${p.className ?? ''}`} />
);

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => <span className={`badge badge-${tone}`}>{children}</span>;

export const PageHeader = ({ title, icon, children }: { title: string; icon?: ReactNode; children?: ReactNode }) => (
  <header className="page-header">
    {icon ? <div className="page-title">{icon}<h1>{title}</h1></div> : <h1>{title}</h1>}
    <div className="page-actions">{children}</div>
  </header>
);

export const useErrorText = () => {
  const { t, i18n } = useTranslation();
  return useCallback(
    (e: unknown) => {
      if (!(e instanceof ApiError)) return t('errors.UNKNOWN');
      const text = i18n.exists(`errors.${e.code}`) ? t(`errors.${e.code}`) : e.message;
      const fields = Array.isArray(e.details) ? e.details.map((d) => (typeof d === 'string' ? d : d?.path)).filter(Boolean).join(', ') : '';
      return fields && ['VALIDATION_ERROR', 'MAIL_REJECTED'].includes(e.code) ? `${text} (${fields})` : text;
    },
    [t, i18n],
  );
};

export const ErrorNote = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => {
  const text = useErrorText();
  const { t } = useTranslation();
  return (
    <div className="error-note" role="alert">
      {text(error)}
      {onRetry && <Button onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
};

export const Modal = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();
  useEffect(() => {
    const d = ref.current;
    d?.showModal?.();
    return () => d?.close?.();
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'modal modal-wide' : 'modal'} aria-label={title} open={typeof HTMLDialogElement.prototype.showModal === 'function' ? undefined : true}
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="modal-head">
        <h2>{title}</h2>
        <Button variant="ghost" aria-label={t('common.close')} onClick={onClose}><X size={18} /></Button>
      </div>
      {children}
    </dialog>
  );
};

export interface Column<T> { key: string; label: string; render?: (row: T) => ReactNode; numeric?: boolean }

export const DataTable = <T extends object>({ columns, rows, rowKey, actions, loading }: {
  columns: Column<T>[]; rows: T[] | undefined; rowKey: (row: T) => string; actions?: (row: T) => ReactNode; loading?: boolean;
}) => {
  const { t } = useTranslation();
  if (loading && !rows) return <p className="muted pad">{t('common.loading')}</p>;
  if (!rows?.length) return <p className="empty">{t('common.empty')}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key} className={c.numeric ? 'num' : undefined}>{c.label}</th>)}
            {actions && <th className="col-actions"><span className="sr-only">{t('common.actions')}</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => {
                const raw = (row as Record<string, unknown>)[c.key];
                return <td key={c.key} className={c.numeric ? 'num' : undefined}>{c.render ? c.render(row) : raw === null || raw === undefined || raw === '' ? '—' : String(raw)}</td>;
              })}
              {actions && <td className="col-actions"><div className="row-actions">{actions(row)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const Pagination = ({ meta, onPage }: { meta?: Meta; onPage: (page: number) => void }) => {
  const { t } = useTranslation();
  if (!meta) return null;
  return (
    <nav className="pagination">
      <span className="muted">{t('common.total', { total: meta.total })}</span>
      {meta.pages > 1 && (
        <>
          <Button disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>{t('common.previous')}</Button>
          <span>{t('common.pageOf', { page: meta.page, pages: meta.pages })}</span>
          <Button disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)}>{t('common.next')}</Button>
        </>
      )}
    </nav>
  );
};

const ToastContext = createContext<(message: string, tone?: 'good' | 'bad') => void>(() => {});
export const useToast = () => useContext(ToastContext);
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: string }[]>([]);
  const push = useCallback((message: string, tone: 'good' | 'bad' = 'good') => {
    const id = Date.now() + Math.random();
    setToasts((l) => [...l, { id, message, tone }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status">{toasts.map((x) => <div key={x.id} className={`toast toast-${x.tone}`}>{x.message}</div>)}</div>
    </ToastContext.Provider>
  );
};
