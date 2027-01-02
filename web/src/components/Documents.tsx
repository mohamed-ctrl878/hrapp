import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { formatDate, formatNumber } from '../lib/format';
import { listSource, localName, type Named } from '../lib/options';
import { EntityForm } from './form';
import { Badge, Button, DataTable, ErrorNote, Modal, useErrorText, useToast } from './ui';

export interface DocumentType extends Named { isRequired: boolean; isActive: boolean }
/** Ids of the required document types, by their state for one employee. */
export interface Papers { uploaded: string[]; exempt: string[]; missing: string[] }
interface Doc { id: string; type: Named; fileName: string; createdAt: string }

const TYPES = '/document-types?pageSize=100';
export const useDocumentTypes = () => useQuery({ queryKey: [TYPES], queryFn: () => api.get<DocumentType[]>(TYPES) }).data;

export const PapersBadge = ({ papers }: { papers: Papers }) => {
  const { t } = useTranslation();
  return papers.missing.length
    ? <Badge tone="warn">{t('papers.missingCount', { count: formatNumber(papers.missing.length) })}</Badge>
    : <Badge tone="good">{t('papers.complete')}</Badge>;
};

/** Uploads one document, for the given type or one to choose. */
export const UploadDialog = ({ employeeId, employeeName, typeId, onClose }: { employeeId: string; employeeName?: string; typeId?: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const toast = useToast();
  return (
    <Modal title={employeeName ? `${t('employees.upload')} · ${employeeName}` : t('employees.upload')} onClose={onClose}>
      <EntityForm initial={{ typeId }} onCancel={onClose} submitLabel={t('papers.upload')}
        fields={[
          { name: 'typeId', label: t('employees.documentType'), type: 'select', required: true, wide: true, source: listSource('/document-types') },
          { name: 'file', label: t('employees.document'), type: 'file', required: true, wide: true, hint: t('employees.fileHint') },
        ]}
        onSubmit={async (v) => {
          const form = new FormData();
          form.set('typeId', String(v.typeId));
          form.set('file', v.file as File);
          await api.post(`/employees/${employeeId}/documents`, form);
          toast(t('common.saved'));
          onClose();
          await client.invalidateQueries();
        }} />
    </Modal>
  );
};

/** One employee's required papers, then every file on record. */
export const Documents = ({ employeeId, papers }: { employeeId: string; papers: Papers }) => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('employees.write');
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const types = useDocumentTypes();
  const [adding, setAdding] = useState<{ typeId?: string } | null>(null);
  const [deleting, setDeleting] = useState<Doc | null>(null);
  const path = `/employees/${employeeId}/documents`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Doc[]>(path) });
  const run = (action: Promise<unknown>) => action.then(() => client.invalidateQueries()).catch((e) => toast(errorText(e), 'bad'));
  const setExempt = (typeId: string, exempt: boolean) => void run(api.put(`/employees/${employeeId}/document-exemptions/${typeId}`, { exempt }));
  const required = types?.filter((d) => d.isRequired && d.isActive);
  return (
    <>
      <div className="section-head"><h2>{t('papers.required')}</h2><PapersBadge papers={papers} /></div>
      <div className="card">
        <DataTable rows={required} loading={!types} rowKey={(d) => d.id}
          columns={[
            { key: 'name', label: t('employees.documentType'), render: localName },
            { key: 'state', label: t('common.status'), render: (d) => <PaperState papers={papers} typeId={d.id} /> },
          ]}
          actions={canWrite ? (d) => (papers.exempt.includes(d.id)
            ? <Button onClick={() => setExempt(d.id, false)}>{t('papers.needAgain')}</Button>
            : papers.missing.includes(d.id) && (
              <>
                <Button onClick={() => setAdding({ typeId: d.id })}><Upload size={16} />{t('papers.upload')}</Button>
                <Button variant="ghost" onClick={() => setExempt(d.id, true)}>{t('papers.notNeeded')}</Button>
              </>
            )) : undefined} />
      </div>
      <div className="spaced"><div className="section-head">
        <h2>{t('papers.files')}</h2>
        {canWrite && <Button variant="primary" onClick={() => setAdding({})}><Upload size={16} />{t('employees.upload')}</Button>}
      </div></div>
      <div className="card">
        {error ? <ErrorNote error={error} /> : (
          <DataTable rows={data} loading={isLoading} rowKey={(d) => d.id}
            columns={[
              { key: 'type', label: t('employees.documentType'), render: (d) => localName(d.type) },
              { key: 'fileName', label: t('employees.document') },
              { key: 'createdAt', label: t('common.date'), render: (d) => formatDate(d.createdAt) },
            ]}
            actions={(d) => (
              <>
                <Button variant="ghost" aria-label={t('employees.download')} title={t('employees.download')} onClick={() => void api.download(`${path}/${d.id}`, d.fileName).catch((e) => toast(errorText(e), 'bad'))}><Download size={16} /></Button>
                {canWrite && <Button variant="ghost" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => setDeleting(d)}><Trash2 size={16} /></Button>}
              </>
            )} />
        )}
      </div>
      {adding && <UploadDialog employeeId={employeeId} typeId={adding.typeId} onClose={() => setAdding(null)} />}
      {deleting && (
        <Modal title={t('common.confirmDelete')} onClose={() => setDeleting(null)}>
          <p>{t('common.confirmDeleteBody', { name: deleting.fileName })}</p>
          <div className="form-actions">
            <Button variant="danger" onClick={() => void run(api.delete(`${path}/${deleting.id}`)).then(() => setDeleting(null))}>{t('common.delete')}</Button>
            <Button onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
};

export const PaperState = ({ papers, typeId }: { papers: Papers; typeId: string }) => {
  const { t } = useTranslation();
  if (papers.uploaded.includes(typeId)) return <Badge tone="good">{t('papers.uploaded')}</Badge>;
  if (papers.exempt.includes(typeId)) return <Badge>{t('papers.exempt')}</Badge>;
  return <Badge tone="warn">{t('papers.missing')}</Badge>;
};
