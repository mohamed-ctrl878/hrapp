/** Splits an amount into monthly installments to the cent. The last one absorbs the remainder. */
export const splitInstallments = (amount: number, count: number, start: Date): { month: Date; amount: number }[] => {
  const cents = Math.round(amount * 100);
  const each = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => ({
    month: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)),
    amount: (i === count - 1 ? cents - each * (count - 1) : each) / 100,
  }));
};
