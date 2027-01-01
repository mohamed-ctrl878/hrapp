import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatMoney, formatMonth, today } from '../lib/format';
import { enumOptions, localName, type Named } from '../lib/options';
import { CrudPage } from './CrudPage';
import { EntityForm } from './form';
import { Badge, Button, DataTable, ErrorNote, Modal } from './ui';

interface Salary { history: { id: string; baseSalary: string; effectiveMonth: string }[]; outsideBand: boolean }
interface Component extends Named { employeeId: string; type: string; amount: string; startMonth: string; endMonth: string | null }

export const SalaryTab = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const path = `/payroll/salaries/${employeeId}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Salary>(path) });
  return (
    <>
      <div className="section-head">
        <h2>{t('payroll.history')}{data?.outsideBand && <> <Badge tone="warn">{t('payroll.outsideBand')}</Badge></>}</h2>
        <Button variant="primary" onClick={() => setAdding(true)}><Plus size={16} />{t('payroll.setSalary')}</Button>
      </div>
      <div className="card">
        {error ? <ErrorNote error={error} /> : (
          <DataTable rows={data?.history} loading={isLoading} rowKey={(h) => h.id}
            columns={[
              { key: 'effectiveMonth', label: t('payroll.effectiveMonth'), render: (h) => formatMonth(h.effectiveMonth) },
              { key: 'baseSalary', label: t('payroll.base'), numeric: true, render: (h) => formatMoney(h.baseSalary) },
            ]} />
        )}
      </div>
      <div className="spaced">
        <CrudPage<Component> embedded title={t('payroll.components')} path="/payroll/components" canWrite canDelete initialFilters={{ employeeId }} nameOf={localName} defaults={{ type: 'ALLOWANCE', startMonth: today().slice(0, 7) }}
          toValues={(c) => ({ ...c, startMonth: c.startMonth.slice(0, 7), endMonth: c.endMonth?.slice(0, 7) })} toBody={(v) => ({ ...v, employeeId })}
          columns={[
            { key: 'type', label: t('payroll.componentType'), render: (c) => t(`enums.componentType.${c.type}`) },
            { key: 'name', label: t('common.name'), render: localName },
            { key: 'amount', label: t('payroll.amount'), numeric: true, render: (c) => formatMoney(c.amount) },
            { key: 'startMonth', label: t('payroll.startMonth'), render: (c) => formatMonth(c.startMonth) },
            { key: 'endMonth', label: t('payroll.endMonth'), render: (c) => (c.endMonth ? formatMonth(c.endMonth) : t('shifts.open')) },
          ]}
          fields={[
            { name: 'type', label: t('payroll.componentType'), type: 'select', required: true, options: enumOptions('componentType', ['ALLOWANCE', 'INCENTIVE', 'DEDUCTION']) },
            { name: 'amount', label: t('payroll.amount'), type: 'number', required: true, min: 0.01 },
            { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
            { name: 'startMonth', label: t('payroll.startMonth'), type: 'month', required: true }, { name: 'endMonth', label: t('payroll.endMonth'), type: 'month', hint: t('payroll.endHint') },
          ]} />
      </div>
      {adding && (
        <Modal title={t('payroll.setSalary')} onClose={() => setAdding(false)}>
          <EntityForm initial={{ baseSalary: data?.history[0]?.baseSalary, effectiveMonth: today().slice(0, 7) }} onCancel={() => setAdding(false)}
            fields={[{ name: 'baseSalary', label: t('payroll.base'), type: 'number', required: true, min: 0.01 }, { name: 'effectiveMonth', label: t('payroll.effectiveMonth'), type: 'month', required: true }]}
            onSubmit={async (v) => { await api.post(path, v); setAdding(false); await client.invalidateQueries({ queryKey: [path] }); }} />
        </Modal>
      )}
    </>
  );
};
