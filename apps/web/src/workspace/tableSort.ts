import {numberCell} from '../data.ts';
import type {Decimal} from '../data.ts';

export type ColumnSort = {column: number; direction: 'ascending' | 'descending'};

export function sortTableRows<T extends {row:string[]}>(rows:T[], sort:ColumnSort, decimal:Decimal, collator:Intl.Collator) {
  const {column, direction} = sort;
  const entries = rows.map(record => {
    const text = (record.row[column] ?? '').trim();
    return {record, text, number: numberCell(text, decimal)};
  });
  const numeric = entries.every(entry => !entry.text || entry.number !== null);
  const sign = direction === 'ascending' ? 1 : -1;
  entries.sort((a, b) => {
    if (!a.text || !b.text) return Number(!a.text) - Number(!b.text);
    const order = numeric ? a.number! - b.number! : collator.compare(a.text, b.text);
    return sign * order;
  });
  return entries.map(entry => entry.record);
}
