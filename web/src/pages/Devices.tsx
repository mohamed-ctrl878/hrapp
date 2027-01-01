import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { EntityForm } from '../components/form';
import { Tabs } from '../components/Tabs';
import { Badge, Button, DataTable, ErrorNote, Modal, PageHeader, useErrorText, useToast } from '../components/ui';
import { api } from '../lib/api';
import { clockError, formatDateTime, formatNumber } from '../lib/format';
import { branchSource, localName, type Named } from '../lib/options';

interface Device { id: string; name: string; ip: string; port: number; branch: Named; isActive: boolean; isOnline: boolean; lastSeenAt: string | null; lastError: string | null; clockOffsetMinutes?: number | null }
interface Key { id: string; name: string; prefix: string; lastUsedAt: string | null; revokedAt: string | null }
interface Unmatched { id: string; device?: { name: string; branch: Named }; deviceUserId: string; count: number; lastPunch: string }

const DeviceList = () => {
  const { t } = useTranslation();
  const canManage = useAuth().can('devices.manage');
  const toast = useToast();
  const errorText = useErrorText();
  const sync = (d: Device) => api.post(`/devices/${d.id}/sync`).then(() => toast(t('devices.syncRequested')), (e) => toast(errorText(e), 'bad'));
  return (
    <CrudPage<Device> embedded title={t('devices.devices')} path="/devices" canWrite={canManage} canDelete={canManage} nameOf={(d) => d.name} defaults={{ port: 4370, isActive: true }}
      columns={[
        { key: 'name', label: t('common.name') },
        { key: 'branch', label: t('org.branch'), render: (d) => localName(d.branch) },
        { key: 'ip', label: t('devices.ip'), render: (d) => <bdi dir="ltr">{d.ip}:{d.port}</bdi> },
        { key: 'isOnline', label: t('common.status'), render: (d) => (d.isActive ? <span title={d.lastError ?? undefined}><Badge tone={d.isOnline ? 'good' : 'bad'}>{t(d.isOnline ? 'devices.online' : 'devices.offline')}</Badge></span> : <Badge>{t('common.inactive')}</Badge>) },
        { key: 'clockOffsetMinutes', label: t('devices.clock'), render: (d) => {
          if (!d.clockOffsetMinutes) return '—';
          const { key, time } = clockError(d.clockOffsetMinutes);
          return <span title={t('devices.clockHint')}><Badge tone="bad">{t(key, { time })}</Badge></span>;
        } },
        { key: 'lastSeenAt', label: t('devices.lastSeen'), render: (d) => (d.lastSeenAt ? formatDateTime(d.lastSeenAt) : t('devices.never')) },
        ...(canManage ? [{ key: 'id', label: t('devices.id'), render: (d: Device) => <code className="select-all">{d.id}</code> }] : []),
      ]}
      rowActions={canManage ? (d) => <Button variant="ghost" aria-label={t('devices.sync')} title={t('devices.sync')} disabled={!d.isActive} onClick={() => void sync(d)}><RefreshCw size={16} /></Button> : undefined}
      fields={[
        { name: 'name', label: t('common.name'), required: true },
        { name: 'branchId', label: t('org.branch'), type: 'select', required: true, source: branchSource },
        { name: 'ip', label: t('devices.ip'), required: true },
        { name: 'port', label: t('devices.port'), type: 'number', required: true, min: 1, step: '1' },
        { name: 'serialNumber', label: t('devices.serial'), wide: true },
        { name: 'isActive', label: t('common.active'), type: 'checkbox' },
      ]} />
  );
};

const Keys = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [dialog, setDialog] = useState<'new' | { key: string } | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['/api-keys'], queryFn: () => api.get<Key[]>('/api-keys') });
  const refresh = () => client.invalidateQueries({ queryKey: ['/api-keys'] });
  return (
    <>
      <div className="section-head"><h2>{t('devices.keys')}</h2><Button variant="primary" onClick={() => setDialog('new')}><Plus size={16} />{t('devices.newKey')}</Button></div>
      <div className="card">
        {error ? <ErrorNote error={error} /> : (
          <DataTable rows={data} loading={isLoading} rowKey={(k) => k.id}
            columns={[
              { key: 'name', label: t('common.name') },
              { key: 'prefix', label: t('devices.keys'), render: (k) => <code>{k.prefix}…</code> },
              { key: 'lastUsedAt', label: t('devices.lastUsed'), render: (k) => formatDateTime(k.lastUsedAt) },
            ]}
            actions={(k) => (k.revokedAt ? <Badge>{t('devices.revoked')}</Badge> : <Button onClick={() => void api.delete(`/api-keys/${k.id}`).then(refresh).catch((e) => toast(errorText(e), 'bad'))}>{t('devices.revoke')}</Button>)} />
        )}
      </div>
      {dialog && (
        <Modal title={t('devices.newKey')} onClose={() => setDialog(null)}>
          {dialog === 'new' ? (
            <EntityForm fields={[{ name: 'name', label: t('devices.keyName'), required: true, wide: true }]} onCancel={() => setDialog(null)}
              onSubmit={async (v) => { setDialog(await api.post<{ key: string }>('/api-keys', v)); await refresh(); }} />
          ) : (
            <><p>{t('devices.keyOnce')}</p><pre className="select-all">{dialog.key}</pre></>
          )}
        </Modal>
      )}
    </>
  );
};

const UnmatchedList = () => {
  const { t } = useTranslation();
  const { data, error, isLoading } = useQuery({ queryKey: ['/devices/unmatched'], queryFn: () => api.get<Unmatched[]>('/devices/unmatched') });
  return (
    <>
      <div className="section-head"><h2>{t('devices.unmatched')}</h2></div>
      <p className="muted back">{t('devices.unmatchedHint')}</p>
      <div className="card">
        {error ? <ErrorNote error={error} /> : (
          <DataTable rows={data} loading={isLoading} rowKey={(u) => u.id}
            columns={[
              { key: 'deviceUserId', label: t('devices.number') },
              { key: 'device', label: t('devices.devices'), render: (u) => u.device?.name ?? '—' },
              { key: 'branch', label: t('org.branch'), render: (u) => localName(u.device?.branch) },
              { key: 'count', label: t('devices.count'), numeric: true, render: (u) => formatNumber(u.count) },
              { key: 'lastPunch', label: t('devices.lastPunch'), render: (u) => formatDateTime(u.lastPunch) },
            ]} />
        )}
      </div>
    </>
  );
};

export default function Devices() {
  const { t } = useTranslation();
  const { can } = useAuth();
  return (
    <>
      <PageHeader title={t('devices.title')} />
      <Tabs label={t('devices.title')} tabs={[
        { id: 'devices', label: t('devices.devices'), content: () => <DeviceList /> },
        { id: 'unmatched', label: t('devices.unmatched'), content: () => <UnmatchedList /> },
        ...(can('devices.manage') ? [{ id: 'keys', label: t('devices.keys'), content: () => <Keys /> }] : []),
      ]} />
    </>
  );
}
