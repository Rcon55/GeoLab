import { fieldRef, localMeasurementRef, rowRef } from './identity.ts';
import { applyRule, unitConversion } from './units/dictionary.ts';
import type { UnitRule } from './units/dictionary.ts';

export const TABLE_QUERY_VERSION = 1;
export type Decimal = '.' | ',';
export type Field = {
  ref: string;
  name: string;
  quantity?: string;
  unit?: string;
  inputUnit?: string;
  analysisUnit?: string;
};
export type TableFilter = {
  field: string;
  operator: 'category' | 'exact' | 'contains' | 'gte' | 'lte' | 'range' | 'empty' | 'filled';
  value: string;
  upper: string;
  categories: string[];
  lowerClosed: boolean;
  upperClosed: boolean;
  domain?: 'raw' | 'normalized';
};
export type TableSort = {
  field: string;
  direction: 'ascending' | 'descending';
  domain?: 'raw' | 'normalized' | 'text';
};
export type TableQuery = {
  version: 1;
  source: string;
  revision: string;
  fields: string[];
  filters: TableFilter[];
  sort: TableSort[];
  offset: number;
  limit: number;
  rowRefs?: string[];
};
export type Cell = {
  field: string;
  measurement: string;
  raw: string;
  effective: string;
  value: number | null;
  unit: string | null;
  analysisUnit: string | null;
  status: 'missing' | 'invalid' | 'valid' | 'unknown';
};
export type TableRecord = { ordinal: string; ref: string; cells: Cell[] };
export type TableResult = {
  source: string;
  revision: string;
  total: number;
  matched: number;
  rows: TableRecord[];
  more: boolean;
};
export type TableSchema = { source: string; revision: string; decimal: Decimal; fields: Field[] };
export type RawRecord = {
  ordinal: string;
  ref?: string;
  cells: readonly string[];
  original?: readonly string[];
  measurements?: readonly (string | null)[];
};

export function parseNumber(raw: string, decimal: Decimal): number | null {
  const value = raw.trim(),
    pattern =
      decimal === '.'
        ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
        : /^[+-]?(?:\d+(?:,\d*)?|,\d+)(?:[eE][+-]?\d+)?$/;
  if (!pattern.test(value)) return null;
  const n = Number(decimal === ',' ? value.replace(',', '.') : value);
  return Number.isFinite(n) ? n : null;
}
export function fieldsFor(source: string, headers: readonly string[]): Field[] {
  return headers.map((name, index) => ({ ref: fieldRef(source, index), name }));
}
export function fieldIndex(schema: TableSchema, ref: string) {
  const index = schema.fields.findIndex((field) => field.ref === ref);
  if (index < 0) throw new Error('Unknown table field.');
  return index;
}
/** From the unit of a field to its analytical one. */
export function analysisRule(field: Field): UnitRule | undefined {
  if (!field.quantity || field.unit == null || field.analysisUnit == null) return undefined;
  return unitConversion(field.quantity, field.inputUnit ?? field.unit, field.analysisUnit);
}
export function cellValue(schema: TableSchema, record: RawRecord, index: number): Cell {
  const field = schema.fields[index],
    effective = record.cells[index] ?? '',
    raw = record.original?.[index] ?? effective,
    n = parseNumber(effective, schema.decimal),
    rule = analysisRule(field),
    value = n === null || !rule || !Number.isFinite(applyRule(n, rule)) ? null : applyRule(n, rule);
  return {
    field: field.ref,
    measurement: record.measurements
      ? (record.measurements[index] ?? '')
      : localMeasurementRef(record.ref ?? rowRef(schema.source, record.ordinal), field.ref),
    raw,
    effective,
    value,
    unit: field.unit ?? null,
    analysisUnit: field.analysisUnit ?? null,
    status: !effective.trim()
      ? 'missing'
      : n === null
        ? 'invalid'
        : !rule
          ? 'unknown'
          : value === null
            ? 'invalid'
            : 'valid',
  };
}
export function validateQuery(schema: TableSchema, q: TableQuery) {
  if (q.version !== 1 || q.source !== schema.source || q.revision !== schema.revision)
    throw new Error('Table revision unavailable.');
  if (
    !Number.isSafeInteger(q.offset) ||
    q.offset < 0 ||
    !Number.isSafeInteger(q.limit) ||
    q.limit < 1 ||
    q.limit > 100
  )
    throw new Error('Invalid table window.');
  if (!q.fields.length || new Set(q.fields).size !== q.fields.length)
    throw new Error('Unknown table field.');
  if (
    q.sort.some(
      (s) =>
        !['ascending', 'descending'].includes(s.direction) ||
        (s.domain !== undefined && !['raw', 'normalized', 'text'].includes(s.domain)),
    ) ||
    q.filters.some((f) => f.domain !== undefined && !['raw', 'normalized'].includes(f.domain))
  )
    throw new Error('Invalid filter.');
  for (const ref of [...q.fields, ...q.filters.map((f) => f.field), ...q.sort.map((s) => s.field)])
    fieldIndex(schema, ref);
  for (const f of q.filters) {
    if (
      !['category', 'exact', 'contains', 'gte', 'lte', 'range', 'empty', 'filled'].includes(
        f.operator,
      )
    )
      throw new Error('Invalid filter.');
    if (f.operator === 'category' && !f.categories.length)
      throw new Error('Select at least one category.');
    if (['exact', 'contains'].includes(f.operator) && !f.value.trim())
      throw new Error('Enter the text to match.');
    if (['gte', 'lte', 'range'].includes(f.operator)) {
      const decimal = f.domain === 'normalized' ? '.' : schema.decimal,
        a = parseNumber(f.value, decimal),
        b = f.operator === 'range' ? parseNumber(f.upper, decimal) : a;
      if (a === null || b === null || a > b)
        throw new Error('Enter valid numbers in ascending order using decimal “' + decimal + '”.');
      if (
        f.domain === 'normalized' &&
        !analysisRule(schema.fields[fieldIndex(schema, f.field)])
      )
        throw new Error('Unknown analytical field unit.');
    }
  }
}
export function tableRecords(schema: TableSchema, records: readonly RawRecord[], q: TableQuery) {
  validateQuery(schema, q);
  const predicates = q.filters.map((f) => {
    const i = fieldIndex(schema, f.field);
    const nums = ['gte', 'lte', 'range'].includes(f.operator),
      d = f.domain === 'normalized' ? '.' : schema.decimal,
      a = nums ? parseNumber(f.value, d) : null,
      b = f.operator === 'range' ? parseNumber(f.upper, d) : a;
    return (r: RawRecord) => {
      const raw = r.cells[i] ?? '';
      switch (f.operator) {
        case 'empty':
          return !raw.trim();
        case 'filled':
          return !!raw.trim();
        case 'category':
          return f.categories.includes(raw);
        case 'exact':
          return raw === f.value;
        case 'contains':
          return raw.includes(f.value);
        default: {
          const n =
            f.domain === 'normalized'
              ? cellValue(schema, r, i).value
              : parseNumber(raw, schema.decimal);
          return (
            n !== null &&
            a !== null &&
            b !== null &&
            (f.operator === 'gte'
              ? n >= a
              : f.operator === 'lte'
                ? n <= a
                : (f.lowerClosed ? n >= a : n > a) && (f.upperClosed ? n <= b : n < b))
          );
        }
      }
    };
  });
  const selected = q.rowRefs ? new Set(q.rowRefs) : undefined;
  const matched = records.filter(
    (r) =>
      (!selected || selected.has(r.ref ?? rowRef(schema.source, r.ordinal))) &&
      predicates.every((p) => p(r)),
  );
  if (q.sort.length) {
    const keys = q.sort.map((s) => ({ i: fieldIndex(schema, s.field), ...s }));
    matched.sort((a, b) => {
      for (const k of keys) {
        const x = a.cells[k.i] ?? '',
          y = b.cells[k.i] ?? '',
          nx =
            k.domain === 'normalized'
              ? cellValue(schema, a, k.i).value
              : parseNumber(x, schema.decimal),
          ny =
            k.domain === 'normalized'
              ? cellValue(schema, b, k.i).value
              : parseNumber(y, schema.decimal);
        const missingX = !x.trim() || (k.domain === 'normalized' && nx === null),
          missingY = !y.trim() || (k.domain === 'normalized' && ny === null);
        if (missingX !== missingY) return Number(missingX) - Number(missingY);
        if (missingX) continue;
        const order =
          k.domain !== 'text' && nx !== null && ny !== null
            ? nx - ny
            : k.domain !== 'text' && (nx !== null) !== (ny !== null)
              ? Number(nx === null) - Number(ny === null)
              : x < y
                ? -1
                : x > y
                  ? 1
                  : 0;
        if (order) return k.direction === 'ascending' ? order : -order;
      }
      return (
        a.ordinal.length - b.ordinal.length ||
        (a.ordinal < b.ordinal ? -1 : a.ordinal > b.ordinal ? 1 : 0)
      );
    });
  }
  return matched;
}
export function queryTable(
  schema: TableSchema,
  records: readonly RawRecord[],
  q: TableQuery,
): TableResult {
  const matched = tableRecords(schema, records, q),
    indices = q.fields.map((ref) => fieldIndex(schema, ref));
  return {
    source: schema.source,
    revision: schema.revision,
    total: records.length,
    matched: matched.length,
    more: q.offset + q.limit < matched.length,
    rows: matched
      .slice(q.offset, q.offset + q.limit)
      .map((r) => ({
        ordinal: r.ordinal,
        ref: r.ref ?? rowRef(schema.source, r.ordinal),
        cells: indices.map((i) => cellValue(schema, r, i)),
      })),
  };
}
