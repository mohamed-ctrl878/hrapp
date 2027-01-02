import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { formatNumber } from '../lib/format';
import { localName, type Named } from '../lib/options';
import { EntityForm } from './form';
import { Button, DataTable, ErrorNote, Modal } from './ui';

export interface Balance { leaveType: Named; year: number; entitled: number | null; used: number; remaining: number | null }

export const LeaveBalances = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const canAdjust = useAuth().can('leaves.configure');
  const client = useQueryClient();
  const [editing, setEditing] = useState<Balance | null>(null);
  const path = `/leave-balances/${employeeId}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Balance[]>(path) });
  if (error) return <ErrorNote error={error} />;
  const amount = (n: number | null) => (n === null ? t('leaves.unlimited') : formatNumber(n));
  return (
    <div className="card">
      <DataTable rows={data} loading={isLoading} rowKey={(b) => b.leaveType.id}
        columns={[
          { key: 'type', label: t('leaves.type'), render: (b) => localName(b.leaveType) },
          { key: 'entitled', label: t('leaves.entitled'), numeric: true, render: (b) => amount(b.entitled) },
          { key: 'used', label: t('leaves.used'), numeric: true, render: (b) => formatNumber(b.used) },
          { key: 'remaining', label: t('leaves.remaining'), numeric: true, render: (b) => <strong>{amount(b.remaining)}</strong> },
        ]}
        actions={canAdjust ? (b) => b.entitled !== null && <Button variant="ghost" aria-label={t('leaves.adjust')} onClick={() => setEditing(b)}><Pencil size={16} /></Button> : undefined} />
      {editing && (
        <Modal title={`${t('leaves.adjust')} · ${localName(editing.leaveType)}`} onClose={() => setEditing(null)}>
          <EntityForm initial={{ entitled: editing.entitled }} onCancel={() => setEditing(null)} fields={[{ name: 'entitled', label: t('leaves.entitled'), type: 'number', required: true, min: 0, step: '1', wide: true }]}
            onSubmit={async (v) => {
              await api.put(path, { ...v, leaveTypeId: editing.leaveType.id, year: editing.year });
              setEditing(null);
              await client.invalidateQueries({ queryKey: [path] });
            }} />
        </Modal>
      )}
    </div>
  );
};
