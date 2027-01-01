import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface TabDef { id: string; label: string; content: () => ReactNode }

/** The open tab lives in the URL, so it survives a reload and can be linked. */
export const Tabs = ({ tabs, label }: { tabs: TabDef[]; label: string }) => {
  const [params, setParams] = useSearchParams();
  const current = tabs.find((t) => t.id === params.get('tab')) ?? tabs[0];
  if (!current) return null;
  return (
    <>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t === current} onClick={() => setParams({ tab: t.id }, { replace: true })}>{t.label}</button>
        ))}
      </div>
      <div role="tabpanel" key={current.id}>{current.content()}</div>
    </>
  );
};
