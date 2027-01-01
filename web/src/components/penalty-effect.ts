import { useTranslation } from 'react-i18next';
import { formatMoney, formatNumber } from '../lib/format';

export interface PenaltyEffect { method: 'WARNING' | 'DAYS' | 'FIXED'; value: string | number }

/** Says what a penalty takes from pay: nothing, days, or an amount. */
export const useEffectText = () => {
  const { t } = useTranslation();
  return (p: PenaltyEffect) =>
    p.method === 'WARNING' ? t('penalties.noEffect') : p.method === 'DAYS' ? t('penalties.daysEffect', { value: formatNumber(p.value, Number(p.value) % 1 ? 2 : 0) }) : formatMoney(p.value);
};
