import i18n from '../i18n';

/** Arabic uses 0-9 as well, matching date inputs, employee codes, and exported files. */
const locale = () => (i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

/** Calendar dates arrive as YYYY-MM-DD at UTC midnight, so they are formatted in UTC. */
export const formatDate = (v?: string | null) =>
  v ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(v)) : '—';
export const formatDateTime = (v?: string | null, timeZone?: string) =>
  v ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(v)) : '—';
export const formatTime = (v?: string | null, timeZone?: string) =>
  v ? new Intl.DateTimeFormat(locale(), { timeStyle: 'short', timeZone }).format(new Date(v)) : '—';
export const formatNumber = (v: number | string | null | undefined, digits = 0) =>
  v === null || v === undefined ? '—' : new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 0) }).format(Number(v));
export const formatMoney = (v: number | string | null | undefined) => formatNumber(v, 2);
/** How far a device clock is off, as a translation key and its value. */
export const clockError = (minutes: number) => ({ key: minutes > 0 ? 'devices.clockAhead' : 'devices.clockBehind', time: formatMinutes(Math.abs(minutes)) });

export const formatMinutes = (m: number) => (m ? `${formatNumber(Math.floor(m / 60))}:${String(m % 60).padStart(2, '0').replace(/\d/g, (d) => formatNumber(+d))}` : '—');
/** Today as YYYY-MM-DD in the browser's time zone. */
export const today = () => new Date().toLocaleDateString('en-CA');
export const formatMonth = (v: string) => new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(v));
export const formatPercent = (v: number | null) => (v === null ? '—' : new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 1 }).format(v / 100));
export const formatDay = (v: string) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(v));
