import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useDeferredValue, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { Button, ErrorNote } from './ui';

export type Values = Record<string, unknown>;
export interface Option { value: string; label: string }
export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'time' | 'month' | 'textarea' | 'select' | 'multiselect' | 'checkbox' | 'file';
  required?: boolean;
  options?: Option[];
  /**
   * Loads options from a list endpoint. May depend on other values; null means not ready.
   * With `search`, lists longer than one page get a search box, and `one` loads a chosen record that is not on the page.
   */
  source?: { path: string | ((v: Values) => string | null); label: (row: never) => string; search?: { one: (id: string) => string } };
  visible?: (v: Values) => boolean;
  /** Fields to empty when this one changes, such as the department after the branch. */
  clears?: string[];
  hint?: string;
  step?: string;
  min?: number | string;
  wide?: boolean;
}

const PAGE = 100;

/** A drop-down fed by fixed options or by a list endpoint. Used by forms and filters alike. */
export const SelectControl = ({ f, values, value, onChange, emptyLabel, ...select }: {
  f: FieldDef; values: Values; value: string; onChange: (v: string) => void; emptyLabel?: string; id?: string; name?: string; required?: boolean;
}) => {
  const { t } = useTranslation();
  const { source } = f;
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<{ id: string }>();
  const search = useDeferredValue(term.trim());
  const base = typeof source?.path === 'function' ? source.path(values) : source?.path;
  const path = base && search ? `${base}&search=${encodeURIComponent(search)}` : base;
  const { data } = useQuery({ queryKey: ['options', path], queryFn: () => api.get<{ id: string }[]>(path!), enabled: Boolean(path), placeholderData: search || term ? keepPreviousData : undefined });
  const rows = path ? (data ?? []) : [];
  const missing = Boolean(source?.search && value && data && !rows.some((r) => r.id === value));
  const one = missing && picked?.id !== value ? source!.search!.one(value) : null;
  const { data: loaded } = useQuery({ queryKey: ['options', one], queryFn: () => api.get<{ id: string }>(one!), enabled: Boolean(one) });
  const chosen = picked?.id === value ? picked : loaded;
  const options = source ? [...(missing && chosen ? [chosen] : []), ...rows].map((r) => ({ value: r.id, label: source.label(r as never) })) : (f.options ?? []);
  return (
    <>
      {source?.search && (term !== '' || rows.length >= PAGE) && (
        <input type="search" className="select-search" value={term} placeholder={t('common.search')} aria-label={`${t('common.search')}: ${f.label}`} onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      )}
      <select {...select} value={value} onChange={(e) => { setPicked(rows.find((r) => r.id === e.target.value)); onChange(e.target.value); }}>
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </>
  );
};

const Control = ({ f, id, values, onChange }: { f: FieldDef; id: string; values: Values; onChange: (v: unknown) => void }) => {
  const { t } = useTranslation();
  const value = values[f.name];
  const common = { id, required: f.required, name: f.name };
  switch (f.type) {
    case 'textarea':
      return <textarea {...common} rows={3} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
    case 'checkbox':
      return <input id={id} name={f.name} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
    case 'file':
      return <input {...common} type="file" onChange={(e) => onChange(e.target.files?.[0])} />;
    case 'select':
      return <SelectControl {...common} f={f} values={values} value={String(value ?? '')} onChange={onChange} emptyLabel={t('common.choose')} />;
    case 'multiselect': {
      const list = (value as string[] | undefined) ?? [];
      return (
        <div className="chips" role="group" id={id}>
          {(f.options ?? []).map((o) => (
            <label key={o.value} className="chip">
              <input type="checkbox" checked={list.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value))} />
              {o.label}
            </label>
          ))}
        </div>
      );
    }
    default:
      return (
        <input {...common} type={f.type ?? 'text'} step={f.step ?? (f.type === 'number' ? 'any' : undefined)} min={f.min} autoComplete={f.type === 'password' ? 'new-password' : undefined}
          value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
      );
  }
};

/** Empty inputs become null, numbers become numbers, and hidden or untouched passwords are left out. */
export const toPayload = (fields: FieldDef[], values: Values): Values =>
  Object.fromEntries(
    fields.flatMap((f): [string, unknown][] => {
      if (f.visible && !f.visible(values)) return [];
      const v = values[f.name];
      if (f.type === 'checkbox') return [[f.name, Boolean(v)]];
      if (f.type === 'multiselect') return [[f.name, v ?? []]];
      if (f.type === 'password' && !v) return [];
      if (v === '' || v === undefined || v === null) return [[f.name, null]];
      return [[f.name, f.type === 'number' ? Number(v) : v]];
    }),
  );

export const EntityForm = ({ fields, initial = {}, onSubmit, onCancel, submitLabel, children }: {
  fields: FieldDef[]; initial?: Values; onSubmit: (payload: Values) => Promise<unknown>; onCancel?: () => void; submitLabel?: string; children?: ReactNode;
}) => {
  const { t } = useTranslation();
  const prefix = useId();
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.type === 'date' && typeof initial[f.name] === 'string' ? String(initial[f.name]).slice(0, 10) : initial[f.name]])));
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit(toPayload(fields, values));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={(e) => void submit(e)}>
      <div className="form-grid">
        {fields.filter((f) => !f.visible || f.visible(values)).map((f) => (
          <div key={f.name} className={`field ${f.wide || f.type === 'textarea' || f.type === 'multiselect' ? 'field-wide' : ''} ${f.type === 'checkbox' ? 'field-check' : ''}`}>
            <label htmlFor={prefix + f.name}>{f.label}{f.required && <span aria-hidden="true" className="req"> *</span>}</label>
            <Control f={f} id={prefix + f.name} values={values}
              onChange={(v) => setValues((old) => ({ ...old, [f.name]: v, ...Object.fromEntries((f.clears ?? []).map((c) => [c, ''])) }))} />
            {f.hint && <small className="muted">{f.hint}</small>}
          </div>
        ))}
      </div>
      {children}
      {error !== undefined && <ErrorNote error={error} />}
      <div className="form-actions">
        <Button type="submit" variant="primary" disabled={busy}>{submitLabel ?? t('common.save')}</Button>
        {onCancel && <Button onClick={onCancel}>{t('common.cancel')}</Button>}
      </div>
    </form>
  );
};
