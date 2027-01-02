import {
  fieldsFor,
  queryTable,
  tableRecords,
  validateQuery,
  fieldIndex,
  analysisRule,
  cellValue,
  parseNumber,
} from '../../../../src/geolab/table_query.ts';
import type {
  RawRecord,
  TableSchema,
  TableQuery,
  TableResult,
  TableFilter,
} from '../../../../src/geolab/table_query';
import { localSourceRef, rowRef } from '../../../../src/geolab/identity.ts';
import { displayUnit } from '../explorerData.ts';
import type { TableSource, Filter } from '../explorerData.ts';
import type { StudioProject } from '../project/database';
import type { LocalProjectSource } from '../project/contract';
export function memorySchema(source: TableSource, revision = 'original'): TableSchema {
  const id = source.identity?.source ?? localSourceRef(source.id);
  return {
    source: id,
    revision,
    decimal: source.decimal,
    fields: fieldsFor(id, source.table.headers).map((f, i) => {
      const m = source.units?.[i],
        // A table of a model or of readings can lack columns. Its fields keep their own refs, so settings never pass to a neighbour.
        field = { ...f, ref: source.identity?.fields[i] ?? f.ref };
      return m
        ? {
            ...field,
            quantity: m.quantity,
            unit: m.unit,
            analysisUnit: displayUnit(m.quantity, 'si'),
          }
        : field;
    }),
  };
}
export function memoryRecords(
  source: TableSource,
  refs: readonly string[],
  original?: TableSource,
): RawRecord[] {
  return source.table.rows.map((cells, i) => ({
    ordinal: source.identity?.ordinals[i] ?? String(i + 1),
    ref: refs[i],
    cells,
    original: original?.table.rows[i],
  }));
}
export const tableFilters = (schema: TableSchema, filters: Filter[]): TableFilter[] =>
  filters.map(({ column, ...filter }) => ({ ...filter, field: schema.fields[column]?.ref ?? '' }));
export function createQuery(
  schema: TableSchema,
  filters: TableFilter[] = [],
  sort: TableQuery['sort'] = [],
  offset = 0,
  limit = 50,
): TableQuery {
  return {
    version: 1,
    source: schema.source,
    revision: schema.revision,
    fields: schema.fields.map((f) => f.ref),
    filters,
    sort,
    offset,
    limit,
  };
}
export { queryTable, tableRecords };
export async function* streamMemoryTable(
  schema: TableSchema,
  records: RawRecord[],
  q: TableQuery,
  signal: AbortSignal,
) {
  const indices = q.fields.map((ref) => fieldIndex(schema, ref));
  for (const r of tableRecords(schema, records, q)) {
    signal.throwIfAborted();
    yield {
      ordinal: r.ordinal,
      ref: r.ref ?? rowRef(schema.source, r.ordinal),
      cells: indices.map((index) => cellValue(schema, r, index)),
    };
  }
}
export function diskSchema(project: StudioProject, source: LocalProjectSource): TableSchema {
  return {
    source: project.sourceRevision,
    revision: 'original',
    decimal: source.decimal,
    fields: fieldsFor(
      project.sourceRevision,
      source.columns.map((f) => f.name),
    ).map((f, i) => {
      const column = source.columns[i],
        m = column.mapping;
      return {
        ...f,
        unit: column.reportedUnit ?? m?.inputUnit,
        inputUnit: m?.inputUnit,
        quantity: m?.quantity,
        analysisUnit: m?.analysisUnit,
      };
    }),
  };
}
export function diskStatement(project: StudioProject, schema: TableSchema, q: TableQuery) {
  validateQuery(schema, q);
  const params: (string | number | null)[] = [];
  const normalizedFields = new Set<number>();
  const raw = (i: number) => `coalesce(r.cells[${i + 1}], '')`;
  const number = (i: number, normalized: boolean) => {
    const text = raw(i),
      delimiter = schema.decimal === '.' ? '\\.' : ',';
    const pattern = `^[+-]?([0-9]+(${delimiter}[0-9]*)?|${delimiter}[0-9]+)([eE][+-]?[0-9]+)?$`;
    const parsed = `CASE WHEN regexp_full_match(trim(${text}), '${pattern}') THEN try_cast(replace(trim(${text}), ',', '.') AS DOUBLE) END`;
    const rule = normalized ? analysisRule(schema.fields[i]) : undefined;
    const expression = normalized ? `(${parsed}) * ${rule?.factor ?? 'NULL'} + ${rule?.offset ?? 0}` : parsed;
    return `CASE WHEN isfinite(${expression}) THEN ${expression} END`;
  };
  const where = q.filters.map((f) => {
    const i = fieldIndex(schema, f.field),
      text = raw(i);
    switch (f.operator) {
      case 'empty':
        return `trim(${text}) = ''`;
      case 'filled':
        return `trim(${text}) <> ''`;
      case 'category':
        params.push(...f.categories);
        return `${text} IN (${f.categories.map(() => '?').join(',')})`;
      case 'exact':
        params.push(f.value);
        return `${text} = ?`;
      case 'contains':
        params.push(f.value);
        return `contains(${text}, ?)`;
      default: {
        const normalized = f.domain === 'normalized',
          decimal = normalized ? '.' : schema.decimal,
          n = normalized ? `v${i}.value` : number(i, false);
        if (normalized) normalizedFields.add(i);
        params.push(parseNumber(f.value, decimal));
        let condition: string;
        if (f.operator === 'gte') condition = `${n} >= ?`;
        else if (f.operator === 'lte') condition = `${n} <= ?`;
        else {
          params.push(parseNumber(f.upper, decimal));
          condition = `(${n} ${f.lowerClosed ? '>=' : '>'} ? AND ${n} ${f.upperClosed ? '<=' : '<'} ?)`;
        }
        return condition;
      }
    }
  });
  if (q.rowRefs) {
    const ordinals = q.rowRefs.flatMap((ref) => {
      const ordinal = project.sourceOrdinal(ref);
      return ordinal ? [ordinal] : [];
    });
    where.push(
      ordinals.length
        ? 'CAST(r.ordinal AS VARCHAR) IN (' + ordinals.map(() => '?').join(',') + ')'
        : 'FALSE',
    );
    params.push(...ordinals);
  }
  const predicate = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = q.sort.flatMap((s) => {
    const i = fieldIndex(schema, s.field),
      dir = s.direction === 'ascending' ? 'ASC' : 'DESC',
      text = raw(i),
      n = number(i, s.domain === 'normalized');
    return s.domain === 'text'
      ? [`nullif(trim(${text}), '') IS NULL ASC`, `${text} ${dir}`]
      : s.domain === 'normalized'
        ? [`${n} ${dir} NULLS LAST`]
        : [
            `nullif(trim(${text}), '') IS NULL ASC`,
            `${n} IS NULL ${dir}`,
            `${n} ${dir} NULLS LAST`,
            `CASE WHEN ${n} IS NULL THEN ${text} END ${dir}`,
          ];
  });
  order.push('r.ordinal ASC');
  const joins = [...normalizedFields]
    .map(
      (i) =>
        `JOIN studio_values v${i} ON v${i}.ordinal = r.ordinal AND v${i}.field = ${i} AND v${i}.status = 'valid'`,
    )
    .join(' ');
  const singleNormalized =
    normalizedFields.size === 1 &&
    !q.rowRefs &&
    q.filters.every(
      (f) => f.domain === 'normalized' && ['gte', 'lte', 'range'].includes(f.operator),
    );
  const field = [...normalizedFields][0];
  const countFrom = singleNormalized
    ? `studio_values v${field} WHERE v${field}.field = ${field} AND v${field}.status = 'valid' AND ${where.join(' AND ')}`
    : `studio_rows r ${joins} ${predicate}`;
  return {
    params,
    countFrom,
    ordinals: `SELECT r.ordinal, row_number() OVER (ORDER BY ${order.join(',')}) AS position FROM studio_rows r ${joins} ${predicate}`,
    sql: `SELECT CAST(r.ordinal AS VARCHAR) AS id, r.cells FROM studio_rows r ${joins} ${predicate} ORDER BY ${order.join(',')}`,
  };
}
function diskRow(
  project: StudioProject,
  schema: TableSchema,
  indices: number[],
  r: { id: unknown; cells: Iterable<unknown> },
) {
  const ordinal = String(r.id),
    ref = project.rowReference(ordinal),
    record = {
      ordinal,
      ref,
      cells: Array.from(r.cells ?? [], String),
      measurements: schema.fields.map((_, i) => project.measurementReference(ordinal, i)),
    };
  return { ordinal, ref, cells: indices.map((i) => cellValue(schema, record, i)) };
}
export async function diskQuery(
  project: StudioProject,
  schema: TableSchema,
  q: TableQuery,
): Promise<TableResult> {
  const { params, countFrom, sql } = diskStatement(project, schema, q);
  const counts = (
    await project.query(
      `SELECT (SELECT count(*) FROM studio_rows) AS total, count(*) AS matched FROM ${countFrom}`,
      params,
    )
  ).toArray()[0];
  const result = await project.query(sql + ' LIMIT ? OFFSET ?', [...params, q.limit, q.offset]);
  const indices = q.fields.map((ref) => fieldIndex(schema, ref));
  return {
    source: q.source,
    revision: q.revision,
    total: Number(counts.total),
    matched: Number(counts.matched),
    more: q.offset + q.limit < Number(counts.matched),
    rows: result
      .toArray()
      .map((r) =>
        diskRow(
          project,
          schema,
          indices,
          r as unknown as { id: unknown; cells: Iterable<unknown> },
        ),
      ),
  };
}
export async function* streamDiskTable(
  project: StudioProject,
  schema: TableSchema,
  q: TableQuery,
  signal: AbortSignal,
) {
  const { params, sql } = diskStatement(project, schema, q),
    indices = q.fields.map((ref) => fieldIndex(schema, ref));
  const connection = await project.storage.connection.bindings.connect();
  const cancel = () => {
    void connection.cancelSent().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    const statement = await connection.prepare(sql);
    try {
      const reader = await statement.send(...params);
      for await (const batch of reader) {
        signal.throwIfAborted();
        for (const record of batch) {
          signal.throwIfAborted();
          yield diskRow(
            project,
            schema,
            indices,
            record as unknown as { id: unknown; cells: Iterable<unknown> },
          );
        }
      }
    } finally {
      await statement.close().catch(() => {});
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    await connection.close().catch(() => {});
  }
}
