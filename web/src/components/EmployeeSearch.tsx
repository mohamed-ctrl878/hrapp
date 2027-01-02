import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { type KeyboardEvent, useDeferredValue, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { fetchEnvelope, query } from '../lib/api';
import { formatNumber } from '../lib/format';
import { localName } from '../lib/options';
import type { Employee } from '../pages/Employees';
import { Avatar } from './Photo';

const SHOWN = 8;

/** Finds an employee from any page, and opens their profile. */
export const EmployeeSearch = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const scope = useAuth().user?.permissions['employees.read'];
  const id = useId();
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = useDeferredValue(term.trim());
  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ['employee-search', search], enabled: search !== '' && !!scope && scope !== 'self', placeholderData: keepPreviousData,
    queryFn: () => fetchEnvelope<Employee[]>(`/employees${query({ search, pageSize: SHOWN })}`),
  });
  if (!scope || scope === 'self') return null;

  const rows = data?.data ?? [];
  const more = (data?.meta?.total ?? 0) - rows.length;
  // Enter must not open someone found for an earlier text.
  const current = search === term.trim() && !isPlaceholderData;
  const showing = open && term.trim() !== '' && (!!data || !!error);
  const visit = (e: Employee) => {
    setTerm('');
    setOpen(false);
    void navigate(`/employees/${e.id}`);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Enter and the arrows also confirm letters in some keyboards.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') setOpen(false);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
      e.preventDefault();
      setOpen(true);
      if (showing) setActive((active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
    } else if (e.key === 'Enter' && showing && current && rows[active]) visit(rows[active]);
  };

  return (
    <div className="search" role="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <Search size={17} aria-hidden />
      <input type="search" role="combobox" autoComplete="off" value={term} placeholder={t('employees.find')} aria-label={t('employees.find')}
        aria-expanded={showing} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={showing && rows[active] ? `${id}-${active}` : undefined}
        onFocus={() => setOpen(true)} onKeyDown={onKeyDown} onChange={(e) => { setTerm(e.target.value); setActive(0); setOpen(true); }} />
      {showing && (
        <div className="search-panel">
          <ul id={`${id}-list`} role="listbox" aria-label={t('employees.title')}>
            {!error && rows.map((e, i) => (
              // The press would take the focus and close the list before the click.
              <li key={e.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(ev) => ev.preventDefault()} onMouseMove={() => setActive(i)} onClick={() => visit(e)}>
                <Avatar employee={e} />
                <span><strong>{localName(e)}</strong><small className="muted">{[e.code, localName(e.branch), e.position && localName(e.position)].filter(Boolean).join(' · ')}</small></span>
              </li>
            ))}
          </ul>
          {error ? <p className="search-note">{t('employees.findFailed')}</p>
            : !rows.length ? <p className="search-note" role="status">{t('employees.findNone')}</p>
              : more > 0 && <p className="search-note">{t('employees.findMore', { count: formatNumber(more) })}</p>}
        </div>
      )}
    </div>
  );
};
