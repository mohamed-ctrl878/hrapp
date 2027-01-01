import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, fetchEnvelope, query } from '../lib/api';
import { EntityForm, type FieldDef, type Values } from './form';
import { Button, type Column, DataTable, ErrorNote, Modal, PageHeader, Pagination, useErrorText, useToast } from './ui';

export interface CrudProps<T extends { id: string }> {
  title: string;
  path: string;
  columns: Column<T>[];
  fields?: FieldDef[] | ((editing: T | null) => FieldDef[]);
  defaults?: Values;
  addLabel?: string;
  canWrite?: boolean;
  canDelete?: boolean;
  canEdit?: boolean;
  searchable?: boolean;
  filters?: FieldDef[];
  initialFilters?: Record<string, string>;
  nameOf?: (row: T) => string;
  toValues?: (row: T) => Values;
  toBody?: (payload: Values, editing: T | null) => unknown;
  rowActions?: (row: T) => ReactNode;
  headerActions?: ReactNode;
  embedded?: boolean;
}

export const FilterBar = ({ fields, values, onChange }: { fields: FieldDef[]; values: Record<string, string>; onChange: (v: Record<string, string>) => void }) => (
  <>{fields.map((f) => <FilterControl key={f.name} f={f} values={values} onChange={onChange} />)}</>
);

const FilterControl = ({ f, values, onChange }: { f: FieldDef; values: Record<string, string>; onChange: (v: Record<string, string>) => void }) => {
  const { t } = useTranslation();
  const path = typeof f.source?.path === 'function' ? f.source.path(values) : f.source?.path;
  const { data } = useQuery({ queryKey: ['options', path], queryFn: () => api.get<{ id: string }[]>(path!), enabled: Boolean(path) });
  const options = f.source ? (path ? (data ?? []) : []).map((r) => ({ value: r.id, label: f.source!.label(r as never) })) : (f.options ?? []);
  const set = (v: string) => onChange({ ...values, [f.name]: v, ...Object.fromEntries((f.clears ?? []).map((c) => [c, ''])) });
  return (
    <label className="filter">
      <span>{f.label}</span>
      {f.type === 'select' ? (
        <select value={values[f.name] ?? ''} onChange={(e) => set(e.target.value)}>
          {!f.required && <option value="">{t('common.all')}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input type={f.type ?? 'text'} value={values[f.name] ?? ''} onChange={(e) => set(e.target.value)} />
      )}
    </label>
  );
};

/** List, search, filter, create, edit, and delete for one REST resource. */
export const CrudPage = <T extends { id: string }>(p: CrudProps<T>) => {
  const { t } = useTranslation();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>(p.initialFilters ?? {});
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const url = `${p.path}${query({ page, search: useDeferredValue(search), ...filters })}`;
  const list = useQuery({ queryKey: [p.path, url], queryFn: () => fetchEnvelope<T[]>(url), placeholderData: keepPreviousData });

  const row = editing === 'new' ? null : editing;
  const fields = typeof p.fields === 'function' ? p.fields(row) : p.fields;
  // Related lists and drop-downs may show this record too.
  const refresh = () => client.invalidateQueries();

  const save = async (payload: Values) => {
    const body = p.toBody ? p.toBody(payload, row) : payload;
    if (row) await api.put(`${p.path}/${row.id}`, body);
    else await api.post(p.path, body);
    setEditing(null);
    toast(t('common.saved'));
    await refresh();
  };
  const remove = async () => {
    try {
      await api.delete(`${p.path}/${deleting!.id}`);
      toast(t('common.deleted'));
      await refresh();
    } catch (e) {
      toast(errorText(e), 'bad');
    }
    setDeleting(null);
  };
  const canEdit = p.canWrite && (p.canEdit ?? true);
  const hasActions = canEdit || p.canDelete || p.rowActions;
  const add = p.canWrite && fields && <Button variant="primary" onClick={() => setEditing('new')}><Plus size={16} />{p.addLabel ?? t('common.add')}</Button>;

  return (
    <section>
      {p.embedded
        ? <div className="section-head"><h2>{p.title}</h2><div className="page-actions">{p.headerActions}{add}</div></div>
        : <PageHeader title={p.title}>{p.headerActions}{add}</PageHeader>}
      {(p.searchable || p.filters) && (
        <div className="filters">
          {p.searchable && <label className="filter filter-search"><span>{t('common.search')}</span><input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>}
          {p.filters && <FilterBar fields={p.filters} values={filters} onChange={(v) => { setFilters(v); setPage(1); }} />}
        </div>
      )}
      <div className="card">
        {list.isError ? <ErrorNote error={list.error} onRetry={() => void list.refetch()} /> : (
          <DataTable columns={p.columns} rows={list.data?.data} loading={list.isLoading} rowKey={(r) => r.id}
            actions={hasActions ? (r) => (
              <>
                {p.rowActions?.(r)}
                {canEdit && fields && <Button variant="ghost" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEditing(r)}><Pencil size={16} /></Button>}
                {p.canDelete && <Button variant="ghost" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => setDeleting(r)}><Trash2 size={16} /></Button>}
              </>
            ) : undefined} />
        )}
        <Pagination meta={list.data?.meta} onPage={setPage} />
      </div>
      {editing && fields && (
        <Modal title={row ? t('common.edit') : (p.addLabel ?? t('common.add'))} onClose={() => setEditing(null)}>
          <EntityForm fields={fields} initial={row ? (p.toValues?.(row) ?? (row as Values)) : p.defaults} onSubmit={save} onCancel={() => setEditing(null)} />
        </Modal>
      )}
      {deleting && (
        <Modal title={t('common.confirmDelete')} onClose={() => setDeleting(null)}>
          <p>{t('common.confirmDeleteBody', { name: p.nameOf?.(deleting) ?? '' })}</p>
          <div className="form-actions">
            <Button variant="danger" onClick={() => void remove()}>{t('common.delete')}</Button>
            <Button onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          </div>
        </Modal>
      )}
    </section>
  );
};
