import { describe, expect, it } from 'vitest';
import { toPdf } from '../src/modules/reports/pdf.js';
import { directionOf, scriptRuns, visualRuns, wrapText } from '../src/modules/reports/text.js';
import { totalsOf } from '../src/modules/reports/types.js';

const onPaper = (s: string, dir: 'rtl' | 'ltr' = 'rtl') => visualRuns(s, dir).map((r) => r.text).filter((t) => t !== ' ');

describe('visualRuns', () => {
  it('puts the first Arabic word rightmost', () => expect(onPaper('أحمد محمد علي')).toEqual(['علي', 'محمد', 'أحمد']));
  it('keeps numbers and codes readable inside Arabic', () => {
    expect(onPaper('من 2026-01-01 إلى 2026-01-31')).toEqual(['2026-01-31', 'إلى', '2026-01-01', 'من']);
    expect(onPaper('فرع EMP-001 القاهرة')).toEqual(['القاهرة', 'EMP-001', 'فرع']);
  });
  it('keeps the order of English words inside Arabic', () => expect(onPaper('شركة Nile Foods المحدودة')).toEqual(['المحدودة', 'Nile', 'Foods', 'شركة']));
  it('mirrors brackets around Arabic', () => expect(visualRuns('(غياب)', 'rtl').map((r) => r.text).join('|')).toBe('(|غياب|)'));
  it('handles Arabic names in an English page', () => expect(onPaper('Name: أحمد علي', 'ltr')).toEqual(['Name:', 'علي', 'أحمد']));
  it('takes the direction from the text, not the page', () => {
    expect([directionOf('15 دقيقة', 'ltr'), directionOf('Nile للأغذية', 'rtl'), directionOf('2026-01-01', 'rtl')]).toEqual(['rtl', 'ltr', 'rtl']);
  });
  it('measures the same characters it draws', () => expect(scriptRuns('فرع (EMP-1) أ').map((r) => r.text).join('')).toBe('فرع (EMP-1) أ'));
  it('accepts empty text', () => expect(visualRuns('', 'rtl')).toEqual([]));
});

describe('wrapText', () => {
  const measure = (s: string) => s.length;
  it('breaks at words', () => expect(wrapText('one two three', 7, 3, measure)).toEqual(['one two', 'three']));
  it('shortens what does not fit', () => {
    expect(wrapText('one two three four', 7, 2, measure)).toEqual(['one two', 'three…']);
    expect(wrapText('incomprehensible', 6, 1, measure)).toEqual(['incom…']);
  });
});

it('adds money up without rounding drift', () =>
  expect(totalsOf({ title: '', subtitle: '', columns: [{ key: 'a', label: '', type: 'money', width: 1, total: true }], rows: Array.from({ length: 1000 }, () => ({ a: 0.1 })) })).toEqual({ a: 100 }));

it('spreads long PDFs over pages', async () => {
  const columns = [{ key: 'n', label: 'الاسم', type: 'text' as const, width: 1 }];
  const pages = async (rows: number) => (await toPdf({ title: 'تقرير', subtitle: 'x', columns, rows: Array.from({ length: rows }, () => ({ n: 'أحمد محمد' })) }, 'ar')).toString('latin1').match(/\/Type \/Page\b/g)!.length;
  expect(await pages(0)).toBe(1);
  expect(await pages(100)).toBe(4);
});
