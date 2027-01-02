import { localMeasurementRef, rowRef } from './identity.ts';
import { analysisRule, fieldIndex, parseNumber } from './table_query.ts';
import { applyRule } from './units/dictionary.ts';
import type { TableSchema, RawRecord } from './table_query.ts';
export type Request = { row: string; field: string; value: string };
export type Patch = {
  row: string;
  field: string;
  measurementRef: string;
  originalValue: string;
  previousValue: string;
  newValue: string;
  unit: string;
  valueStatus: 'valid' | 'missing';
};
export type Operation = {
  version: 1;
  id: string;
  source: string;
  parent: string;
  revision: string;
  author: string;
  reason: string;
  time: string;
  patches: Patch[];
  reset?: boolean;
};
export type History = { current: string; operations: Operation[]; redo: string[] };
export const initialHistory = (): History => ({ current: 'original', operations: [], redo: [] });
export function effectivePatches(history: History, revision = history.current) {
  const chain: Operation[] = [];
  while (revision !== 'original') {
    const op = history.operations.find((o) => o.revision === revision);
    if (!op) throw new Error('Table revision unavailable.');
    chain.unshift(op);
    revision = op.parent;
  }
  const result = new Map<string, Patch>();
  for (const op of chain) {
    if (op.reset) result.clear();
    for (const patch of op.patches) result.set(patch.measurementRef, patch);
  }
  return result;
}
export function prepareCorrection(
  schema: TableSchema,
  records: readonly RawRecord[],
  history: History,
  requests: Request[],
  protectedFields: ReadonlySet<string>,
  author: string,
  reason: string,
  id: string,
  time: string,
): History {
  if (
    schema.revision !== history.current ||
    !requests.length ||
    requests.length > 1000 ||
    !author.trim() ||
    !reason.trim() ||
    !id ||
    history.operations.some((o) => o.id === id)
  )
    throw new Error('Enter an author and reason for a valid correction.');
  const rows = new Map(records.map((r) => [r.ref ?? rowRef(schema.source, r.ordinal), r])),
    previous = effectivePatches(history),
    seen = new Set<string>();
  const patches = requests.map((r) => {
    const index = fieldIndex(schema, r.field),
      field = schema.fields[index],
      row = rows.get(r.row),
      ref = localMeasurementRef(r.row, r.field),
      numeric = parseNumber(r.value, schema.decimal),
      rule = analysisRule(field);
    if (
      !row ||
      protectedFields.has(r.field) ||
      !rule ||
      seen.has(ref) ||
      (r.value.trim() && (numeric === null || !Number.isFinite(applyRule(numeric, rule))))
    )
      throw new Error('Invalid correction target or value.');
    seen.add(ref);
    const original = row.original?.[index] ?? row.cells[index] ?? '';
    return {
      row: r.row,
      field: r.field,
      measurementRef: ref,
      originalValue: original,
      previousValue: previous.get(ref)?.newValue ?? original,
      newValue: r.value,
      unit: field.unit!,
      valueStatus: r.value.trim() ? ('valid' as const) : ('missing' as const),
    };
  });
  const op: Operation = {
    version: 1,
    id,
    source: schema.source,
    parent: history.current,
    revision: id,
    author,
    reason,
    time,
    patches,
  };
  return { current: id, operations: [...history.operations, op], redo: [] };
}
export function undo(h: History): History {
  const op = h.operations.find((o) => o.revision === h.current);
  return op ? { ...h, current: op.parent, redo: [op.revision, ...h.redo] } : h;
}
export function redo(h: History): History {
  const op = h.operations.find((o) => o.revision === h.redo[0] && o.parent === h.current);
  return op ? { ...h, current: op.revision, redo: h.redo.slice(1) } : h;
}
export function reset(h: History, source: string, id: string, time: string): History {
  return h.current === 'original'
    ? h
    : {
        current: id,
        redo: [],
        operations: [
          ...h.operations,
          {
            version: 1,
            id,
            source,
            parent: h.current,
            revision: id,
            author: 'local',
            reason: 'Reset',
            time,
            patches: [],
            reset: true,
          },
        ],
      };
}
