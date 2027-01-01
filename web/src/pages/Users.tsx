import { useTranslation } from 'react-i18next';
import { CrudPage } from '../components/CrudPage';
import { Badge } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { branchSource, enumOptions, localName, type Named } from '../lib/options';

interface User { id: string; name: string; email: string; role: string; isActive: boolean; branch: Named | null; employee: { code: string } | null; lastLoginAt: string | null }
export const ROLES = ['HR_MANAGER', 'BRANCH_MANAGER', 'EMPLOYEE', 'SYSTEM_ADMIN'];

export default function Users() {
  const { t } = useTranslation();
  const roles = enumOptions('role', ROLES);
  return (
    <CrudPage<User>
      title={t('users.title')} path="/users" addLabel={t('users.add')} canWrite searchable
      filters={[{ name: 'role', label: t('users.role'), type: 'select', options: roles }]}
      columns={[
        { key: 'name', label: t('common.name') },
        { key: 'email', label: t('auth.email') },
        { key: 'role', label: t('users.role'), render: (u) => t(`enums.role.${u.role}`) },
        { key: 'branch', label: t('org.branch'), render: (u) => localName(u.branch) },
        { key: 'isActive', label: t('common.status'), render: (u) => <Badge tone={u.isActive ? 'good' : 'neutral'}>{t(u.isActive ? 'common.active' : 'common.inactive')}</Badge> },
        { key: 'lastLoginAt', label: t('users.lastLogin'), render: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : t('users.never')) },
      ]}
      toValues={(u) => ({ ...u, employeeCode: u.employee?.code })}
      defaults={{ isActive: true, language: 'ar' }}
      fields={(editing) => [
        { name: 'name', label: t('common.name'), required: true },
        { name: 'email', label: t('auth.email'), type: 'email', required: true },
        { name: 'role', label: t('users.role'), type: 'select', options: roles, required: true },
        { name: 'language', label: t('users.language'), type: 'select', options: enumOptions('language', ['ar', 'en']), required: true },
        { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, required: true, wide: true, visible: (v) => v.role === 'BRANCH_MANAGER' },
        { name: 'employeeCode', label: t('users.employeeCode'), required: true, wide: true, visible: (v) => v.role === 'EMPLOYEE' },
        { name: 'password', label: editing ? t('users.passwordEdit') : t('auth.password'), type: 'password', required: !editing, hint: t('account.hint'), wide: true },
        { name: 'isActive', label: t('common.active'), type: 'checkbox' },
      ]}
    />
  );
}
