import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { EntityForm, type FieldDef, type Values } from './form';
import { Modal, useToast } from './ui';

/** Chooses reports, filters, and recipients, and sends one message. */
export const EmailReports = ({ names, initial, fields, onClose }: {
  names: string[]; initial: Values; fields: { period: FieldDef[]; groupBy: FieldDef; who: FieldDef[]; status: FieldDef }; onClose: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  // Each filter shows only while a chosen report uses it.
  const when = (...used: string[]) => (v: Values) => ((v.reports as string[] | undefined) ?? []).some((r) => used.includes(r));
  const daily = ['attendance', 'lateness', 'leaves', 'penalties'];

  const send = async ({ recipients, reports, format, note, ...filters }: Values) => {
    const result = await api.post<Record<string, number>>('/reports/email', {
      to: String(recipients).split(/[\s,;،]+/).filter(Boolean), reports, format, note, lang: i18n.language,
      filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== null)),
    });
    onClose();
    toast(t('reports.sent', result));
  };
  return (
    <Modal title={t('reports.emailTitle')} onClose={onClose}>
      <EntityForm submitLabel={t('reports.send')} onCancel={onClose} onSubmit={send} initial={{ format: 'xlsx', ...initial }}
        fields={[
          { name: 'recipients', label: t('reports.to'), required: true, wide: true, hint: t('reports.toHint') },
          { name: 'reports', label: t('reports.include'), type: 'multiselect', options: names.map((value) => ({ value, label: t(`reports.${value}`) })) },
          ...fields.period.map((f) => ({ ...f, visible: when(...daily) })),
          { name: 'month', label: t('reports.payrollMonth'), type: 'month', required: true, visible: when('payroll') },
          { ...fields.groupBy, visible: when('attendance') },
          ...fields.who.map((f) => (f.name === 'branchId' ? f : { ...f, visible: when(...daily), hint: names.includes('payroll') ? t('reports.employeeHint') : undefined })),
          { ...fields.status, visible: when('penalties', 'leaves'), hint: t('reports.statusHint') },
          { name: 'format', label: t('reports.format'), type: 'select', required: true, options: [{ value: 'xlsx', label: t('reports.excel') }, { value: 'pdf', label: t('reports.pdf') }] },
          { name: 'note', label: t('reports.note'), type: 'textarea' },
        ]} />
    </Modal>
  );
};
