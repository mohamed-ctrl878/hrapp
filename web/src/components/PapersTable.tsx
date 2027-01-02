import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { branchSource, departmentSource, localName } from '../lib/options';
import type { Employee } from '../pages/Employees';
import { CrudPage } from './CrudPage';
import { type DocumentType, PapersBadge, PaperState, UploadDialog, useDocumentTypes } from './Documents';
import { Badge, Button } from './ui';

/** Who has handed in which paper: one row per employee, one column per required paper. */
export const PapersTable = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('employees.write');
  const types = useDocumentTypes();
  const [uploading, setUploading] = useState<Employee | null>(null);
  return (
    <>
      <CrudPage<Employee> embedded title={t('papers.title')} path="/employees" searchable
        filters={[
          { name: 'papers', label: t('papers.state'), type: 'select', options: [{ value: 'missing', label: t('papers.incomplete') }, { value: 'complete', label: t('papers.complete') }] },
          { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, clears: ['departmentId'] },
          { name: 'departmentId', label: t('org.department'), type: 'select', source: departmentSource },
        ]}
        columns={[
          { key: 'name', label: t('common.name'), render: (e) => <Link to={`/employees/${e.id}?tab=documents`}>{localName(e)}</Link> },
          { key: 'branch', label: t('org.branch'), render: (e) => localName(e.branch) },
          { key: 'papers', label: t('papers.state'), render: (e) => <PapersBadge papers={e.papers} /> },
          ...(types ?? []).filter((d) => d.isRequired && d.isActive).map((d) => ({ key: d.id, label: localName(d), render: (e: Employee) => <PaperState papers={e.papers} typeId={d.id} /> })),
        ]}
        rowActions={canWrite ? (e) => <Button onClick={() => setUploading(e)}><Upload size={16} />{t('papers.upload')}</Button> : undefined} />
      {uploading && <UploadDialog employeeId={uploading.id} employeeName={localName(uploading)} typeId={uploading.papers.missing[0]} onClose={() => setUploading(null)} />}
    </>
  );
};

/** HR's list of papers, and which of them everyone must have. */
export const DocumentTypes = () => {
  const { t } = useTranslation();
  return (
    <>
      <p className="muted intro">{t('papers.typesIntro')}</p>
      <CrudPage<DocumentType> embedded title={t('papers.types')} path="/document-types" canWrite canDelete addLabel={t('papers.addType')} nameOf={localName} defaults={{ isRequired: true, isActive: true }}
        columns={[
          { key: 'name', label: t('common.name'), render: localName },
          { key: 'isRequired', label: t('papers.requirement'), render: (d) => <Badge tone={d.isRequired ? 'info' : 'neutral'}>{t(d.isRequired ? 'papers.isRequired' : 'papers.optional')}</Badge> },
          { key: 'isActive', label: t('common.status'), render: (d) => t(d.isActive ? 'common.active' : 'common.inactive') },
        ]}
        fields={[
          { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
          { name: 'isRequired', label: t('papers.requiredOfAll'), type: 'checkbox' }, { name: 'isActive', label: t('common.active'), type: 'checkbox' },
        ]} />
    </>
  );
};
