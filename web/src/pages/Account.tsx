import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EntityForm } from '../components/form';
import { PageHeader, useToast } from '../components/ui';
import { api, setAccessToken } from '../lib/api';

export default function Account() {
  const { t } = useTranslation();
  const toast = useToast();
  const [version, setVersion] = useState(0); // remounts the form to empty it
  return (
    <>
      <PageHeader title={t('account.title')} />
      <div className="card pad narrow">
        <EntityForm key={version} submitLabel={t('account.change')}
          fields={[
            { name: 'currentPassword', label: t('account.current'), type: 'password', required: true, wide: true },
            { name: 'newPassword', label: t('account.next'), type: 'password', required: true, wide: true, hint: t('account.hint') },
          ]}
          onSubmit={async (v) => {
            const s = await api.post<{ accessToken: string }>('/auth/change-password', v);
            setAccessToken(s.accessToken);
            toast(t('account.changed'));
            setVersion((n) => n + 1);
          }} />
      </div>
    </>
  );
}
