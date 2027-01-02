import { useCallback, useMemo } from 'react';
import type { Decimal, Table } from '../data';
import type { TableSource } from '../explorerData';
import { useRowCategories, useScientificSelection } from './WorkspaceSelection';
import { memorySchema, memoryRecords, queryTable, streamMemoryTable } from './tableAdapter';
import type { TableQuery } from '../../../../src/geolab/table_query';
import type { Row } from '../databaseQuery';
import { measurementIdentity, releaseScope } from '../scientificIdentity';
import { fieldsFor } from '../../../../src/geolab/table_query';
import TableView from './TableView';
import type { CorrectionControls } from './TableView';
import type { Filter } from '../explorerData';
import { propertyQuantity } from '../subsets';
import type { KeptSettings } from './chartSettings';
export default function TablePanel({
  kept,
  table,
  decimal,
  rowIds,
  onInspect,
  source,
  original,
  revision,
  corrections,
  historyForExport,
  references,
  saveFilters,
}: {
  kept: KeptSettings;
  table: Table;
  decimal: Decimal;
  rowIds: readonly string[];
  onInspect?: (index: number, fields: number[]) => void;
  source?: TableSource;
  original?: TableSource;
  revision?: string;
  corrections?: CorrectionControls;
  historyForExport?: CorrectionControls['history'];
  references?: { sample: string; measurements: Row[] }[];
  saveFilters?: (filters: Filter[]) => void;
}) {
  const selection = useScientificSelection();
  const category = useRowCategories();
  const fallback = useMemo(
    () => ({ id: 'table-view', name: 'Table', table, decimal }),
    [table, decimal],
  );
  const data = source ?? fallback,
    schema = useMemo(() => {
      const local = memorySchema(data, revision),
        scope = references?.[0]?.measurements[0] && releaseScope(references[0].measurements[0]);
      return scope
        ? {
            ...local,
            source: scope,
            fields: fieldsFor(scope, table.headers).map((f, i) => ({
              ...f,
              quantity:
                i < 2
                  ? propertyQuantity(String(references?.[0].measurements[i]?.property_code ?? ''))
                  : undefined,
              unit: i < 2 ? String(references?.[0].measurements[i]?.unit_code ?? '') : undefined,
            })),
          }
        : local;
    }, [data, revision, references, table.headers]),
    records = useMemo(
      () =>
        memoryRecords(data, rowIds, original).map((r, i) => {
          const refs = references?.[i]?.measurements;
          if (!refs) return r;
          const originals = [...r.cells];
          for (let j = 0; j < Math.min(2, refs.length); j++)
            originals[j] = String(refs[j].original_value ?? refs[j].value ?? '');
          return {
            ...r,
            original: originals,
            measurements: table.headers.map((_, j) =>
              j < 2 && refs[j] ? measurementIdentity(refs[j]) : null,
            ),
          };
        }),
      [data, rowIds, original, references, table.headers],
    );
  const index = useMemo(() => new Map(rowIds.map((id, i) => [id, i])), [rowIds]);
  const read = useCallback(
    (query: TableQuery) => queryTable(schema, records, query),
    [schema, records],
  );
  return (
    <TableView
      kept={kept}
      table={table}
      schema={schema}
      read={read}
      stream={(q, signal) => streamMemoryTable(schema, records, q, signal)}
      selected={selection?.selected ?? new Set()}
      toggle={(refs) => refs.forEach((ref) => selection?.toggleRow(ref))}
      select={(refs) => selection?.setSelected(refs)}
      category={category}
      inspect={
        onInspect
          ? (ref, fields) => {
              const i = index.get(ref);
              if (i !== undefined) onInspect(i, fields);
            }
          : undefined
      }
      corrections={corrections}
      historyForExport={historyForExport}
      saveFilters={saveFilters}
      exportable={!!source}
      name={data.name}
    />
  );
}
