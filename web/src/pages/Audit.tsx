import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CrudPage } from '../components/CrudPage';
import { Button, Modal } from '../components/ui';
import { formatDateTime } from '../lib/format';

interface Entry { id: string; createdAt: string; userName: string; action: string; entity: string; before: object | null; after: object | null; redacted?: boolean }

/** The change log: all of it, or the changes to one record. */
export const AuditLog = ({ entityId }: { entityId?: string }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Entry | null>(null);
  return (
    <>
      <CrudPage<Entry> embedded={Boolean(entityId)} initialFilters={entityId ? { entityId } : undefined} title={t(entityId ? 'profile.changes' : 'audit.title')} path="/audit-logs"
        filters={[...(entityId ? [] : [{ name: 'entity', label: t('audit.entity') }]), { name: 'from', label: t('common.from'), type: 'date' }, { name: 'to', label: t('common.to'), type: 'date' }]}
        columns={[
          { key: 'createdAt', label: t('audit.when'), render: (r) => formatDateTime(r.createdAt) },
          { key: 'userName', label: t('audit.who') },
          { key: 'action', label: t('audit.action'), render: (r) => <code>{r.action}</code> },
          { key: 'entity', label: t('audit.entity'), render: (r) => <code>{r.entity}</code> },
        ]}
        rowActions={(r) => (r.redacted ? <span className="muted">{t('audit.redacted')}</span> : <Button onClick={() => setOpen(r)}>{t('audit.details')}</Button>)} />
      {open && (
        <Modal wide title={t('audit.details')} onClose={() => setOpen(null)}>
          <div className="diff">
            <div><h3>{t('audit.before')}</h3><pre dir="ltr">{open.before ? JSON.stringify(open.before, null, 2) : '—'}</pre></div>
            <div><h3>{t('audit.after')}</h3><pre dir="ltr">{open.after ? JSON.stringify(open.after, null, 2) : '—'}</pre></div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default function Audit() {
  return <AuditLog />;
}
