import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EntityForm, type Values } from '../components/form';
import { ErrorNote, PageHeader, useToast } from '../components/ui';
import { api } from '../lib/api';

export default function Settings() {
  const { t } = useTranslation();
  const toast = useToast();
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Values>('/settings') });
  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="card pad narrow">
        {error && <ErrorNote error={error} />}
        {data && (
          <EntityForm initial={data}
            fields={Object.entries(data).map(([name, value]) => ({
              name, label: t(`settings.${name}`), type: typeof value === 'boolean' ? 'checkbox' as const : 'number' as const, required: true, wide: true,
            }))}
            onSubmit={async (v) => {
              client.setQueryData(['settings'], await api.put('/settings', v));
              toast(t('common.saved'));
            }} />
        )}
      </div>
    </>
  );
}
