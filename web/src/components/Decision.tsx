import { useQueryClient } from '@tanstack/react-query';
import { Check, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { EntityForm } from './form';
import { Badge, Button, Modal, type Tone, useErrorText, useToast } from './ui';

const TONE: Record<string, Tone> = { PENDING: 'warn', APPROVED: 'good', REJECTED: 'bad', CANCELLED: 'neutral' };
export const REQUEST_STATUSES = Object.keys(TONE);
export const RequestStatus = ({ status }: { status: string }) => {
  const { t } = useTranslation();
  return <Badge tone={TONE[status]}>{t(`enums.requestStatus.${status}`)}</Badge>;
};

/** Approve, reject, and cancel buttons for any request that follows the approval flow. */
export const DecisionButtons = ({ path, row, permission, canWithdraw = false }: {
  path: string; row: { id: string; status: string; employee: { id: string } }; permission: string;
  /** Whether the employee concerned may take a pending request back. */
  canWithdraw?: boolean;
}) => {
  const { t } = useTranslation();
  const { user, can } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [rejecting, setRejecting] = useState(false);
  const scope = user!.permissions[permission];
  const own = row.employee.id === user!.employeeId;
  const canDecide = can(permission) && !(own && scope === 'branch');
  const act = (action: string, message: string, body = {}) =>
    api.post(`${path}/${row.id}/${action}`, body).then(async () => { toast(message); await client.invalidateQueries(); });
  const quick = (action: string, message: string) => void act(action, message).catch((e) => toast(errorText(e), 'bad'));
  const pending = row.status === 'PENDING';
  return (
    <>
      {pending && canDecide && (
        <>
          <Button onClick={() => quick('approve', t('leaves.approved'))}><Check size={16} />{t('common.approve')}</Button>
          <Button onClick={() => setRejecting(true)}><X size={16} />{t('common.reject')}</Button>
        </>
      )}
      {((pending && own && canWithdraw) || (row.status === 'APPROVED' && canDecide)) && (
        <Button variant="ghost" aria-label={t('leaves.cancel')} title={t('leaves.cancel')} onClick={() => quick('cancel', t('leaves.cancelled'))}><Undo2 size={16} /></Button>
      )}
      {rejecting && (
        <Modal title={t('common.reject')} onClose={() => setRejecting(false)}>
          <EntityForm submitLabel={t('common.reject')} onCancel={() => setRejecting(false)} fields={[{ name: 'note', label: t('leaves.note'), type: 'textarea' }]}
            onSubmit={async (v) => { await act('reject', t('leaves.rejected'), v); setRejecting(false); }} />
        </Modal>
      )}
    </>
  );
};
